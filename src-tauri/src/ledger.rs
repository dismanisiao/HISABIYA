//! Commands for the current business. SQL stays behind the Tauri boundary.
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
        Option<i64>,
        bool,
        bool,
    )>,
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
        "SELECT j.id,j.posted_on,j.memo,
           CASE WHEN j.split_count>0 THEN printf('%d split lines',j.split_count) ELSE d.name END,
           CASE WHEN j.split_count>0 THEN '—' ELSE c.name END,CAST(j.paisa AS TEXT),e.id,
           j.reverses_entry_id,j.split_count>0,
           EXISTS(SELECT 1 FROM journal_entries r WHERE r.reverses_entry_id=j.id)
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

#[tauri::command]
pub(crate) async fn reverse_manual_journal(
    state: State<'_, crate::workspace::WorkspaceDb>,
    entry_id: i64,
    date: String,
) -> Result<(), String> {
    reverse_manual_entry(&state.pool()?, entry_id, date).await
}

async fn reverse_manual_entry(
    pool: &SqlitePool,
    entry_id: i64,
    date: String,
) -> Result<(), String> {
    if date.len() != 10 || date.as_bytes()[4] != b'-' || date.as_bytes()[7] != b'-' {
        return Err("Enter a valid reversal date.".into());
    }
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    let valid_date: bool = sqlx::query_scalar("SELECT date(?1)=?1")
        .bind(&date)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
    if !valid_date {
        return Err("Enter a valid reversal date.".into());
    }
    let original: Option<(String, i64, Option<i64>)> = sqlx::query_as(
        "SELECT memo,split_count,reverses_entry_id FROM journal_entries
         WHERE id=? AND business_id=(SELECT id FROM current_business)",
    )
    .bind(entry_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?;
    let Some((memo, split_count, reversal_of)) = original else {
        return Err("That journal entry could not be found.".into());
    };
    if split_count < 2 || reversal_of.is_some() {
        return Err("Only manual journal entries can be reversed here.".into());
    }
    let already_reversed: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM journal_entries WHERE reverses_entry_id=?)",
    )
    .bind(entry_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(error)?;
    if already_reversed {
        return Err("This journal entry has already been reversed.".into());
    }
    let lines: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT account_id,movement FROM journal_splits WHERE entry_id=? ORDER BY line_number",
    )
    .bind(entry_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(error)?;
    let total: i64 = lines
        .iter()
        .filter(|(_, movement)| *movement < 0)
        .map(|(_, movement)| -*movement)
        .sum();
    let debit_id = lines
        .iter()
        .find(|(_, movement)| *movement < 0)
        .map(|(account, _)| *account)
        .ok_or("Original journal is not balanced.")?;
    let credit_id = lines
        .iter()
        .find(|(_, movement)| *movement > 0)
        .map(|(account, _)| *account)
        .ok_or("Original journal is not balanced.")?;
    let reverse_memo = format!("Reversal of #{entry_id}: {memo}");
    let reversal_id: i64 = sqlx::query_scalar(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa,split_count,reverses_entry_id)
         VALUES ((SELECT id FROM current_business),?,?,?,?,?,?,?) RETURNING id",
    ).bind(date).bind(reverse_memo).bind(debit_id).bind(credit_id).bind(total).bind(lines.len() as i64).bind(entry_id)
      .fetch_one(&mut *tx).await.map_err(|e| if matches!(e, sqlx::Error::Database(_)) { "Could not create the reversal; check the date and original entry.".into() } else { error(e) })?;
    for (index, (account, movement)) in lines.into_iter().enumerate() {
        sqlx::query("INSERT INTO journal_splits(entry_id,business_id,line_number,account_id,movement) VALUES (?,(SELECT id FROM current_business),?,?,?)")
            .bind(reversal_id).bind(index as i64 + 1).bind(account).bind(-movement)
            .execute(&mut *tx).await.map_err(error)?;
    }
    tx.commit().await.map_err(error)
}

#[derive(serde::Deserialize)]
pub(crate) struct SplitLine {
    account: i64,
    debit: String,
    credit: String,
}

#[tauri::command]
pub(crate) async fn post_split_entry(
    state: State<'_, crate::workspace::WorkspaceDb>,
    date: String,
    memo: String,
    lines: Vec<SplitLine>,
) -> Result<(), String> {
    post_splits(&state.pool()?, date, memo, lines).await
}

async fn post_splits(
    pool: &SqlitePool,
    date: String,
    memo: String,
    lines: Vec<SplitLine>,
) -> Result<(), String> {
    if !(2..=100).contains(&lines.len()) || !(1..=200).contains(&memo.trim().chars().count()) {
        return Err("A journal transaction needs a description and 2–100 lines.".into());
    }
    let mut debit_total = 0i128;
    let mut credit_total = 0i128;
    let mut accounts = std::collections::HashSet::new();
    let mut normalized = Vec::with_capacity(lines.len());
    let mut first_debit = None;
    let mut first_credit = None;
    for line in lines {
        if !accounts.insert(line.account) {
            return Err("Each account can appear only once in a journal transaction.".into());
        }
        let debit =
            nonnegative_paisa(line.debit.trim()).ok_or("Enter valid debit amounts in NPR.")?;
        let credit =
            nonnegative_paisa(line.credit.trim()).ok_or("Enter valid credit amounts in NPR.")?;
        if (debit == 0) == (credit == 0) {
            return Err("Each line must have an amount on exactly one side.".into());
        }
        if debit > 0 {
            first_debit.get_or_insert(line.account);
        }
        if credit > 0 {
            first_credit.get_or_insert(line.account);
        }
        debit_total += i128::from(debit);
        credit_total += i128::from(credit);
        normalized.push((line.account, debit - credit));
    }
    if debit_total == 0 || debit_total != credit_total || debit_total > 99_999_999_999_999 {
        return Err(
            "Total debits must equal total credits, and the transaction must be nonzero.".into(),
        );
    }
    let first_debit = first_debit.ok_or("Add at least one debit line.")?;
    let first_credit = first_credit.ok_or("Add at least one credit line.")?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(error)?;
    let entry: i64 = sqlx::query_scalar(
        "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa,split_count)
         VALUES ((SELECT id FROM current_business),?,?,?,?,?,?) RETURNING id",
    )
    .bind(date).bind(memo.trim()).bind(first_debit).bind(first_credit)
    .bind(debit_total as i64).bind(normalized.len() as i64)
    .fetch_one(&mut *tx).await
    .map_err(|e| if matches!(e, sqlx::Error::Database(_)) { "Check the date, accounts and description.".into() } else { error(e) })?;
    for (index, (account, movement)) in normalized.into_iter().enumerate() {
        sqlx::query("INSERT INTO journal_splits(entry_id,business_id,line_number,account_id,movement) VALUES (?,(SELECT id FROM current_business),?,?,?)")
            .bind(entry).bind(index as i64 + 1).bind(account).bind(movement)
            .execute(&mut *tx).await.map_err(error)?;
    }
    tx.commit().await.map_err(error)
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
fn reversing_manual_journal_adds_opposite_lines_once() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("reverse-ledger-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        let (cash, payable): (i64, i64) = sqlx::query_as(
            "SELECT max(id) FILTER(WHERE code='1000'),max(id) FILTER(WHERE code='2000') FROM accounts"
        ).fetch_one(&pool).await.unwrap();
        post_splits(
            &pool,
            "2026-03-01".into(),
            "Test original".into(),
            vec![
                SplitLine {
                    account: cash,
                    debit: "125.05".into(),
                    credit: "0".into(),
                },
                SplitLine {
                    account: payable,
                    debit: "0".into(),
                    credit: "125.05".into(),
                },
            ],
        )
        .await
        .unwrap();
        let original: i64 =
            sqlx::query_scalar("SELECT id FROM journal_entries WHERE memo='Test original'")
                .fetch_one(&pool)
                .await
                .unwrap();
        reverse_manual_entry(&pool, original, "2026-03-02".into())
            .await
            .unwrap();
        assert!(
            reverse_manual_entry(&pool, original, "2026-03-03".into())
                .await
                .is_err()
        );
        let balances: (i64, i64) = sqlx::query_as(
            "SELECT (SELECT sum(movement) FROM journal_lines WHERE account_id=?1), (SELECT sum(movement) FROM journal_lines WHERE account_id=?2)"
        ).bind(cash).bind(payable).fetch_one(&pool).await.unwrap();
        assert_eq!(balances, (0, 0));
        let linked: i64 =
            sqlx::query_scalar("SELECT count(*) FROM journal_entries WHERE reverses_entry_id=?1")
                .bind(original)
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(linked, 1);
        let entries = snapshot(&pool).await.unwrap().entries;
        assert_eq!(entries.len(), 2);
        assert!(entries.iter().any(|entry| entry.0 == original && entry.9));
        assert!(entries.iter().any(|entry| entry.7 == Some(original)));
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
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

#[test]
fn multi_split_journal_posts_balanced_lines_as_one_transaction() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("split-ledger-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        add_account(&pool, "5300".into(), "Supplies".into(), "expense".into())
            .await
            .unwrap();
        let (cash, payable, supplies): (i64, i64, i64) = sqlx::query_as(
            "SELECT max(id) FILTER(WHERE code='1000'),max(id) FILTER(WHERE code='2000'),max(id) FILTER(WHERE code='5300') FROM accounts"
        ).fetch_one(&pool).await.unwrap();
        let unbalanced = vec![
            SplitLine {
                account: supplies,
                debit: "125.05".into(),
                credit: "0".into(),
            },
            SplitLine {
                account: cash,
                debit: "0".into(),
                credit: "100.00".into(),
            },
        ];
        assert!(
            post_splits(
                &pool,
                "2026-03-01".into(),
                "Not balanced".into(),
                unbalanced
            )
            .await
            .is_err()
        );
        let rejected: i64 =
            sqlx::query_scalar("SELECT count(*) FROM journal_entries WHERE memo='Not balanced'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(rejected, 0);
        post_splits(
            &pool,
            "2026-03-01".into(),
            "Supplies and payable".into(),
            vec![
                SplitLine {
                    account: supplies,
                    debit: "125.05".into(),
                    credit: "0".into(),
                },
                SplitLine {
                    account: cash,
                    debit: "0".into(),
                    credit: "100.00".into(),
                },
                SplitLine {
                    account: payable,
                    debit: "0".into(),
                    credit: "25.05".into(),
                },
            ],
        )
        .await
        .unwrap();
        let total: i64 = sqlx::query_scalar("SELECT sum(movement) FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE memo='Supplies and payable')")
            .fetch_one(&pool).await.unwrap();
        assert_eq!(total, 0);
        let line_count: i64 = sqlx::query_scalar("SELECT count(*) FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE memo='Supplies and payable')")
            .fetch_one(&pool).await.unwrap();
        assert_eq!(line_count, 3);
        let balances: (i64, i64, i64) = sqlx::query_as(
            "SELECT (SELECT sum(movement) FROM journal_lines WHERE account_id=?1),
                    (SELECT sum(movement) FROM journal_lines WHERE account_id=?2),
                    (SELECT sum(movement) FROM journal_lines WHERE account_id=?3)",
        )
        .bind(supplies)
        .bind(cash)
        .bind(payable)
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(balances, (12505, -10000, -2505));
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
}
