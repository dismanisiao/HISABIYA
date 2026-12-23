//! Product register. Stock comes only from movements linked to posted journals.
use crate::ledger::{error, paisa};
use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Deserialize)]
pub(crate) struct Product {
    sku: String,
    name: String,
    category: String,
    unit: String,
    reorder: i64,
    opening: Option<Opening>,
}

#[derive(serde::Deserialize)]
struct Opening {
    date: String,
    quantity: i64,
    cost: String,
}

#[tauri::command]
pub(crate) async fn create_product(
    state: State<'_, crate::workspace::WorkspaceDb>,
    product: Product,
) -> Result<(), String> {
    create(&state.pool()?, product).await
}

async fn create(pool: &SqlitePool, product: Product) -> Result<(), String> {
    // Validate at the service boundary as well as in the form.
    let sku = product.sku.trim();
    let name = product.name.trim();
    let unit = product.unit.trim();
    if !(1..=40).contains(&sku.chars().count())
        || !(1..=100).contains(&name.chars().count())
        || !(1..=24).contains(&unit.chars().count())
        || product.category.chars().count() > 60
        || !(0..=999_999_999).contains(&product.reorder)
    {
        return Err("Check the SKU, name, unit, category and reorder level.".into());
    }
    let mut tx = pool.begin().await.map_err(error)?;
    let item = sqlx::query(
        "INSERT INTO products(business_id,sku,name,category,unit,reorder_level)
         VALUES ((SELECT id FROM current_business),?,?,?,?,?)",
    )
    .bind(sku)
    .bind(name)
    .bind(product.category.trim())
    .bind(unit)
    .bind(product.reorder)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        if e.as_database_error()
            .is_some_and(|d| d.is_unique_violation())
        {
            "This SKU already exists. Choose a different code.".into()
        } else {
            error(e)
        }
    })?;

    if let Some(opening) = product.opening {
        // Only owner-contributed stock is supported here. Purchases need their own source.
        let total = paisa(&opening.cost)
            .and_then(|p| p.checked_mul(opening.quantity))
            .filter(|v| (1..=99_999_999_999_999).contains(v) && opening.quantity <= 999_999_999)
            .ok_or("Enter a positive whole quantity and a valid unit cost in NPR.")?;
        let entry=sqlx::query(
            "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
             SELECT b.id,?1,?2,d.id,c.id,?3 FROM current_business b
             JOIN accounts d ON d.business_id=b.id AND d.code='1200' AND d.kind='asset' AND d.name='Inventory'
             JOIN accounts c ON c.business_id=b.id AND c.code='3000' AND c.kind='equity' AND c.name='Owner capital'
             WHERE length(?1)=10 AND date(?1,'+0 days') IS ?1 AND ?1<=date('now','localtime')"
        ).bind(opening.date).bind(format!("Opening stock · {sku} · {name}")).bind(total)
         .execute(&mut *tx).await.map_err(error)?;
        if entry.rows_affected() != 1 {
            return Err("Check the date and the Inventory and Owner capital accounts.".into());
        }

        // Product, journal, movement and audit event commit together.
        sqlx::query(
            "INSERT INTO inventory_movements(business_id,product_id,warehouse_id,entry_id,kind,quantity)
             VALUES ((SELECT id FROM current_business),?,
             (SELECT id FROM warehouses WHERE business_id=(SELECT id FROM current_business) AND name='Main Store'),
             ?,'opening',?)"
        ).bind(item.last_insert_rowid()).bind(entry.last_insert_rowid()).bind(opening.quantity)
        .execute(&mut *tx).await.map_err(error)?;
    }
    tx.commit().await.map_err(error)
}

#[derive(serde::Serialize)]
pub(crate) struct Stock {
    id: i64,
    sku: String,
    name: String,
    category: String,
    unit: String,
    reorder: i64,
    quantity: i64,
    value: String,
    pub(crate) average: Option<String>,
    history: Vec<(String, i64, String, i64, String, String)>,
}

#[tauri::command]
pub(crate) async fn products(
    state: State<'_, crate::workspace::WorkspaceDb>,
) -> Result<Vec<Stock>, String> {
    register(&state.pool()?).await.map_err(error)
}

pub(crate) async fn register(pool: &SqlitePool) -> Result<Vec<Stock>, sqlx::Error> {
    // One ordered read keeps balances consistent with the displayed movement history.
    use sqlx::Row;
    let rows=sqlx::query(
        "SELECT p.*,m.quantity,j.id AS journal_id,j.posted_on,m.value_paisa AS paisa,m.source,w.name AS warehouse,
         coalesce(sum(m.quantity) OVER (PARTITION BY p.id),0) AS on_hand,
         coalesce(sum(m.value_paisa) OVER (PARTITION BY p.id),0) AS stock_value
         FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id
         LEFT JOIN journal_entries j ON j.id=m.entry_id LEFT JOIN warehouses w ON w.id=m.warehouse_id
         WHERE p.business_id=(SELECT id FROM current_business)
         ORDER BY p.sku,j.posted_on,j.id"
    ).fetch_all(pool).await?;
    let mut result = Vec::<Stock>::new();
    for row in rows {
        let id = row.try_get("id")?;
        if result.last().is_none_or(|s| s.id != id) {
            // Round only the displayed weighted average. Retain the exact stock value.
            let qty: i64 = row.try_get("on_hand")?;
            let value: i64 = row.try_get("stock_value")?;
            let average = (qty > 0)
                .then(|| ((i128::from(value) + i128::from(qty) / 2) / i128::from(qty)).to_string());
            result.push(Stock {
                id,
                sku: row.try_get("sku")?,
                name: row.try_get("name")?,
                category: row.try_get("category")?,
                unit: row.try_get("unit")?,
                reorder: row.try_get("reorder_level")?,
                quantity: qty,
                average,
                value: value.to_string(),
                history: vec![],
            });
        }
        // A product without a movement still gets a zero balance above.
        if let Some(journal) = row.try_get::<Option<i64>, _>("journal_id")? {
            let item = result.last_mut().unwrap();
            item.history.push((
                row.try_get("posted_on")?,
                journal,
                row.try_get("warehouse")?,
                row.try_get("quantity")?,
                row.try_get::<i64, _>("paisa")?.to_string(),
                row.try_get("source")?,
            ));
        }
    }
    Ok(result)
}

#[tauri::command]
pub(crate) async fn stock_value(
    state: State<'_, crate::workspace::WorkspaceDb>,
) -> Result<String, String> {
    // Return exact paisa for the workspace summary without loading product details.
    sqlx::query_scalar(
        "SELECT CAST(coalesce(sum(m.value_paisa),0) AS TEXT)
        FROM stock_movements m
        WHERE m.business_id=(SELECT id FROM current_business)",
    )
    .fetch_one(&state.pool()?)
    .await
    .map_err(error)
}

#[test]
fn opening_stock_matches_journal_and_rejects_invalid_products() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("stock-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        let item = |sku: &str, cost: Option<&str>| Product {
            sku: sku.into(),
            name: "Tea".into(),
            category: "Groceries".into(),
            unit: "Box".into(),
            reorder: 2,
            opening: cost.map(|price| Opening {
                date: "2026-01-01".into(),
                quantity: 3,
                cost: price.into(),
            }),
        };
        create(&pool, item("A", Some("12.35"))).await.unwrap();
        create(&pool, item("B", None)).await.unwrap();
        assert!(create(&pool, item("a", Some("12"))).await.is_err());
        assert!(create(&pool, item("C", Some("-1"))).await.is_err());
        assert!(
            create(&pool, item("D", Some("999999999999.99")))
                .await
                .is_err()
        );

        // Future receipts cannot count as on-hand inventory.
        let mut future = item("E", Some("1"));
        future.opening.as_mut().unwrap().date = "2999-01-01".into();
        assert!(create(&pool, future).await.is_err());

        // Verify that journal and inventory agree after the database is reopened.
        pool.close().await;
        let pool = crate::database::open(&path).await.unwrap();
        let stock = register(&pool).await.unwrap();
        assert_eq!(stock.len(), 2);
        assert_eq!(stock[0].quantity, 3);
        assert_eq!(stock[0].value, "3705");
        assert_eq!(stock[0].history.len(), 1);
        assert!(stock[1].history.is_empty());
        assert_eq!(stock[1].value, "0");
        let postings: Vec<(String, String, i64)> = sqlx::query_as(
            "SELECT d.code,c.code,j.paisa FROM journal_entries j
             JOIN accounts d ON d.id=j.debit_id JOIN accounts c ON c.id=j.credit_id
             JOIN audit_events e ON e.entry_id=j.id WHERE e.event='inventory.opening'",
        )
        .fetch_all(&pool)
        .await
        .unwrap();
        assert_eq!(postings, vec![("1200".into(), "3000".into(), 3705)]);
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
}
