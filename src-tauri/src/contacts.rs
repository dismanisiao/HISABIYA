//! Business-scoped customer and supplier directory.
use crate::ledger::{error, nonnegative_paisa};
use sqlx::{Row, SqlitePool};

#[derive(serde::Serialize, serde::Deserialize, Default)]
pub(crate) struct Contact {
    id: Option<i64>,
    name: String,
    customer: bool,
    supplier: bool,
    phone: String,
    email: String,
    address: String,
    tax_number: String,
    credit_limit: String,
    terms: String,
    #[serde(default)]
    pub(crate) payable: String,
    #[serde(default)]
    pub(crate) receivable: String,
}

#[tauri::command]
pub(crate) async fn list_contacts(
    state: tauri::State<'_, crate::workspace::WorkspaceDb>,
) -> Result<Vec<Contact>, String> {
    list(&state.pool()?).await.map_err(error)
}

pub(crate) async fn list(pool: &SqlitePool) -> Result<Vec<Contact>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id,name,customer,supplier,phone,email,address,coalesce(tax_number,'') AS tax,
                credit_paisa,terms,
                coalesce((SELECT sum(due) FROM sale_balances WHERE customer_id=contacts.id AND payment='Credit'),0) AS receivable,
                coalesce((SELECT sum(due) FROM purchase_balances WHERE supplier_id=contacts.id AND payment='Credit'),0) AS payable FROM contacts WHERE business_id=(SELECT id FROM current_business)
         ORDER BY name COLLATE NOCASE,id",
    )
    .fetch_all(pool)
    .await?;
    rows.into_iter()
        .map(|r| {
            // Preserve the distinction between no agreed limit and an explicit zero.
            let credit = r.try_get::<Option<i64>, _>("credit_paisa")?;
            Ok(Contact {
                id: Some(r.try_get("id")?),
                name: r.try_get("name")?,
                customer: r.try_get("customer")?,
                supplier: r.try_get("supplier")?,
                phone: r.try_get("phone")?,
                email: r.try_get("email")?,
                address: r.try_get("address")?,
                tax_number: r.try_get("tax")?,
                credit_limit: credit
                    .map(|n| format!("{}.{:02}", n / 100, n % 100))
                    .unwrap_or_default(),
                terms: r.try_get("terms")?,
                receivable: r.try_get::<i64, _>("receivable")?.to_string(),
                payable: r.try_get::<i64, _>("payable")?.to_string(),
            })
        })
        .collect()
}

#[tauri::command]
pub(crate) async fn save_contact(
    state: tauri::State<'_, crate::workspace::WorkspaceDb>,
    contact: Contact,
) -> Result<i64, String> {
    save(&state.pool()?, contact).await
}

async fn save(pool: &SqlitePool, c: Contact) -> Result<i64, String> {
    if let Some(id) = c.id {
        if !c.customer && sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM sales WHERE customer_id=? AND business_id=(SELECT id FROM current_business))")
            .bind(id).fetch_one(pool).await.map_err(error)? {
            return Err("Keep the customer role for contacts with sales history.".into());
        }
        if !c.supplier && sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM purchases WHERE supplier_id=? AND business_id=(SELECT id FROM current_business))").bind(id).fetch_one(pool).await.map_err(error)?{return Err("Keep the supplier role for contacts with purchase history.".into());}
    }
    if !c.customer && !c.supplier {
        return Err("Choose a customer or supplier role.".into());
    }
    if c.name.trim().is_empty() {
        return Err("Enter a contact name.".into());
    }
    for (text, max) in [
        (&c.name, 120),
        (&c.phone, 40),
        (&c.email, 254),
        (&c.address, 300),
        (&c.tax_number, 32),
        (&c.terms, 120),
    ] {
        if text.chars().count() > max {
            return Err(format!("A field exceeds its {max} character limit."));
        }
    }
    let limit = if c.customer && !c.credit_limit.trim().is_empty() {
        Some(
            nonnegative_paisa(c.credit_limit.trim())
                .ok_or("Enter a nonnegative credit limit in NPR with up to two decimal places.")?,
        )
    } else {
        None
    };
    let terms = if c.supplier { c.terms.trim() } else { "" };

    // Use separate insert/update paths so an unknown or foreign ID never creates a record.
    let statement = if c.id.is_some() {
        "UPDATE contacts SET name=?1,customer=?2,supplier=?3,phone=?4,email=?5,address=?6,
          tax_number=nullif(?7,''),credit_paisa=?8,terms=?9
          WHERE id=?10 AND business_id=(SELECT id FROM current_business) RETURNING id"
    } else {
        "INSERT INTO contacts(business_id,name,customer,supplier,phone,email,address,tax_number,credit_paisa,terms)
          VALUES ((SELECT id FROM current_business),?1,?2,?3,?4,?5,?6,nullif(?7,''),?8,?9) RETURNING id"
    };
    let mut query = sqlx::query_scalar(statement)
        .bind(c.name.trim())
        .bind(c.customer)
        .bind(c.supplier)
        .bind(c.phone.trim())
        .bind(c.email.trim())
        .bind(c.address.trim())
        .bind(c.tax_number.trim())
        .bind(limit)
        .bind(terms);
    if let Some(id) = c.id {
        query = query.bind(id);
    }
    query
        .fetch_optional(pool)
        .await
        .map_err(|e| {
            if e.as_database_error()
                .is_some_and(|d| d.is_unique_violation())
            {
                "This PAN/VAT number already belongs to a contact. Edit that contact to add a role."
                    .into()
            } else {
                error(e)
            }
        })?
        .ok_or_else(|| "Contact no longer available. Reopen Contacts.".into())
}

#[test]
fn directory_round_trip() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("contacts-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        let customer = || Contact {
            name: "  A  ".into(),
            customer: true,
            credit_limit: "125.05".into(),
            tax_number: "abc123".into(),
            ..Default::default()
        };
        let id = save(&pool, customer()).await.unwrap();
        assert!(
            save(
                &pool,
                Contact {
                    tax_number: " ABC123 ".into(),
                    ..customer()
                }
            )
            .await
            .is_err()
        );
        assert!(
            save(
                &pool,
                Contact {
                    customer: false,
                    ..customer()
                }
            )
            .await
            .is_err()
        );
        assert!(
            save(
                &pool,
                Contact {
                    credit_limit: "1.001".into(),
                    ..customer()
                }
            )
            .await
            .is_err()
        );
        let mut first = list(&pool).await.unwrap().remove(0);
        assert_eq!(first.name, "A");
        assert_eq!(first.credit_limit, "125.05");
        first.supplier = true;
        first.terms = "30 days".into();
        first.credit_limit = "0".into();
        assert_eq!(save(&pool, first).await.unwrap(), id);
        for name in ["B", "C"] {
            save(
                &pool,
                Contact {
                    name: name.into(),
                    supplier: true,
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        }
        // A second business can share a tax number but cannot be listed or edited here.
        sqlx::query("INSERT INTO businesses(name) VALUES ('Other')")
            .execute(&pool)
            .await
            .unwrap();
        let other=sqlx::query("INSERT INTO contacts(business_id,name,customer,supplier,tax_number) VALUES (2,'Other',1,0,'abc123')").execute(&pool).await.unwrap();
        assert!(
            save(
                &pool,
                Contact {
                    id: Some(other.last_insert_rowid()),
                    tax_number: String::new(),
                    ..customer()
                }
            )
            .await
            .is_err()
        );
        pool.close().await;
        let pool = crate::database::open(&path).await.unwrap();
        let rows = list(&pool).await.unwrap();
        assert_eq!(rows.len(), 3);
        assert!(rows[0].customer && rows[0].supplier);
        assert_eq!(rows[0].terms, "30 days");
        assert_eq!(rows[0].credit_limit, "0.00");
        assert_eq!(rows[1].credit_limit, "");
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
