//! Invoice posting with exact moving-average cost and a single SQLite transaction.
use crate::ledger::{error, nonnegative_paisa, paisa};
use crate::workspace::WorkspaceDb;
use sqlx::{Row, SqliteConnection, SqlitePool};
use tauri::State;

const MAX: i64 = 99_999_999_999_999;

#[derive(serde::Deserialize)]
pub(crate) struct Invoice {
    customer: i64,
    date: String,
    payment: String,
    notes: String,
    request_id: String,
    discount: String,
    vat: String,
    items: Vec<Item>,
}
#[derive(serde::Deserialize)]
struct Item {
    product: i64,
    quantity: i64,
    price: String,
}

#[tauri::command]
pub(crate) async fn post_sale(
    state: State<'_, WorkspaceDb>,
    invoice: Invoice,
) -> Result<i64, String> {
    post(&state.pool()?, invoice).await
}

// Round the extended cost once, half up, so the final unit clears the remaining value.
pub(crate) fn issue_cost(value: i64, available: i64, quantity: i64) -> Option<i64> {
    if quantity <= 0 || quantity > available || value <= 0 {
        return None;
    }
    let cost = (i128::from(value) * i128::from(quantity) + i128::from(available) / 2)
        / i128::from(available);
    i64::try_from(cost).ok()
}

async fn journal(
    db: &mut SqliteConnection,
    date: &str,
    memo: &str,
    debit: &str,
    credit: &str,
    amount: i64,
) -> Result<i64, String> {
    // Resolve system accounts within this business and reject missing mappings.
    let id=sqlx::query_scalar::<_,i64>(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
         SELECT b.id,?,?,d.id,c.id,? FROM current_business b
         JOIN accounts d ON d.business_id=b.id AND d.code=?
         JOIN accounts c ON c.business_id=b.id AND c.code=?
         WHERE d.kind=CASE d.code WHEN '5000' THEN 'expense' ELSE 'asset' END
           AND c.kind=CASE c.code WHEN '4000' THEN 'income' WHEN '2100' THEN 'liability' ELSE 'asset' END
           AND (c.code!='2100' OR c.name='VAT payable') RETURNING id"
    ).bind(date).bind(memo).bind(amount).bind(debit).bind(credit)
    .fetch_optional(&mut *db).await.map_err(error)?.ok_or_else(||format!("Check sales accounts {debit} and {credit}."))?;
    sqlx::query("INSERT INTO audit_events(event,entry_id) VALUES ('sale.posted',?)")
        .bind(id)
        .execute(db)
        .await
        .map_err(error)?;
    Ok(id)
}

pub(crate) async fn post(pool: &SqlitePool, inv: Invoice) -> Result<i64, String> {
    let debit = match inv.payment.as_str() {
        "Cash" => "1000",
        "Bank" => "1010",
        "Credit" => "1100",
        _ => return Err("Choose cash, bank or credit.".into()),
    };
    if inv.request_id.len() != 36
        || inv.notes.chars().count() > 500
        || !(1..=100).contains(&inv.items.len())
    {
        return Err("Check the invoice information and enter 1–100 items.".into());
    }
    let vat = nonnegative_paisa(&inv.vat).ok_or("Check the VAT amount.")?;
    let discount = nonnegative_paisa(&inv.discount).ok_or("Check the discount.")?;

    // Serialize stock checks and number assignment. A retried confirmation cannot post twice.
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    if let Some(id) = sqlx::query_scalar(
        "SELECT id FROM sales WHERE request_id=? AND business_id=(SELECT id FROM current_business)",
    )
    .bind(&inv.request_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?
    {
        return Ok(id);
    }
    let valid: bool = sqlx::query_scalar(
        "SELECT length(?1)=10 AND date(?1,'+0 days') IS ?1 AND ?1<=date('now','localtime')",
    )
    .bind(&inv.date)
    .fetch_one(&mut *tx)
    .await
    .map_err(error)?;
    if !valid {
        return Err("Enter a valid invoice date through today.".into());
    }
    let (name,limit,due):(String,Option<i64>,i64)=sqlx::query_as(
        "SELECT name,credit_paisa,coalesce((SELECT sum(due) FROM sale_balances WHERE customer_id=contacts.id AND payment='Credit'),0)
         FROM contacts WHERE id=? AND customer=1 AND business_id=(SELECT id FROM current_business)"
    ).bind(inv.customer).fetch_optional(&mut *tx).await.map_err(error)?.ok_or("Choose a customer from Contacts.")?;

    let mut lines = std::collections::BTreeMap::new();
    let (mut subtotal, mut cogs) = (0i64, 0i64);
    for item in inv.items {
        let price =
            paisa(&item.price).ok_or("Enter a positive unit price with up to two decimals.")?;
        if !(1..=999_999_999).contains(&item.quantity) || lines.contains_key(&item.product) {
            return Err("Use one line per product with a positive whole quantity.".into());
        }
        // Use the current register inside the write lock, never a UI stock snapshot.
        let (product,available,value,last):(String,i64,i64,String)=sqlx::query_as(
            "SELECT p.name,coalesce(sum(m.quantity),0),coalesce(sum(m.value_paisa),0),coalesce(max(j.posted_on),'')
             FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id AND m.warehouse_id=(
               SELECT id FROM warehouses WHERE business_id=p.business_id AND name='Main Store')
             LEFT JOIN journal_headers j ON j.id=m.entry_id
             WHERE p.business_id=(SELECT id FROM current_business) AND p.id=? GROUP BY p.id"
        ).bind(item.product).fetch_optional(&mut *tx).await.map_err(error)?.ok_or("Product not found.")?;
        if inv.date < last {
            return Err(format!(
                "{product} has a later stock movement. Use {last} or later."
            ));
        }
        let cost = issue_cost(value, available, item.quantity)
            .ok_or_else(|| format!("{product} has only {available} units available."))?;
        subtotal = price
            .checked_mul(item.quantity)
            .and_then(|v| subtotal.checked_add(v))
            .filter(|v| *v <= MAX)
            .ok_or("Invoice exceeds the supported amount.")?;
        cogs = cogs
            .checked_add(cost)
            .filter(|v| *v <= MAX)
            .ok_or("Stock cost exceeds the supported amount.")?;
        lines.insert(item.product, (item.quantity, price, cost));
    }
    let revenue = subtotal - discount;
    if revenue <= 0 || revenue + vat > MAX {
        return Err("Check the total and keep the discount below the subtotal.".into());
    }
    if inv.payment == "Credit" && limit.is_some_and(|max| revenue + vat > max - due) {
        return Err("This invoice would exceed the customer's credit limit.".into());
    }

    // Separate revenue, VAT and inventory cost. Each pair balances independently.
    let id: i64 = sqlx::query_scalar("SELECT coalesce(max(id),0)+1 FROM sales")
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
    let memo = format!("INV-{id:06} · {name}");
    let sale = journal(&mut tx, &inv.date, &memo, debit, "4000", revenue).await?;
    let tax = if vat > 0 {
        sqlx::query("INSERT INTO accounts(business_id,code,name,kind) VALUES ((SELECT id FROM current_business),'2100','VAT payable','liability') ON CONFLICT(business_id,code) DO NOTHING")
            .execute(&mut *tx).await.map_err(error)?;
        Some(
            journal(
                &mut tx,
                &inv.date,
                &format!("{memo} · VAT"),
                debit,
                "2100",
                vat,
            )
            .await?,
        )
    } else {
        None
    };
    let cost_entry = journal(
        &mut tx,
        &inv.date,
        &format!("{memo} · Cost of goods sold"),
        "5000",
        "1200",
        cogs,
    )
    .await?;
    sqlx::query(
        "INSERT INTO sales(id,request_id,business_id,customer_id,customer_name,address,tax_number,warehouse_id,payment,notes,discount,revenue_entry,vat_entry,cost_entry)
         SELECT ?,?,c.business_id,c.id,c.name,c.address,coalesce(c.tax_number,''),w.id,?,?,?,?,?,?
         FROM contacts c JOIN warehouses w ON w.business_id=c.business_id AND w.name='Main Store' WHERE c.id=?"
    ).bind(id).bind(inv.request_id).bind(inv.payment).bind(inv.notes.trim()).bind(discount).bind(sale).bind(tax).bind(cost_entry).bind(inv.customer)
     .execute(&mut *tx).await.map_err(error)?;
    for (product, (qty, price, cost)) in lines {
        sqlx::query("INSERT INTO sale_items(business_id,sale_id,product_id,product_name,unit,quantity,price,cost)
            SELECT business_id,?,id,sku||' · '||name,unit,?,?,? FROM products WHERE id=?")
            .bind(id).bind(qty).bind(price).bind(cost).bind(product).execute(&mut *tx).await.map_err(error)?;
    }
    tx.commit().await.map_err(error)?;
    Ok(id)
}

#[derive(serde::Serialize)]
pub(crate) struct Record {
    id: i64,
    business: String,
    customer: String,
    address: String,
    tax_number: String,
    date: String,
    payment: String,
    notes: String,
    total: String,
    due: String,
    discount: String,
    vat: String,
    profit: String,
    cost: String,
    lines: Vec<(String, String, i64, String)>,
}

#[tauri::command]
pub(crate) async fn sales_history(state: State<'_, WorkspaceDb>) -> Result<Vec<Record>, String> {
    history(&state.pool()?).await.map_err(error)
}

async fn history(pool: &SqlitePool) -> Result<Vec<Record>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT s.*,b.name AS business,i.product_name,i.unit,i.quantity,i.price
         FROM sale_balances s JOIN current_business b ON b.id=s.business_id
         JOIN sale_items i ON i.sale_id=s.id ORDER BY s.posted_on DESC,s.id DESC,i.product_id",
    )
    .fetch_all(pool)
    .await?;
    let mut invoices = Vec::<Record>::new();
    for r in rows {
        let id = r.try_get("id")?;
        if invoices.last().is_none_or(|s| s.id != id) {
            invoices.push(Record {
                id,
                business: r.try_get("business")?,
                customer: r.try_get("customer_name")?,
                address: r.try_get("address")?,
                tax_number: r.try_get("tax_number")?,
                date: r.try_get("posted_on")?,
                payment: r.try_get("payment")?,
                notes: r.try_get("notes")?,
                total: r.try_get::<i64, _>("total")?.to_string(),
                due: r.try_get::<i64, _>("due")?.to_string(),
                discount: r.try_get::<i64, _>("discount")?.to_string(),
                vat: r.try_get::<i64, _>("vat")?.to_string(),
                cost: r.try_get::<i64, _>("cost")?.to_string(),
                profit: r.try_get::<i64, _>("profit")?.to_string(),
                lines: vec![],
            });
        }
        invoices.last_mut().unwrap().lines.push((
            r.try_get("product_name")?,
            r.try_get("unit")?,
            r.try_get("quantity")?,
            r.try_get::<i64, _>("price")?.to_string(),
        ));
    }
    Ok(invoices)
}

#[cfg(test)]
mod tests;

// Sales reflect this month after discounts and before VAT. Receivables carry
// forward across months and include the VAT owed by credit customers.
#[tauri::command]
pub(crate) async fn sales_summary(
    state: State<'_, WorkspaceDb>,
) -> Result<(String, String), String> {
    summary(&state.pool()?).await.map_err(error)
}

async fn summary(pool: &SqlitePool) -> Result<(String, String), sqlx::Error> {
    sqlx::query_as(
        "SELECT CAST(coalesce(sum(revenue) FILTER (WHERE posted_on>=date('now','localtime','start of month')),0)
         - coalesce((SELECT sum(c.goods) FROM stock_changes c JOIN journal_headers h ON h.id=c.id
           WHERE c.sale_id IS NOT NULL AND c.business_id=(SELECT id FROM current_business)
           AND h.posted_on>=date('now','localtime','start of month')),0) AS TEXT),
                CAST(coalesce(sum(due) FILTER (WHERE payment='Credit'),0) AS TEXT)
         FROM sale_balances WHERE business_id=(SELECT id FROM current_business)"
    ).fetch_one(pool).await
}
