//! Stock corrections and returns share one write lock with their journal.
use crate::ledger::{error, paisa, write_journal};
use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;
use std::collections::{BTreeMap, BTreeSet};

const MAX: i64 = 99_999_999_999_999;

#[tauri::command]
pub(crate) async fn add_product_unit(
    state: tauri::State<'_, WorkspaceDb>,
    product: i64,
    name: String,
    numerator: i64,
    denominator: i64,
) -> Result<i64, String> {
    unit(&state.pool()?, product, name.trim(), numerator, denominator).await
}

async fn unit(
    pool: &SqlitePool,
    product: i64,
    name: &str,
    numerator: i64,
    denominator: i64,
) -> Result<i64, String> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    sqlx::query("INSERT INTO units(name) VALUES(?) ON CONFLICT(name) DO NOTHING")
        .bind(name)
        .execute(&mut *tx)
        .await
        .map_err(|_| "Use a unit name of 1–24 characters.")?;
    let id = sqlx::query_scalar(
        "INSERT INTO product_units(product_id,unit_id,numerator,denominator)
        SELECT p.id,u.id,?,? FROM products p JOIN units u ON u.name=?
        WHERE p.id=? AND p.business_id=(SELECT id FROM current_business) RETURNING unit_id",
    )
    .bind(numerator)
    .bind(denominator)
    .bind(name)
    .bind(product)
    .fetch_one(&mut *tx)
    .await
    .map_err(|_| "Check the product, unique unit and positive ratio.")?;
    tx.commit().await.map_err(error)?;
    Ok(id)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Adjustment,
    SalesReturn,
    PurchaseReturn,
}

#[derive(serde::Deserialize)]
pub(crate) struct Change {
    kind: Kind,
    document: Option<i64>,
    date: String,
    reason: String,
    request_id: String,
    items: Vec<Item>,
}

#[derive(serde::Deserialize)]
struct Item {
    product: i64,
    unit: Option<i64>,
    quantity: i64,
    unit_cost: Option<String>,
}

#[tauri::command]
pub(crate) async fn post_stock_change(
    state: tauri::State<'_, WorkspaceDb>,
    change: Change,
) -> Result<i64, String> {
    post(&state.pool()?, change).await
}

// Cumulative rounding ensures that the final return clears every remaining paisa.
fn share(amount: i64, part: i64, whole: i64) -> i64 {
    ((i128::from(amount) * i128::from(part) + i128::from(whole) / 2) / i128::from(whole)) as i64
}

async fn post(pool: &SqlitePool, change: Change) -> Result<i64, String> {
    let reason = change.reason.trim();
    if change.request_id.len() != 36
        || !(1..=150).contains(&reason.chars().count())
        || !(1..=100).contains(&change.items.len())
    {
        return Err("Supply a request ID, reason and 1–100 stock lines.".into());
    }
    let (sale, purchase) = match (change.kind, change.document) {
        (Kind::Adjustment, None) => (None, None),
        (Kind::SalesReturn, Some(id)) => (Some(id), None),
        (Kind::PurchaseReturn, Some(id)) => (None, Some(id)),
        _ => return Err("Select the original document for a return.".into()),
    };
    let adjustment = sale.is_none() && purchase.is_none();
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    let business: i64 = sqlx::query_scalar("SELECT id FROM current_business")
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
    if let Some(id) =
        sqlx::query_scalar("SELECT id FROM stock_changes WHERE business_id=? AND request_id=?")
            .bind(business)
            .bind(&change.request_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(error)?
    {
        return Ok(id);
    }
    let valid: bool = sqlx::query_scalar(
        "SELECT length(?1)=10 AND date(?1,'+0 days') IS ?1 AND ?1<=date('now','localtime')",
    )
    .bind(&change.date)
    .fetch_one(&mut *tx)
    .await
    .map_err(error)?;
    if !valid {
        return Err("Choose a valid date through today.".into());
    }
    let (warehouse,payment,subtotal,net,tax,due):(i64,String,i64,i64,i64,i64)=sqlx::query_as(
        "SELECT warehouse_id,payment,revenue+discount,revenue,vat,due FROM sale_balances WHERE business_id=?1 AND id=?2
         UNION ALL SELECT warehouse_id,payment,goods,goods,vat,due FROM purchase_balances WHERE business_id=?1 AND id=?3
         UNION ALL SELECT id,'',0,0,0,0 FROM warehouses WHERE business_id=?1 AND name='Main Store' AND ?2 IS NULL AND ?3 IS NULL")
        .bind(business).bind(sale).bind(purchase).fetch_optional(&mut *tx).await.map_err(error)?
        .ok_or("Document or warehouse not found.")?;
    let mut seen = BTreeSet::new();
    let mut lines = Vec::new();
    let mut stock = 0i64;
    let mut gross = 0i64;
    for item in change.items {
        if !seen.insert(item.product)
            || !(1..=999_999_999).contains(&item.quantity.unsigned_abs())
            || (!adjustment && item.quantity < 0)
        {
            return Err("Use one line per product and positive quantities for returns.".into());
        }
        let (unit,num,den):(i64,i64,i64)=sqlx::query_as("SELECT u.id,r.numerator,r.denominator FROM products p
            JOIN product_units r ON r.product_id=p.id JOIN units u ON u.id=r.unit_id
            WHERE p.business_id=? AND p.id=? AND (CASE WHEN ?3 IS NULL THEN u.name=p.unit ELSE u.id=?3 END)")
            .bind(business).bind(item.product).bind(item.unit).fetch_optional(&mut *tx).await.map_err(error)?.ok_or("Unknown product or unit.")?;
        let scaled = item.quantity * num;
        if scaled % den != 0 || (scaled / den).abs() > 999_999_999 {
            return Err("Enter a whole number of base units in range.".into());
        }
        let qty = if purchase.is_some() {
            -scaled / den
        } else {
            scaled / den
        };
        let (available, value): (i64, i64) = sqlx::query_as(
            "SELECT coalesce(sum(quantity),0),coalesce(sum(value_paisa),0)
            FROM stock_movements WHERE product_id=? AND warehouse_id=?",
        )
        .bind(item.product)
        .bind(warehouse)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
        let issued = || {
            crate::sales::issue_cost(value, available, -qty)
                .map(|n| -n)
                .ok_or("Not enough stock for this change.")
        };
        let delta = if adjustment && qty > 0 {
            let cost = item
                .unit_cost
                .as_deref()
                .and_then(paisa)
                .ok_or("Enter a positive NPR cost per base unit for stock gains.")?;
            cost.checked_mul(qty).ok_or("Stock value too large.")?
        } else if adjustment {
            issued()?
        } else {
            let (sold,price,cost,prior):(i64,i64,i64,i64)=sqlx::query_as(
                "SELECT quantity,price,cost,coalesce((SELECT sum(x.quantity) FROM stock_change_items x JOIN stock_changes c ON c.id=x.change_id
                  WHERE c.sale_id=?1 AND x.product_id=?3),0) FROM sale_items WHERE sale_id=?1 AND product_id=?3
                 UNION ALL SELECT quantity,unit_paisa,0,coalesce((SELECT sum(-x.quantity) FROM stock_change_items x JOIN stock_changes c ON c.id=x.change_id
                  WHERE c.purchase_id=?2 AND x.product_id=?3),0) FROM purchase_items WHERE purchase_id=?2 AND product_id=?3")
                .bind(sale).bind(purchase).bind(item.product).fetch_optional(&mut *tx).await.map_err(error)?.ok_or("Product is missing from the original document.")?;
            if prior + qty.abs() > sold {
                return Err("Return exceeds the remaining document quantity.".into());
            }
            gross += qty.abs() * price;
            if sale.is_some() {
                share(cost, prior + qty, sold) - share(cost, prior, sold)
            } else {
                issued()?
            }
        };
        if delta.unsigned_abs() > MAX as u64 {
            return Err("Stock line exceeds the supported value.".into());
        }
        stock += delta;
        let entered = if purchase.is_some() {
            -item.quantity
        } else {
            item.quantity
        };
        lines.push((item.product, unit, entered, qty, delta));
    }
    let (goods, vat) = if adjustment {
        (0, 0)
    } else {
        let prior: i64 = sqlx::query_scalar(
            "SELECT coalesce(sum(abs(i.quantity)*coalesce(s.price,p.unit_paisa)),0)
            FROM stock_changes c JOIN stock_change_items i ON i.change_id=c.id
            LEFT JOIN sale_items s ON s.sale_id=c.sale_id AND s.product_id=i.product_id
            LEFT JOIN purchase_items p ON p.purchase_id=c.purchase_id AND p.product_id=i.product_id
            WHERE c.sale_id=? OR c.purchase_id=?",
        )
        .bind(sale)
        .bind(purchase)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
        let allocated = |n| share(n, prior + gross, subtotal) - share(n, prior, subtotal);
        (allocated(net), allocated(tax))
    };
    if payment == "Credit" && goods + vat > due {
        return Err("Return exceeds outstanding credit. A refund is required.".into());
    }
    let settlement = match payment.as_str() {
        "Cash" => "1000",
        "Bank" => "1010",
        "Credit" if sale.is_some() => "1100",
        "Credit" => "2000",
        _ => "",
    };
    let mut amounts = vec![("1200", stock)];
    if sale.is_some() {
        amounts.extend([
            ("5000", -stock),
            ("4000", goods),
            ("2100", vat),
            (settlement, -goods - vat),
        ]);
    } else if purchase.is_some() {
        amounts.extend([
            (settlement, goods + vat),
            ("1300", -vat),
            ("5000", -goods - stock),
        ]);
    } else {
        if stock == 0 {
            return Err("Record equal-value gains and losses separately.".into());
        }
        sqlx::query("INSERT INTO accounts(business_id,code,name,kind) VALUES(?,'5900','Inventory adjustments','expense')
            ON CONFLICT(business_id,code) DO NOTHING").bind(business).execute(&mut *tx).await.map_err(error)?;
        amounts.push(("5900", -stock));
    }
    let mut postings = BTreeMap::new();
    for (code, value) in amounts {
        if value == 0 {
            continue;
        }
        let account:i64=sqlx::query_scalar("SELECT id FROM accounts WHERE business_id=? AND code=? AND is_active=1
            AND kind=CASE code WHEN '5000' THEN 'expense' WHEN '5900' THEN 'expense' WHEN '4000' THEN 'income'
            WHEN '2100' THEN 'liability' WHEN '2000' THEN 'liability' ELSE 'asset' END
            AND (code<>'5900' OR name='Inventory adjustments')")
            .bind(business).bind(code).fetch_optional(&mut *tx).await.map_err(error)?.ok_or_else(||format!("Check account {code}."))?;
        postings.insert(account, value);
    }
    let label = if let Some(n) = sale {
        format!("Sales return INV-{n:06}")
    } else if let Some(n) = purchase {
        format!("Purchase return #{n}")
    } else {
        "Stock adjustment".into()
    };
    let id = write_journal(&mut tx, &change.date, reason, Some(&label), postings).await?;
    for (product, unit, entered, qty, value) in lines {
        sqlx::query("INSERT INTO stock_change_items(business_id,change_id,product_id,unit_id,entered_quantity,quantity,value_paisa)
            VALUES(?,?,?,?,?,?,?)").bind(business).bind(id).bind(product).bind(unit).bind(entered).bind(qty).bind(value)
            .execute(&mut *tx).await.map_err(error)?;
    }
    sqlx::query("INSERT INTO stock_changes(id,business_id,warehouse_id,sale_id,purchase_id,reason,request_id,goods,vat)
        VALUES(?,?,?,?,?,?,?,?,?)").bind(id).bind(business).bind(warehouse).bind(sale).bind(purchase).bind(reason).bind(change.request_id)
        .bind(goods).bind(vat).execute(&mut *tx).await.map_err(|_|"Check the original document, available stock and posting date.")?;
    tx.commit().await.map_err(error)?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn change(n: u32, kind: Kind, quantity: i64) -> Change {
        Change {
            document: if matches!(kind, Kind::Adjustment) {
                None
            } else {
                Some(1)
            },
            kind,
            request_id: format!("{n:036}"),
            reason: "Test change".into(),
            date: "2025-03-01".into(),
            items: vec![Item {
                product: 1,
                unit: None,
                quantity,
                unit_cost: None,
            }],
        }
    }

    #[test]
    fn reconcile_returns_and_adjustments() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir().join(format!(
                "hisabiya-returns-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            std::fs::create_dir(&path).unwrap();
            let pool = crate::database::open(&path).await.unwrap();
            sqlx::raw_sql("INSERT INTO contacts(business_id,name,customer,supplier) VALUES(1,'Vendor',0,1),(1,'Buyer',1,0);
                INSERT INTO products(business_id,sku,name,category,unit,reorder_level)
                VALUES(1,'A','Tea','','Box',1),(1,'B','Coffee','','Bag',1);").execute(&pool).await.unwrap();
            crate::purchases::test_receipt(&pool, "P1", "100")
                .await
                .unwrap();
            let invoice=serde_json::from_value(json!({
                "request_id":format!("{:036}",123),"date":"2025-02-01","customer":2,"payment":"Credit",
                "discount":"0.01","vat":"1.01","notes":"","items":[{"product":1,"quantity":3,"price":"150"}]
            })).unwrap();
            crate::sales::post(&pool, invoice).await.unwrap();
            use Kind::*;
            let first = post(&pool, change(1, SalesReturn, 1)).await.unwrap();
            assert_eq!(first, post(&pool, change(1, SalesReturn, 1)).await.unwrap());
            assert!(post(&pool, change(2, SalesReturn, 3)).await.is_err());
            post(&pool, change(3, SalesReturn, 2)).await.unwrap();
            let totals:(i64,i64,i64)=sqlx::query_as("SELECT sum(goods),sum(vat),(SELECT due FROM sale_balances WHERE id=1) FROM stock_changes").fetch_one(&pool).await.unwrap();
            assert_eq!(totals, (44999, 101, 0));
            let pack = unit(&pool, 1, "Pack", 2, 1).await.unwrap();
            let mut purchase = change(4, PurchaseReturn, 2);
            purchase.items[0].unit = Some(pack);
            post(&pool, purchase).await.unwrap();
            assert!(post(&pool, change(5, PurchaseReturn, 7)).await.is_err());
            let mut gain = change(6, Adjustment, 1);
            gain.items[0].unit_cost = Some("100.00".into());
            post(&pool, gain).await.unwrap();
            post(&pool, change(7, Adjustment, -2)).await.unwrap();
            assert!(post(&pool, change(8, Adjustment, -6)).await.is_err());
            let mut early = change(9, Adjustment, -1);
            early.date = "2025-02-15".into();
            assert!(post(&pool, early).await.is_err());
            let stock = crate::inventory::register(&pool).await.unwrap();
            assert_eq!(stock.len(), 2);
            let state:(i64,i64,i64,i64)=sqlx::query_as("SELECT sum(quantity),sum(value_paisa),
                (SELECT signed_paisa FROM trial_balance WHERE code='1200'),
                (SELECT count(*) FROM journal_headers WHERE source_id IS NULL) FROM stock_movements")
                .fetch_one(&pool).await.unwrap();
            assert_eq!(state, (6, 51000, 51000, 5));
            assert!(
                sqlx::query("PRAGMA foreign_key_check")
                    .fetch_optional(&pool)
                    .await
                    .unwrap()
                    .is_none()
            );
            // A partial payment leaves only the outstanding credit available for returns.
            let credit = serde_json::from_value(json!({
                "supplier":1,"reference":"P2","date":"2025-04-01","payment":"Credit","notes":"",
                "vat":"10","items":[{"product":1,"quantity":2,"cost":"100"}]
            }))
            .unwrap();
            let bill = crate::purchases::post(&pool, credit).await.unwrap();
            let settlement = serde_json::from_value(json!({
                "request_id":format!("{:036}",900),"direction":"payment","contact":1,
                "date":"2025-04-02","method":"Cash","reference":"Paid",
                "allocations":[{"document":bill,"amount":"105"}]
            }))
            .unwrap();
            crate::payments::post(&pool, settlement).await.unwrap();
            let refund = |n| {
                let mut request = change(n, PurchaseReturn, 1);
                request.document = Some(bill);
                request.date = "2025-04-03".into();
                request
            };
            post(&pool, refund(10)).await.unwrap();
            assert!(
                post(&pool, refund(11))
                    .await
                    .unwrap_err()
                    .contains("outstanding")
            );
            let due: i64 = sqlx::query_scalar("SELECT due FROM purchase_balances WHERE id=?")
                .bind(bill)
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(due, 0);
            pool.close().await;
            std::fs::remove_dir_all(path).unwrap();
        })
    }
}

#[tauri::command]
pub(crate) async fn stock_options(state: tauri::State<'_, WorkspaceDb>, product: i64)
    -> Result<Vec<(String,i64,String)>, String> {
    sqlx::query_as("SELECT 'unit',u.id,u.name||' ('||r.numerator||'/'||r.denominator||')'
        FROM product_units r JOIN units u ON u.id=r.unit_id JOIN products p ON p.id=r.product_id
        WHERE p.business_id=(SELECT id FROM current_business) AND p.id=?1
        UNION ALL SELECT 'sales_return',sale_id,'Sale #'||sale_id||' · '||posted_on
        FROM sale_items i JOIN sale_register s ON i.sale_id=s.id
        WHERE s.business_id=(SELECT id FROM current_business) AND i.product_id=?1
        UNION ALL SELECT 'purchase_return',purchase_id,'Purchase #'||purchase_id||' · '||posted_on
        FROM purchase_items i JOIN purchase_register p ON i.purchase_id=p.id
        WHERE p.business_id=(SELECT id FROM current_business) AND i.product_id=?1")
        .bind(product).fetch_all(&state.pool()?).await.map_err(error)
}
