//! Cash/bank settlements affect only receivables or payables, never profit or stock.
use crate::ledger::{error, paisa};
use crate::workspace::WorkspaceDb;
use sqlx::{Row, SqlitePool};
use tauri::State;

#[derive(serde::Deserialize)]
pub(crate) struct Payment {
    request_id: String,
    direction: String,
    contact: i64,
    date: String,
    method: String,
    reference: String,
    allocations: Vec<Allocation>,
}
#[derive(serde::Deserialize)]
struct Allocation {
    document: i64,
    amount: String,
}

#[derive(serde::Serialize)]
struct Document {
    direction: String,
    contact: i64,
    name: String,
    id: i64,
    reference: String,
    date: String,
    total: String,
    due: String,
}
#[derive(serde::Serialize)]
struct Posted {
    id: i64,
    direction: String,
    name: String,
    method: String,
    reference: String,
    date: String,
    amount: String,
    journal: i64,
    lines: Vec<(String, String)>,
}
#[derive(serde::Serialize)]
pub(crate) struct Register {
    documents: Vec<Document>,
    history: Vec<Posted>,
}

#[tauri::command]
pub(crate) async fn payment_register(state: State<'_, WorkspaceDb>) -> Result<Register, String> {
    register(&state.pool()?).await.map_err(error)
}

async fn register(pool: &SqlitePool) -> Result<Register, sqlx::Error> {
    // Share one snapshot across the open balances and payment history.
    let mut tx = pool.begin().await?;
    let open = sqlx::query(
        "SELECT d.*,c.name FROM payment_documents d JOIN contacts c ON c.id=d.contact_id
         WHERE d.business_id=(SELECT id FROM current_business) AND d.due>0
         ORDER BY c.name COLLATE NOCASE,d.posted_on,d.document_id",
    )
    .fetch_all(&mut *tx)
    .await?;
    let mut documents = Vec::new();
    for r in open {
        documents.push(Document {
            direction: r.try_get("direction")?,
            contact: r.try_get("contact_id")?,
            name: r.try_get("name")?,
            id: r.try_get("document_id")?,
            reference: r.try_get("reference")?,
            date: r.try_get("posted_on")?,
            total: r.try_get::<i64, _>("total")?.to_string(),
            due: r.try_get::<i64, _>("due")?.to_string(),
        });
    }
    let rows=sqlx::query(
        "SELECT p.*,c.name,j.posted_on,j.paisa,a.paisa AS allocated,
          CASE WHEN a.sale_id IS NOT NULL THEN printf('INV-%06d',a.sale_id) ELSE b.reference END AS document
         FROM payments p JOIN contacts c ON c.id=p.contact_id JOIN journal_entries j ON j.id=p.entry_id
         JOIN payment_allocations a ON a.payment_id=p.id LEFT JOIN purchases b ON b.id=a.purchase_id
         WHERE p.business_id=(SELECT id FROM current_business)
         ORDER BY j.posted_on DESC,p.id DESC,document"
    ).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    let mut history = Vec::<Posted>::new();
    for r in rows {
        let id = r.try_get("id")?;
        if history.last().is_none_or(|p| p.id != id) {
            history.push(Posted {
                id,
                direction: r.try_get("direction")?,
                name: r.try_get("name")?,
                method: r.try_get("method")?,
                reference: r.try_get("reference")?,
                date: r.try_get("posted_on")?,
                journal: r.try_get("entry_id")?,
                amount: r.try_get::<i64, _>("paisa")?.to_string(),
                lines: vec![],
            });
        }
        history.last_mut().unwrap().lines.push((
            r.try_get("document")?,
            r.try_get::<i64, _>("allocated")?.to_string(),
        ));
    }
    Ok(Register { documents, history })
}

#[tauri::command]
pub(crate) async fn post_payment(
    state: State<'_, WorkspaceDb>,
    payment: Payment,
) -> Result<i64, String> {
    post(&state.pool()?, payment).await
}

pub(crate) async fn post(pool: &SqlitePool, p: Payment) -> Result<i64, String> {
    let cash = match p.method.as_str() {
        "Cash" => "1000",
        "Bank" => "1010",
        _ => return Err("Choose cash or bank.".into()),
    };
    let (debit, credit, label) = match p.direction.as_str() {
        "receipt" => (cash, "1100", "Customer receipt"),
        "payment" => ("2000", cash, "Supplier payment"),
        _ => return Err("Choose a receipt or supplier payment.".into()),
    };
    if p.request_id.len() != 36 || p.reference.chars().count() > 100 || p.allocations.is_empty() {
        return Err("Check the payment reference and select at least one document.".into());
    }

    // Lock before reading amounts so another window cannot spend the same balance.
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    if let Some(id)=sqlx::query_scalar("SELECT id FROM payments WHERE business_id=(SELECT id FROM current_business) AND request_id=?")
        .bind(&p.request_id).fetch_optional(&mut *tx).await.map_err(error)?{return Ok(id);}
    let name: String = sqlx::query_scalar(
        "SELECT name FROM contacts WHERE business_id=(SELECT id FROM current_business) AND id=?1
         AND length(?2)=10 AND date(?2,'+0 days') IS ?2 AND ?2<=date('now','localtime')",
    )
    .bind(p.contact)
    .bind(&p.date)
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?
    .ok_or("Choose a valid contact and a date through today.")?;
    let mut lines = std::collections::BTreeMap::new();
    let mut total = 0i64;
    for line in p.allocations {
        let amount =
            paisa(&line.amount).ok_or("Enter positive amounts with at most two decimals.")?;
        if lines.insert(line.document, amount).is_some() {
            return Err("Select each document only once.".into());
        }
        let (due,posted):(i64,String)=sqlx::query_as(
            "SELECT due,posted_on FROM payment_documents WHERE business_id=(SELECT id FROM current_business)
             AND direction=? AND contact_id=? AND document_id=?"
        ).bind(&p.direction).bind(p.contact).bind(line.document).fetch_optional(&mut *tx).await.map_err(error)?
         .ok_or("A document does not belong to this contact or payment type.")?;
        if posted > p.date {
            return Err("The payment date cannot precede a selected document.".into());
        }
        if amount > due {
            return Err(
                "An allocation exceeds the outstanding amount. Refresh and check the balance."
                    .into(),
            );
        }
        total = total
            .checked_add(amount)
            .filter(|n| *n <= 99_999_999_999_999)
            .ok_or("Payment exceeds the supported amount.")?;
    }

    // The journal total is exactly the sum of the reviewed allocations.
    let memo = format!("{label} · {name} · {}", p.reference.trim())
        .trim_end_matches(" · ")
        .chars()
        .take(200)
        .collect::<String>();
    let entry: i64 = sqlx::query_scalar(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
         SELECT b.id,?,?,d.id,c.id,? FROM current_business b
         JOIN accounts d ON d.business_id=b.id AND d.code=?
         JOIN accounts c ON c.business_id=b.id AND c.code=?
         WHERE d.kind=CASE WHEN d.code='2000' THEN 'liability' ELSE 'asset' END AND c.kind='asset'
         RETURNING id",
    )
    .bind(&p.date)
    .bind(memo)
    .bind(total)
    .bind(debit)
    .bind(credit)
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?
    .ok_or("Check the cash, bank and control accounts.")?;
    let id=sqlx::query(
        "INSERT INTO payments(business_id,contact_id,direction,method,reference,request_id,entry_id)
         VALUES ((SELECT id FROM current_business),?,?,?,?,?,?)"
    ).bind(p.contact).bind(&p.direction).bind(p.method).bind(p.reference.trim()).bind(p.request_id).bind(entry)
     .execute(&mut *tx).await.map_err(error)?.last_insert_rowid();
    for (document, amount) in lines {
        let (sale, purchase) = if p.direction == "receipt" {
            (Some(document), None)
        } else {
            (None, Some(document))
        };
        sqlx::query(
            "INSERT INTO payment_allocations(business_id,payment_id,sale_id,purchase_id,paisa)
                     VALUES ((SELECT id FROM current_business),?,?,?,?)",
        )
        .bind(id)
        .bind(sale)
        .bind(purchase)
        .bind(amount)
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    }
    sqlx::query("INSERT INTO audit_events(event,entry_id) VALUES (?,?)")
        .bind(if p.direction == "receipt" {
            "receipt.posted"
        } else {
            "payment.posted"
        })
        .bind(entry)
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(id)
}

#[cfg(test)]
mod tests;
