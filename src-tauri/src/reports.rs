//! All four accounting views use the same ledger snapshot and integer paisa.
pub(crate) mod nfrs;
use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;

#[derive(serde::Serialize)]
pub(crate) struct TrialBalance {
    rows: Vec<AccountRow>,
    debits: String,
    credits: String,
    groups: std::collections::BTreeMap<String, Group>,
    profit: String,
    unclosed_earnings: String,
    equity: String,
    liabilities_and_equity: String,
}

#[derive(Default, serde::Serialize)]
struct Group<T = String> {
    closing: T,
    activity: T,
    debit: T,
    credit: T,
}

#[derive(serde::Serialize)]
struct AccountRow {
    code: String,
    name: String,
    kind: String,
    activity: String,
    normal_balance: String,
    opening: String,
    debit: String,
    credit: String,
    closing: String,
    history: Vec<(i64, String, String, String)>,
}

#[tauri::command]
pub(crate) async fn trial_balance(
    state: tauri::State<'_, WorkspaceDb>,
    start: String,
    end: String,
) -> Result<TrialBalance, String> {
    calculate(&state.pool()?, &start, &end).await.map_err(|e| {
        log::error!("Trial balance: {e}");
        "Could not load account balances. Check the date range.".into()
    })
}

async fn calculate(pool: &SqlitePool, start: &str, end: &str) -> Result<TrialBalance, sqlx::Error> {
    let mut tx = pool.begin().await?;
    // A blank start includes all prior activity. The end date is mandatory.
    let valid: bool = sqlx::query_scalar(
        "SELECT length(?2)=10 AND date(?2,'+0 days') IS ?2
         AND (?1='' OR (length(?1)=10 AND date(?1,'+0 days') IS ?1 AND ?1<=?2))",
    )
    .bind(start)
    .bind(end)
    .fetch_one(&mut *tx)
    .await?;
    if !valid {
        return Err(sqlx::Error::Protocol("Invalid period".into()));
    }

    // Keep zero-balance accounts. Fetch only the selected business's movements.
    let accounts: Vec<(i64,String,String,String)> = sqlx::query_as(
        "SELECT id,code,name,kind FROM accounts WHERE business_id=(SELECT id FROM current_business) ORDER BY code"
    ).fetch_all(&mut *tx).await?;
    // Fetch through the end date without a lower bound. Earlier unpaid bills
    // still contribute to closing liabilities even in a single-month report.
    let movements: Vec<(i64, i64, String, String, i64)> = sqlx::query_as(
        "SELECT l.account_id,j.id,j.posted_on,j.memo,l.movement FROM journal_lines l
         JOIN journal_headers j ON j.id=l.entry_id
         WHERE j.business_id=(SELECT id FROM current_business) AND j.posted_on<=?
         ORDER BY j.posted_on,j.id",
    )
    .bind(end)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    // Group once, then sum integer paisa using wider totals than individual postings.
    let mut grouped = std::collections::HashMap::new();
    for (account, id, date, memo, value) in movements {
        grouped
            .entry(account)
            .or_insert_with(Vec::new)
            .push((id, date, memo, i128::from(value)));
    }
    let (mut debits, mut credits) = (0i128, 0i128);
    let mut rows = Vec::new();
    // Credit-normal accounts are positive in statements, while the trial balance
    // keeps the original debit-positive convention even for contra accounts.
    let mut groups = std::collections::BTreeMap::new();
    for kind in ["asset", "liability", "equity", "income", "expense"] {
        groups.insert(kind.to_owned(), Group::<i128>::default());
    }
    for (id, code, name, kind) in accounts {
        let (mut opening, mut debit, mut credit) = (0, 0, 0);
        let mut history = Vec::new();
        for (entry, date, memo, value) in grouped.remove(&id).unwrap_or_default() {
            if date.as_str() < start {
                opening += value;
            } else {
                debit += value.max(0);
                credit += (-value).max(0);
                history.push((entry, date, memo, value.to_string()));
            }
        }
        // Trial balance columns use net closing balances, not gross turnover.
        let closing = opening + debit - credit;
        debits += closing.max(0);
        credits += (-closing).max(0);
        let direction = if matches!(kind.as_str(), "asset" | "expense") {
            1
        } else {
            -1
        };
        // Financial position uses the cumulative balance. Period income uses
        // activity alone so prior earnings do not enter this period again.
        let normal = closing * direction;
        let activity = (debit - credit) * direction;
        let group = groups
            .get_mut(&kind)
            .ok_or_else(|| sqlx::Error::Protocol("Unknown account type".into()))?;
        group.closing += normal;
        group.activity += activity;
        group.debit += closing.max(0);
        group.credit += (-closing).max(0);
        rows.push(AccountRow {
            kind,
            normal_balance: normal.to_string(),
            activity: activity.to_string(),
            code,
            name,
            opening: opening.to_string(),
            debit: debit.to_string(),
            credit: credit.to_string(),
            closing: closing.to_string(),
            history,
        });
    }
    // A period result excludes earlier activity. The balance sheet includes
    // all income and expenses still open at the cutoff, including prior periods.
    let profit = groups["income"].activity - groups["expense"].activity;
    let earnings = groups["income"].closing - groups["expense"].closing;
    let equity = groups["equity"].closing + earnings;
    let right = groups["liability"].closing + equity;
    Ok(TrialBalance {
        profit: profit.to_string(),
        unclosed_earnings: earnings.to_string(),
        equity: equity.to_string(),
        liabilities_and_equity: right.to_string(),
        groups: groups
            .into_iter()
            .map(
                |(
                    kind,
                    Group {
                        closing,
                        activity,
                        debit,
                        credit,
                    },
                )| {
                    (
                        kind,
                        Group {
                            closing: closing.to_string(),
                            activity: activity.to_string(),
                            debit: debit.to_string(),
                            credit: credit.to_string(),
                        },
                    )
                },
            )
            .collect(),
        rows,
        debits: debits.to_string(),
        credits: credits.to_string(),
    })
}

#[test]
fn period_boundaries_and_net_balances() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("trial-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        // Include both endpoints and exclude tomorrow. Cash has activity on both sides.
        for (date, d, c, n) in [
            ("2026-01-01", "1000", "3000", 10000),
            ("2026-02-01", "1000", "4000", 1500),
            ("2026-02-28", "5100", "1000", 500),
            ("2026-03-01", "1000", "4000", 900),
        ] {
            sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                SELECT d.business_id,?,'Test',d.id,c.id,? FROM accounts d, accounts c WHERE d.code=? AND c.code=?")
                .bind(date).bind(n).bind(d).bind(c).execute(&pool).await.unwrap();
        }
        let report = calculate(&pool, "2026-02-01", "2026-02-28").await.unwrap();
        let cash = &report.rows[0];
        assert_eq!(
            [&cash.opening, &cash.debit, &cash.credit, &cash.closing].map(String::as_str),
            ["10000", "1500", "500", "11000"]
        );
        assert_eq!(cash.history.len(), 2);
        assert_eq!(report.profit, "1000");
        assert_eq!(
            report.groups["asset"].closing,
            report.liabilities_and_equity
        );
        // A one-day loss does not erase previously earned income.
        let loss = calculate(&pool, "2026-02-28", "2026-02-28").await.unwrap();
        assert_eq!(loss.profit, "-500");
        assert_eq!(loss.unclosed_earnings, "1000");
        assert_eq!(loss.equity, "11000");
        assert_eq!(loss.groups["income"].activity, "0");
        assert_eq!(loss.groups["expense"].debit, "500");
        assert_eq!(report.debits, "11500");
        assert_eq!(report.debits, report.credits);
        assert_eq!(
            calculate(&pool, "", "2025-12-31").await.unwrap().debits,
            "0"
        );
        assert!(calculate(&pool, "2026-03-01", "2026-02-28").await.is_err());
        // Split a single payment across two expenses and two funding accounts.
        let mut tx = pool.begin().await.unwrap();
        sqlx::query("INSERT INTO journal_postings(business_id,entry_id,account_id,movement)
            SELECT business_id,5,id,CASE code WHEN '5100' THEN 1001 WHEN '5200' THEN 499
            WHEN '1000' THEN -1000 ELSE -500 END FROM accounts WHERE code IN ('5100','5200','1000','1010')")
            .execute(&mut *tx).await.unwrap();
        sqlx::query(
            "INSERT INTO journal_headers(id,business_id,posted_on,memo)
            SELECT 5,id,'2026-03-02','Split payment' FROM current_business",
        )
        .execute(&mut *tx)
        .await
        .unwrap();
        tx.commit().await.unwrap();
        let split = calculate(&pool, "2026-03-02", "2026-03-02").await.unwrap();
        assert_eq!(split.profit, "-1500");
        assert_eq!(split.debits, split.credits);
        assert_eq!(split.groups["asset"].closing, split.liabilities_and_equity);
        assert_eq!(
            split
                .rows
                .iter()
                .filter(|r| r.history.len() == 1 && r.history[0].0 == 5)
                .count(),
            4
        );
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
