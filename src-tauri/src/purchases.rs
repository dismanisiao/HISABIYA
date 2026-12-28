//! Supplier bills post inventory, settlement and optional recoverable VAT atomically.
use crate::ledger::{error, nonnegative_paisa, paisa};
use crate::workspace::WorkspaceDb;
use sqlx::{Row, SqlitePool};
use tauri::State;

#[derive(serde::Deserialize)]
pub(crate) struct Bill {
    supplier: i64,
    reference: String,
    date: String,
    payment: String,
    notes: String,
    vat: String,
    items: Vec<Item>,
}
#[derive(serde::Deserialize)]
struct Item {
    product: i64,
    quantity: i64,
    cost: String,
}

#[tauri::command]
pub(crate) async fn post_purchase(
    state: State<'_, WorkspaceDb>,
    bill: Bill,
) -> Result<i64, String> {
    post(&state.pool()?, bill).await
}

pub(crate) async fn post(pool: &SqlitePool, bill: Bill) -> Result<i64, String> {
    let reference = bill.reference.trim();
    let credit = match bill.payment.as_str() {
        "Cash" => "1000",
        "Bank" => "1010",
        "Credit" => "2000",
        _ => return Err("Choose a payment method.".into()),
    };
    if !(1..=60).contains(&reference.chars().count())
        || bill.notes.chars().count() > 500
        || !(1..=100).contains(&bill.items.len())
    {
        return Err("Enter a bill reference and 1–100 product lines.".into());
    }

    // Parse decimal prices once. Reject duplicate products and oversized bills before writing.
    let vat = nonnegative_paisa(&bill.vat).ok_or("Enter a valid recoverable VAT amount.")?;
    let mut lines = std::collections::BTreeMap::new();
    let mut goods = 0i64;
    for line in bill.items {
        let cost =
            paisa(&line.cost).ok_or("Enter a positive unit cost with up to two decimal places.")?;
        if !(1..=999_999_999).contains(&line.quantity) {
            return Err("Enter a positive whole quantity.".into());
        }
        if lines.insert(line.product, (line.quantity, cost)).is_some() {
            return Err("Combine duplicate products into one line.".into());
        }
        goods = cost
            .checked_mul(line.quantity)
            .and_then(|n| n.checked_add(goods))
            .filter(|v| *v <= 99_999_999_999_999 - vat)
            .ok_or("Bill exceeds the supported amount.")?;
    }

    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    let supplier:Option<String>=sqlx::query_scalar(
        "SELECT name FROM contacts WHERE id=? AND supplier=1 AND business_id=(SELECT id FROM current_business)"
    ).bind(bill.supplier).fetch_optional(&mut *tx).await.map_err(error)?;
    let name = supplier.ok_or("Select an existing supplier.")?;
    let valid: bool = sqlx::query_scalar(
        "SELECT length(?1)=10 AND date(?1,'+0 days') IS ?1 AND ?1<=date('now','localtime')",
    )
    .bind(&bill.date)
    .fetch_one(&mut *tx)
    .await
    .map_err(error)?;
    if !valid {
        return Err("Use a valid purchase date through today.".into());
    }

    // Only provision the VAT account when needed. Never repurpose a custom account.
    if vat > 0 {
        sqlx::query(
            "INSERT INTO accounts(business_id,code,name,kind)
            VALUES ((SELECT id FROM current_business),'1300','Recoverable VAT','asset')
            ON CONFLICT(business_id,code) DO NOTHING",
        )
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    }
    let mut entries = Vec::new();
    for (code, label, amount) in [
        ("1200", "Inventory", goods),
        ("1300", "Recoverable VAT", vat),
    ] {
        if amount == 0 {
            continue;
        }
        let memo = format!("Purchase {reference} · {name} · {label}")
            .chars()
            .take(200)
            .collect::<String>();
        let journal = sqlx::query(
            "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
             SELECT b.id,?,?,d.id,c.id,? FROM current_business b
             JOIN accounts d ON d.business_id=b.id AND d.code=? AND d.name=? AND d.kind='asset'
             JOIN accounts c ON c.business_id=b.id AND c.code=? AND c.name=?
             AND c.kind=CASE WHEN c.code='2000' THEN 'liability' ELSE 'asset' END",
        )
        .bind(&bill.date)
        .bind(memo)
        .bind(amount)
        .bind(code)
        .bind(label)
        .bind(credit)
        .bind(if credit == "2000" {
            "Accounts payable"
        } else {
            &bill.payment
        })
        .execute(&mut *tx)
        .await
        .map_err(error)?;
        if journal.rows_affected() != 1 {
            return Err(format!(
                "Check the configured accounts for {label} and {}.",
                bill.payment
            ));
        }
        let entry = journal.last_insert_rowid();
        entries.push(entry);
        sqlx::query("INSERT INTO audit_events(event,entry_id) VALUES ('purchase.posted',?)")
            .bind(entry)
            .execute(&mut *tx)
            .await
            .map_err(error)?;
    }

    // Every line must belong to this business. Any failure rolls back both journals.
    let receipt=sqlx::query(
        "INSERT INTO purchases(business_id,supplier_id,reference,payment,notes,entry_id,vat_entry,warehouse_id)
         VALUES ((SELECT id FROM current_business),?,?,?,?,?,?,
         (SELECT id FROM warehouses WHERE business_id=(SELECT id FROM current_business) AND name='Main Store'))"
    ).bind(bill.supplier).bind(reference).bind(bill.payment).bind(bill.notes.trim()).bind(entries[0])
     .bind(entries.get(1).copied()).execute(&mut *tx).await.map_err(|e|{
        if e.as_database_error().is_some_and(|d|d.is_unique_violation()){
            "This supplier already has a bill with that reference.".into()
        }else{error(e)}
    })?.last_insert_rowid();
    for (product, (qty, cost)) in lines {
        // A historical receipt must not silently change previously posted sale costs.
        if sqlx::query_scalar::<_,bool>(
            "SELECT EXISTS(SELECT 1 FROM stock_movements i JOIN journal_headers s ON s.id=i.entry_id
             WHERE i.product_id=? AND s.posted_on>? AND s.business_id=(SELECT id FROM current_business)
             AND (i.quantity<0 OR s.source_id IS NULL))"
        ).bind(product).bind(&bill.date).fetch_one(&mut *tx).await.map_err(error)? {
            return Err("A product has a later sale or stock change. Use a later purchase date.".into());
        }
        sqlx::query(
            "INSERT INTO purchase_items(business_id,purchase_id,product_id,quantity,unit_paisa)
            VALUES ((SELECT id FROM current_business),?,?,?,?)",
        )
        .bind(receipt)
        .bind(product)
        .bind(qty)
        .bind(cost)
        .execute(&mut *tx)
        .await
        .map_err(|_| "Could not save a product line. Check your product selection.")?;
    }
    tx.commit().await.map_err(error)?;
    Ok(receipt)
}

#[derive(serde::Serialize)]
pub(crate) struct Receipt {
    id: i64,
    date: String,
    supplier: String,
    reference: String,
    payment: String,
    notes: String,
    total: String,
    due: String,
    vat: String,
    lines: Vec<(String, String, i64, String)>,
}

#[tauri::command]
pub(crate) async fn purchase_history(
    state: State<'_, WorkspaceDb>,
) -> Result<Vec<Receipt>, String> {
    history(&state.pool()?).await.map_err(error)
}

async fn history(pool: &SqlitePool) -> Result<Vec<Receipt>, sqlx::Error> {
    let rows=sqlx::query(
        "SELECT b.*,c.name AS supplier,p.sku||' · '||p.name AS product,p.unit,i.quantity,i.unit_paisa
         FROM purchase_balances b JOIN contacts c ON c.id=b.supplier_id
         JOIN purchase_items i ON i.purchase_id=b.id JOIN products p ON p.id=i.product_id
         WHERE b.business_id=(SELECT id FROM current_business)
         ORDER BY b.posted_on DESC,b.id DESC,p.sku"
    ).fetch_all(pool).await?;
    let mut result = Vec::<Receipt>::new();
    for r in rows {
        let id = r.try_get("id")?;
        if result.last().is_none_or(|b| b.id != id) {
            result.push(Receipt {
                id,
                date: r.try_get("posted_on")?,
                supplier: r.try_get("supplier")?,
                reference: r.try_get("reference")?,
                payment: r.try_get("payment")?,
                notes: r.try_get("notes")?,
                total: r.try_get::<i64, _>("total")?.to_string(),
                due: r.try_get::<i64, _>("due")?.to_string(),
                vat: r.try_get::<i64, _>("vat")?.to_string(),
                lines: vec![],
            });
        }
        result.last_mut().unwrap().lines.push((
            r.try_get("product")?,
            r.try_get("unit")?,
            r.try_get("quantity")?,
            r.try_get::<i64, _>("unit_paisa")?.to_string(),
        ));
    }
    Ok(result)
}

#[test]
fn purchase_flow() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("purchase-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        sqlx::query("INSERT INTO contacts(business_id,name,customer,supplier) VALUES (1,'Supply',0,1),(1,'Client',1,0)").execute(&pool).await.unwrap();
        sqlx::query("INSERT INTO products(business_id,sku,name,category,unit,reorder_level) VALUES (1,'A','Tea','','Box',1),(1,'B','Coffee','','Bag',1)").execute(&pool).await.unwrap();
        let bill = |reference: &str, payment: &str, price: &str| Bill {
            reference: reference.into(),
            date: "2025-01-01".into(),
            supplier: 1,
            payment: payment.into(),
            notes: String::new(),
            vat: "0".into(),
            items: vec![Item {
                product: 1,
                quantity: 10,
                cost: price.into(),
            }],
        };
        post(&pool, bill("A", "Cash", "100")).await.unwrap();
        let mut credit = bill("B", "Credit", "120");
        credit.items.push(Item {
            product: 2,
            quantity: 2,
            cost: "10.05".into(),
        });
        credit.vat = "5.02".into();
        post(&pool, credit).await.unwrap();

        // Verify the blueprint's weighted average example and isolate recoverable VAT.
        let stock = crate::inventory::register(&pool).await.unwrap();
        assert_eq!(stock[0].average.as_deref(), Some("11000"));
        assert_eq!(stock[1].average.as_deref(), Some("1005"));
        let receipts = history(&pool).await.unwrap();
        assert_eq!(receipts[0].lines.len(), 2);
        assert_eq!(receipts[0].total, "122512");
        assert_eq!(
            crate::contacts::list(&pool).await.unwrap()[1].payable,
            "122512"
        );

        // The final line fails after the header was written. No partial bill may survive.
        let mut invalid = bill("C", "Bank", "10");
        invalid.items.push(Item {
            product: 999,
            quantity: 1,
            cost: "15".into(),
        });
        assert!(post(&pool, invalid).await.is_err());
        assert!(post(&pool, bill("a", "Credit", "10")).await.is_err());
        let mut wrong = bill("D", "Credit", "1");
        wrong.supplier = 2;
        assert!(post(&pool, wrong).await.is_err());
        post(&pool, bill("C", "Bank", "10")).await.unwrap();
        let totals:(i64,i64,i64,i64)=sqlx::query_as(
            "SELECT (SELECT count(*) FROM purchases),(SELECT count(*) FROM journal_entries),
             (SELECT sum(value_paisa) FROM stock_movements),
             (SELECT sum(movement) FROM journal_lines JOIN accounts a ON a.id=account_id WHERE a.code='1200')"
        ).fetch_one(&pool).await.unwrap();
        assert_eq!(totals, (3, 4, 232010, 232010));
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}

#[cfg(test)]
pub(crate) async fn test_receipt(
    pool: &SqlitePool,
    reference: &str,
    price: &str,
) -> Result<i64, String> {
    post(
        pool,
        Bill {
            supplier: 1,
            date: "2025-01-01".into(),
            payment: "Cash".into(),
            reference: reference.into(),
            vat: "0".into(),
            notes: String::new(),
            items: vec![
                Item {
                    product: 1,
                    quantity: 10,
                    cost: price.into(),
                },
                Item {
                    product: 2,
                    quantity: 1,
                    cost: "10".into(),
                },
            ],
        },
    )
    .await
}
