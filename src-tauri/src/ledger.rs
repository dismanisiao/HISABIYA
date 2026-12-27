//! Commands for the current business. SQL stays behind the Tauri boundary.
use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Serialize)]
pub(crate) struct Ledger {
    name: String,
    // Balances travel as strings to preserve integer precision in JavaScript.
    accounts: Vec<(i64, String, String, String, String)>,
    choices: Vec<(i64, String)>,
    entries: Vec<(
        i64,
        String,
        String,
        String,
        String,
        String,
        Option<i64>,
        String,
        Option<String>,
    )>,
}

#[tauri::command]
pub(crate) async fn ledger(state: State<'_, WorkspaceDb>) -> Result<Ledger, String> {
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
        WHERE a.business_id=(SELECT id FROM current_business) AND a.is_active=1 GROUP BY a.id ORDER BY a.code",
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
        "SELECT j.id,j.posted_on,j.memo,
          group_concat(label, char(10)) FILTER (WHERE movement>0),
          group_concat(label, char(10)) FILTER (WHERE movement<0),
          CAST(sum(movement) FILTER (WHERE movement>0) AS TEXT),e.id,j.voucher,j.reference
         FROM journal_headers j
         JOIN (SELECT l.entry_id,l.movement,a.name || ' · ' ||
                printf('%d.%02d',abs(l.movement)/100,abs(l.movement)%100) AS label
               FROM journal_lines l JOIN accounts a ON a.id=l.account_id) AS lines ON lines.entry_id=j.id
         LEFT JOIN expenses e ON e.entry_id=j.source_id
         WHERE j.business_id=(SELECT id FROM current_business)
         GROUP BY j.id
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
    state: State<'_, WorkspaceDb>,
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

#[derive(serde::Deserialize)]
pub(crate) struct Line {
    account: i64,
    side: Side,
    amount: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum Side {
    Debit,
    Credit,
}

#[tauri::command]
pub(crate) async fn post_entry(
    state: State<'_, WorkspaceDb>,
    date: String,
    memo: String,
    reference: Option<String>,
    lines: Vec<Line>,
) -> Result<(), String> {
    post(&state.pool()?, &date, &memo, reference.as_deref(), lines).await
}

async fn post(
    pool: &SqlitePool,
    date: &str,
    memo: &str,
    reference: Option<&str>,
    lines: Vec<Line>,
) -> Result<(), String> {
    let reference = reference.map(str::trim).filter(|value| !value.is_empty());
    if reference.is_some_and(|value| value.chars().count() > 60) {
        return Err("Use at most 60 characters for the reference.".into());
    }
    let memo = memo.trim();
    if memo.is_empty() || memo.chars().count() > 200 || lines.len() < 2 {
        return Err("Enter a description and at least two lines.".into());
    }
    let mut postings = std::collections::BTreeMap::new();
    let mut total = 0i128;
    for line in lines {
        let amount = paisa(line.amount.trim())
            .ok_or("Enter positive NPR amounts with up to two decimal places.")?;
        let movement = match line.side {
            Side::Debit => amount,
            Side::Credit => -amount,
        };
        if postings.insert(line.account, movement).is_some() {
            return Err("Combine amounts for the same account into one line.".into());
        }
        total += i128::from(movement);
    }
    if total != 0 {
        return Err("Total debits must equal total credits.".into());
    }
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    write_journal(&mut tx, date, memo, reference, postings).await?;
    tx.commit().await.map_err(error)
}

pub(crate) async fn write_journal(
    db: &mut sqlx::SqliteConnection,
    date: &str,
    memo: &str,
    reference: Option<&str>,
    postings: std::collections::BTreeMap<i64, i64>,
) -> Result<i64, String> {
    let (business, id): (i64, i64) = sqlx::query_as(
        "SELECT id,(SELECT coalesce(max(id),0)+1 FROM journal_headers) FROM current_business",
    )
    .fetch_one(&mut *db)
    .await
    .map_err(error)?;
    for (account, movement) in postings {
        sqlx::query("INSERT INTO journal_postings(business_id,entry_id,account_id,movement) VALUES(?,?,?,?)")
            .bind(business).bind(id).bind(account).bind(movement)
            .execute(&mut *db).await.map_err(|_| "Check that each account belongs to this business.")?;
    }
    sqlx::query(
        "INSERT INTO journal_headers(id,business_id,posted_on,memo,reference) VALUES(?,?,?,?,?)",
    )
    .bind(id)
    .bind(business)
    .bind(date)
    .bind(memo)
    .bind(reference)
    .execute(&mut *db)
    .await
    .map_err(|_| "Check the posting date and journal lines.")?;
    Ok(id)
}

#[cfg(test)]
fn line(account: i64, side: Side, amount: &str) -> Line {
    Line {
        account,
        side,
        amount: amount.into(),
    }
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
        use Side::*;
        let bank = before.accounts[1].0;
        let save = |lines| post(&pool, "2026-01-01", "Paper", Some("  R-42  "), lines);
        for lines in [
            vec![line(supplies, Debit, "1"), line(supplies, Credit, "1")],
            vec![line(supplies, Debit, "1"), line(99999, Credit, "1")],
            vec![line(supplies, Debit, "1"), line(bank, Credit, "0.99")],
            vec![line(supplies, Debit, "0"), line(bank, Credit, "0")],
        ] {
            assert!(save(lines).await.is_err());
        }
        let split = || {
            vec![
                line(supplies, Debit, "100.05"),
                line(cash, Credit, "60"),
                line(bank, Credit, "40.05"),
            ]
        };
        assert!(
            post(&pool, "2026-02-30", "Invalid", None, split())
                .await
                .is_err()
        );
        save(split()).await.unwrap();
        pool.close().await;

        // A restart should preserve exactly one entry and matching Dr/Cr balances.
        let pool = crate::database::open(&path).await.unwrap();
        let after = snapshot(&pool).await.unwrap();
        assert_eq!(after.entries.len(), 1);
        assert_eq!(after.accounts[0].4, "-6000");
        assert_eq!(after.accounts[1].4, "-4005");
        assert_eq!(after.entries[0].5, "10005");
        assert!(after.entries[0].4.contains("Bank · 40.05"));
        let profit: i64 = sqlx::query_scalar("SELECT profit_loss FROM reporting_daily")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(profit, -10005);
        for sql in [
            "UPDATE journal_postings SET movement=1",
            "DELETE FROM journal_headers",
            "INSERT INTO journal_postings VALUES(1,1,3,10)",
        ] {
            assert!(sqlx::query(sql).execute(&pool).await.is_err());
        }
        assert_eq!(after.accounts[10].4, "10005");

        // The first source id overlaps the manual header id. Only the source
        // journal should receive the expense reference.
        sqlx::query(
            "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
            SELECT id,'2026-01-02','Expense',?,?,100 FROM current_business",
        )
        .bind(supplies)
        .bind(cash)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query("INSERT INTO expenses(entry_id) VALUES(1)")
            .execute(&pool)
            .await
            .unwrap();
        let mixed = snapshot(&pool).await.unwrap();
        assert_eq!(mixed.entries.len(), 2);
        assert_eq!(mixed.entries[1].7, "JV-000001");
        assert_eq!(mixed.entries[1].8.as_deref(), Some("R-42"));
        assert_eq!(mixed.entries[0].7, "JV-000002");
        assert_eq!(mixed.entries[0].8, None);
        assert_eq!(mixed.entries[0].6, Some(1));
        assert_eq!(mixed.entries[1].6, None);
        assert_eq!(mixed.accounts[10].4, "10105");
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
