//! Immediately paid operating expenses. Inventory purchases use a different service.
use crate::ledger::{error, paisa};
use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;

#[derive(serde::Deserialize)]
pub(crate) struct Expense {
    date: String,
    amount: String,
    memo: String,
    category: i64,
    payment: i64,
}

#[tauri::command]
pub(crate) async fn record_expense(
    state: tauri::State<'_, WorkspaceDb>,
    expense: Expense,
) -> Result<i64, String> {
    post(&state.pool()?, expense).await
}

async fn post(pool: &SqlitePool, expense: Expense) -> Result<i64, String> {
    let amount = paisa(expense.amount.trim())
        .ok_or("Enter a positive amount with up to two decimal places.")?;
    let memo = expense.memo.trim();
    if !(1..=200).contains(&memo.chars().count()) {
        return Err("Enter a description of up to 200 characters.".into());
    }

    // Validate eligibility at write time. The service sets debit and credit direction.
    let mut tx = pool.begin().await.map_err(error)?;
    let posting = sqlx::query(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
         SELECT b.id,?1,?2,d.id,c.id,?3
         FROM current_business b CROSS JOIN expense_choices d CROSS JOIN expense_choices c
         WHERE d.id=?4 AND d.role='category' AND c.id=?5 AND c.role='payment'
         AND length(?1)=10 AND date(?1,'+0 days') IS ?1",
    )
    .bind(expense.date)
    .bind(memo)
    .bind(amount)
    .bind(expense.category)
    .bind(expense.payment)
    .execute(&mut *tx)
    .await
    .map_err(error)?;
    if posting.rows_affected() != 1 {
        return Err("Check the date, expense category and payment account.".into());
    }

    // The document and its audit trigger must succeed before the journal is committed.
    let document = sqlx::query("INSERT INTO expenses(entry_id) VALUES (?)")
        .bind(posting.last_insert_rowid())
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(document.last_insert_rowid())
}

#[test]
fn validates_roles_and_rolls_back_failed_audit() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("expense-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        let (rent, cash, bank, inventory): (i64, i64, i64, i64) = sqlx::query_as(
            "SELECT max(id) FILTER(WHERE code='5100'),max(id) FILTER(WHERE code='1000'),
             max(id) FILTER(WHERE code='1010'),max(id) FILTER(WHERE code='1200') FROM accounts",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        let input = |category, payment| Expense {
            category,
            payment,
            date: "2026-04-12".into(),
            memo: "Rent".into(),
            amount: "125.05".into(),
        };
        for payment in [cash, bank] {
            post(&pool, input(rent, payment)).await.unwrap();
        }
        assert!(post(&pool, input(cash, rent)).await.is_err());
        assert!(post(&pool, input(rent, inventory)).await.is_err());
        let entries:Vec<(i64,i64,i64)>=sqlx::query_as("SELECT debit_id,credit_id,paisa FROM journal_entries JOIN expenses ON expenses.entry_id=journal_entries.id JOIN audit_events USING(entry_id) ORDER BY expenses.id").fetch_all(&pool).await.unwrap();
        assert_eq!(entries, vec![(rent, cash, 12505), (rent, bank, 12505)]);

        // Force the final write to fail and verify that neither preceding write survived.
        sqlx::query("CREATE TRIGGER fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'test'); END").execute(&pool).await.unwrap();
        assert!(post(&pool, input(rent, cash)).await.is_err());
        let counts: (i64, i64) = sqlx::query_as(
            "SELECT (SELECT count(*) FROM journal_entries),(SELECT count(*) FROM expenses)",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(counts, (2, 2));
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
}
