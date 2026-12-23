//! Commands for the current business. SQL stays behind the Tauri boundary.
use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Serialize)]
pub(crate) struct Ledger {
    name: String,
    // Balances travel as strings to preserve integer precision in JavaScript.
    accounts: Vec<(i64, String, String, String, String)>,
    choices: Vec<(i64, String)>,
    entries: Vec<(i64, String, String, String, String, String, Option<i64>)>,
}

#[tauri::command]
pub(crate) async fn ledger(
    state: State<'_, crate::workspace::WorkspaceDb>,
) -> Result<Ledger, String> {
    snapshot(&state.pool()?).await
}

async fn snapshot(pool: &SqlitePool) -> Result<Ledger, String> {
    // Read history and totals from one consistent snapshot.
    let mut tx = pool.begin().await.map_err(error)?;
    let name = sqlx::query_scalar("SELECT name FROM current_business")
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
    let accounts = sqlx::query_as(
        "SELECT a.id,a.code,a.name,a.kind,CAST(coalesce(sum(l.movement),0) AS TEXT)
        FROM accounts a LEFT JOIN journal_lines l ON l.account_id=a.id
        WHERE a.business_id=(SELECT id FROM current_business) GROUP BY a.id ORDER BY a.code",
    )
    .fetch_all(&mut *tx)
    .await
    .map_err(error)?;
    // Share the same eligibility rules with the expense command.
    let choices = sqlx::query_as("SELECT id,role FROM expense_choices")
        .fetch_all(&mut *tx)
        .await
        .map_err(error)?;
    let entries = sqlx::query_as(
        "SELECT j.id,j.posted_on,j.memo,d.name,c.name,CAST(j.paisa AS TEXT),e.id
         FROM journal_entries j JOIN accounts d ON d.id=j.debit_id
         JOIN accounts c ON c.id=j.credit_id LEFT JOIN expenses e ON e.entry_id=j.id
         WHERE j.business_id=(SELECT id FROM current_business)
         ORDER BY j.posted_on DESC,j.id DESC",
    )
    .fetch_all(&mut *tx)
    .await
    .map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(Ledger {
        name,
        accounts,
        choices,
        entries,
    })
}

pub(crate) fn error(e: sqlx::Error) -> String {
    log::error!("Ledger database error: {e}");
    "Could not access the local ledger.".into()
}

#[tauri::command]
pub(crate) async fn create_account(
    state: State<'_, crate::workspace::WorkspaceDb>,
    code: String,
    name: String,
    kind: String,
) -> Result<(), String> {
    add_account(&state.pool()?, code, name, kind).await
}

async fn add_account(
    pool: &SqlitePool,
    code: String,
    name: String,
    kind: String,
) -> Result<(), String> {
    // Validate before writing, even when the request bypasses the React form.
    if code.trim().is_empty()
        || name.trim().is_empty()
        || !matches!(
            kind.as_str(),
            "asset" | "liability" | "equity" | "income" | "expense"
        )
    {
        return Err("Enter a code, account name and type.".into());
    }
    sqlx::query("INSERT INTO accounts(business_id,code,name,kind) VALUES ((SELECT id FROM current_business),?,?,?)")
        .bind(code.trim()).bind(name.trim()).bind(kind).execute(pool).await
        .map_err(|e| if e.as_database_error().is_some_and(|d|d.is_unique_violation()){"That account code already exists.".into()}else{error(e)})?;
    Ok(())
}

// Parse decimal rupees directly, without floating-point rounding.
pub(crate) fn paisa(amount: &str) -> Option<i64> {
    nonnegative_paisa(amount).filter(|n| *n > 0)
}

// Credit limits can explicitly be zero, unlike a posted payment.
pub(crate) fn nonnegative_paisa(amount: &str) -> Option<i64> {
    let (whole, fraction) = amount.split_once('.').unwrap_or((amount, ""));
    if whole.is_empty()
        || fraction.len() > 2
        || !whole
            .bytes()
            .chain(fraction.bytes())
            .all(|b| b.is_ascii_digit())
    {
        return None;
    }
    format!("{whole}{fraction:0<2}")
        .parse::<i64>()
        .ok()
        .filter(|n| (0..=99_999_999_999_999).contains(n))
}

#[tauri::command]
pub(crate) async fn post_entry(
    state: State<'_, crate::workspace::WorkspaceDb>,
    date: String,
    memo: String,
    debit: i64,
    credit: i64,
    amount: String,
) -> Result<(), String> {
    post(&state.pool()?, date, memo, debit, credit, amount).await
}

async fn post(
    pool: &SqlitePool,
    date: String,
    memo: String,
    debit: i64,
    credit: i64,
    amount: String,
) -> Result<(), String> {
    let value =
        paisa(amount.trim()).ok_or("Enter a positive NPR amount with up to two decimal places.")?;
    if debit == credit || memo.trim().is_empty() {
        return Err("Choose two different accounts and enter a description.".into());
    }
    // A single SQLite insert posts both sides or neither.
    sqlx::query(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
        VALUES ((SELECT id FROM current_business),?,?,?,?,?)",
    )
    .bind(date)
    .bind(memo.trim())
    .bind(debit)
    .bind(credit)
    .bind(value)
    .execute(pool)
    .await
    .map_err(|e| {
        if matches!(e, sqlx::Error::Database(_)) {
            "Check the posting date, accounts and description.".into()
        } else {
            error(e)
        }
    })?;
    Ok(())
}

#[test]
fn exact_paisa() {
    assert_eq!(paisa("12.3"), Some(1230));
    assert_eq!(paisa("0.01"), Some(1));
    for amount in ["0", "-1", "1.005", "1e5", "99999999999999999"] {
        assert_eq!(paisa(amount), None);
    }
}

#[test]
fn posting_round_trip() {
    tauri::async_runtime::block_on(async {
        // Simulate both screens using their actual backend services.
        let path = std::env::temp_dir().join(format!("ledger-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        add_account(&pool, "5300".into(), "Supplies".into(), "expense".into())
            .await
            .unwrap();
        let before = snapshot(&pool).await.unwrap();
        assert_eq!(before.accounts.len(), 11);
        let cash = before.accounts[0].0;
        let supplies = before.accounts[10].0;
        for credit in [supplies, -1] {
            assert!(
                post(
                    &pool,
                    "2026-01-01".into(),
                    "Invalid".into(),
                    supplies,
                    credit,
                    "1".into()
                )
                .await
                .is_err()
            );
        }
        post(
            &pool,
            "2026-01-01".into(),
            "Paper".into(),
            supplies,
            cash,
            "100.05".into(),
        )
        .await
        .unwrap();
        pool.close().await;

        // A restart should preserve exactly one entry and matching Dr/Cr balances.
        let pool = crate::database::open(&path).await.unwrap();
        let after = snapshot(&pool).await.unwrap();
        assert_eq!(after.entries.len(), 1);
        assert_eq!(after.accounts[0].4, "-10005");
        assert_eq!(after.accounts[10].4, "10005");
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
