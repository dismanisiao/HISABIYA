//! Draft statements for one trading business. All periods share one read transaction.
use super::{TrialBalance, snapshot};
use serde::Serialize;
use sqlx::{Row, SqlitePool};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Serialize)]
struct Line {
    statement: String,
    title: String,
    code: String,
    label: String,
    note: Option<String>,
    formula: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct Statements {
    business: String,
    business_key: String,
    accounts: Vec<AccountMapping>,
    lines: Vec<Line>,
    current: Period,
    prior: Option<Period>,
}

#[derive(Serialize)]
struct Period {
    values: BTreeMap<String, String>,
    equity: BTreeMap<String, Vec<String>>,
    sources: BTreeMap<String, Vec<(String, String)>>,
    warnings: BTreeSet<String>,
}

#[derive(Serialize)]
struct AccountMapping {
    code: String,
    name: String,
    mapped: Option<String>,
    choices: Vec<String>,
}

#[tauri::command]
pub(crate) async fn map_sme_account(
    state: tauri::State<'_, crate::workspace::WorkspaceDb>,
    business_key: String,
    code: String,
    line: String,
) -> Result<(), String> {
    assign(&state.pool()?, &business_key, &code, &line)
        .await
        .map_err(|e| {
            log::error!("SME mapping: {e}");
            "Could not save the mapping. Refresh the report and check the account type.".to_owned()
        })
}

async fn assign(
    pool: &SqlitePool,
    business_key: &str,
    code: &str,
    line: &str,
) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;
    let (id,kind): (i64,String) = sqlx::query_as(
        "SELECT a.id,a.kind FROM accounts a JOIN businesses b ON b.id=a.business_id
         WHERE b.id=(SELECT id FROM current_business) AND b.id || ':' || b.created_at=? AND a.code=?"
    ).bind(business_key).bind(code).fetch_one(&mut *tx).await?;
    if !accepts(&kind, line) {
        return Err(sqlx::Error::Protocol("Incompatible reporting line".into()));
    }
    let saved = sqlx::query(
        "INSERT INTO reporting_mappings(account_id,framework,statement,line_code)
         SELECT ?,framework,statement,line_code FROM report_lines
         WHERE framework='NFRS_SME_2017' AND line_code=? AND formula_code IS NULL
         AND statement IN ('financial_position','profit_or_loss')
         ON CONFLICT(account_id,framework) DO UPDATE SET
         statement=excluded.statement,line_code=excluded.line_code",
    )
    .bind(id)
    .bind(line)
    .execute(&mut *tx)
    .await?;
    if saved.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound);
    }
    tx.commit().await
}

#[tauri::command]
pub(crate) async fn sme_statements(
    state: tauri::State<'_, crate::workspace::WorkspaceDb>,
    start: String,
    end: String,
    prior_start: String,
    prior_end: String,
) -> Result<Statements, String> {
    load(&state.pool()?, &start, &end, &prior_start, &prior_end)
        .await
        .map_err(|e| {
            log::error!("SME statements: {e}");
            "Cannot prepare statements. Check dates, comparison period and template.".to_string()
        })
}

pub(crate) async fn load(
    pool: &SqlitePool,
    start: &str,
    end: &str,
    prior_start: &str,
    prior_end: &str,
) -> Result<Statements, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let (business,business_key): (String,String) = sqlx::query_as(
        "SELECT name,id || ':' || created_at FROM businesses WHERE id=(SELECT id FROM current_business)")
        .fetch_one(&mut *tx)
        .await?;
    let lines: Vec<Line> = sqlx::query(
        "SELECT l.statement,t.title,l.line_code code,l.label,l.note_refs note,f.formula
         FROM report_lines l JOIN report_templates t USING(framework,statement)
         LEFT JOIN reporting_formulas f ON f.code=l.formula_code
         WHERE l.framework='NFRS_SME_2017' ORDER BY t.position,l.position",
    )
    .try_map(|r: sqlx::sqlite::SqliteRow| {
        Ok(Line {
            statement: r.try_get("statement")?,
            title: r.try_get("title")?,
            code: r.try_get("code")?,
            label: r.try_get("label")?,
            note: r.try_get("note")?,
            formula: r.try_get("formula")?,
        })
    })
    .fetch_all(&mut *tx)
    .await?;
    // This renderer references fixed row codes from the 2017 template.
    // Fail explicitly if a partial template would omit totals or disclosures.
    for (prefix, count) in [
        ('P', 24),
        ('I', 13),
        ('C', 4),
        ('E', 9),
        ('F', 21),
        ('N', 28),
    ] {
        for n in 1..=count {
            let code = format!("{prefix}{n:02}");
            if !lines.iter().any(|line| line.code == code) {
                return Err(sqlx::Error::Protocol(format!("Missing SME row {code}")));
            }
        }
    }
    let mappings: Vec<(String, String)> = sqlx::query_as(
        "SELECT a.code,m.line_code FROM reporting_mappings m JOIN accounts a ON m.account_id=a.id
         JOIN report_lines l USING(framework,statement,line_code)
         WHERE a.business_id=(SELECT id FROM current_business) AND m.framework='NFRS_SME_2017'
         AND l.formula_code IS NULL",
    )
    .fetch_all(&mut *tx)
    .await?;
    let mappings: BTreeMap<_, _> = mappings.into_iter().collect();
    let trial = snapshot(&mut tx, start, end).await?;
    let accounts = trial
        .rows
        .iter()
        .map(|row| AccountMapping {
            code: row.code.clone(),
            name: row.name.clone(),
            mapped: mappings
                .get(&row.code)
                .filter(|line| accepts(&row.kind, line))
                .cloned(),
            choices: lines
                .iter()
                .filter(|l| l.formula.is_none() && accepts(&row.kind, &l.code))
                .map(|l| l.code.clone())
                .collect(),
        })
        .collect();
    let current = prepare(trial, &mappings, &lines)?;
    let prior = if prior_start.is_empty() && prior_end.is_empty() {
        None
    } else {
        if prior_start.is_empty() || prior_end.is_empty() || prior_end >= start {
            return Err(sqlx::Error::Protocol(
                "Overlapping or incomplete comparison".into(),
            ));
        }
        Some(prepare(
            snapshot(&mut tx, prior_start, prior_end).await?,
            &mappings,
            &lines,
        )?)
    };
    tx.commit().await?;
    Ok(Statements {
        business,
        business_key,
        accounts,
        lines,
        current,
        prior,
    })
}

fn accepts(kind: &str, line: &str) -> bool {
    match kind {
        "asset" => matches!(line, "P01" | "P02" | "P03" | "P05" | "P06" | "P07" | "P08"),
        "liability" => matches!(line, "P15" | "P16" | "P18" | "P19" | "P20" | "P21"),
        "equity" => matches!(line, "P11" | "P12" | "P13"),
        "income" => matches!(line, "I01" | "I04" | "I09"),
        "expense" => matches!(line, "I02" | "I05" | "I06" | "I07" | "I10" | "I12"),
        _ => false,
    }
}

fn prepare(
    tb: TrialBalance,
    mappings: &BTreeMap<String, String>,
    lines: &[Line],
) -> Result<Period, sqlx::Error> {
    let mut warnings = BTreeSet::new();
    let mut sources = BTreeMap::<String, Vec<(String, String)>>::new();
    let mut v = BTreeMap::<&str, i128>::new();
    let mut opening = BTreeMap::<&str, i128>::new();
    // Group every posting by journal before classifying cash movements.
    let mut legs = BTreeMap::new();
    for line in lines {
        if line.formula.is_none() && !line.code.starts_with('N') {
            v.insert(&line.code, 0);
            opening.insert(&line.code, 0);
        }
    }
    let number = |s: &str| {
        s.parse::<i128>()
            .expect("integer produced by trial balance")
    };
    for row in &tb.rows {
        let Some(key) = mappings
            .get(&row.code)
            .map(String::as_str)
            .filter(|k| accepts(&row.kind, k))
        else {
            if row.closing != "0" || !row.history.is_empty() {
                warnings.insert(format!(
                    "Missing or incompatible mapping · {} {}",
                    row.code, row.name
                ));
            }
            continue;
        };
        let activity = number(&row.activity);
        let balance = number(&row.normal_balance);
        let amount = if key.starts_with('P') {
            balance
        } else {
            activity
        };
        *v.entry(key).or_default() += amount;
        *opening.entry(key).or_default() += balance - activity;
        sources
            .entry(key.into())
            .or_default()
            .push((format!("{} {}", row.code, row.name), amount.to_string()));
        for (id, _, _, value) in &row.history {
            legs.entry(*id)
                .or_insert_with(Vec::new)
                .push((key, number(value)));
        }
    }
    let earnings = number(&tb.unclosed_earnings);
    *v.entry("P13").or_default() += earnings;
    sources
        .entry("P13".into())
        .or_default()
        .push(("Unclosed earnings".into(), earnings.to_string()));
    *opening.entry("P13").or_default() += earnings - number(&tb.profit);
    v.insert("F20", opening["P08"]);
    let operating = |code: &str| {
        code.starts_with('I') || matches!(code, "P05" | "P06" | "P07" | "P08" | "P18" | "P21")
    };
    for (id, postings) in legs {
        let cash: i128 = postings
            .iter()
            .filter(|(k, _)| *k == "P08")
            .map(|(_, n)| n)
            .sum();
        let all_operating = postings.iter().all(|(k, _)| operating(k));
        // Allocate only when every noncash leg is on the opposite side of cash.
        // A mixed journal can also contain unrelated noncash transactions.
        let allocatable = cash != 0
            && postings.iter().map(|(_, n)| n).sum::<i128>() == 0
            && postings
                .iter()
                .all(|(k, n)| *k == "P08" || n.signum() != cash.signum());
        if cash != 0
            && !allocatable
            && (!all_operating || postings.iter().any(|(k, _)| *k == "I12"))
        {
            warnings.insert(format!("Review split cash allocation · entry #{id}"));
        }
        for (k, delta) in postings {
            if allocatable && k != "P08" {
                let cash = -delta;
                match k {
                    "P01" | "P02" | "P03" if cash < 0 => *v.entry("F08").or_default() -= cash,
                    "P01" | "P02" | "P03" => *v.entry("F09").or_default() += cash,
                    "P15" | "P19" if cash > 0 => *v.entry("F12").or_default() += cash,
                    "P15" | "P19" => *v.entry("F13").or_default() -= cash,
                    "P11" if cash > 0 => *v.entry("F14").or_default() += cash,
                    "I12" | "P20" => *v.entry("F06").or_default() -= cash,
                    _ => {}
                }
            }
            if (all_operating || (allocatable && operating(k)))
                && matches!(k, "P05" | "P06" | "P07" | "P18" | "P21")
            {
                *v.entry("F05").or_default() -= delta;
            }
            if k == "P11" && delta < 0 {
                *v.entry("E06").or_default() -= delta;
            }
            if matches!(k, "P12" | "P13" | "P16")
                || (k == "P11" && delta > 0)
                || (cash == 0 && matches!(k, "P01" | "P02" | "P03" | "P15" | "P19"))
            {
                warnings.insert(format!(
                    "Review equity or cash classification · entry #{id}"
                ));
            }
        }
    }
    // Evaluate ordered arithmetic rows only. No SQL or general expression execution.
    for line in lines {
        if line.statement == "changes_in_equity" {
            continue;
        }
        if let Some(expr) = &line.formula {
            let mut sum = 0i128;
            let mut sign = 1;
            for (i, token) in expr.split_whitespace().enumerate() {
                match (i % 2, token) {
                    (1, "+") => sign = 1,
                    (1, "−") => sign = -1,
                    (0, key) if v.contains_key(key) => sum += sign * v[key],
                    _ => {
                        return Err(sqlx::Error::Protocol(format!(
                            "Invalid formula {}",
                            line.code
                        )));
                    }
                }
            }
            v.insert(&line.code, sum);
        }
    }
    let begin = [opening["P11"], opening["P12"], opening["P13"]];
    let close = [
        begin[0] + v["E06"],
        begin[1] + v["C02"] + v["C03"],
        begin[2] + v["I13"],
    ];
    let mut equity = BTreeMap::new();
    for (key, components) in [
        ("E01", begin),
        ("E02", [0; 3]),
        ("E03", begin),
        ("E04", [0, 0, v["I13"]]),
        ("E05", [0, v["C02"] + v["C03"], 0]),
        ("E06", [v["E06"], 0, 0]),
        ("E07", [0; 3]),
        ("E08", [0; 3]),
        ("E09", close),
    ] {
        let total = components.iter().sum::<i128>();
        v.insert(key, total);
        equity.insert(
            key.into(),
            components
                .into_iter()
                .chain([total])
                .map(|x| x.to_string())
                .collect(),
        );
    }
    for (ok, msg) in [
        (
            v["P10"] == v["P24"] && v["P10"] == number(&tb.groups["asset"].closing),
            "Financial position differs from the ledger",
        ),
        (
            v["I13"] == number(&tb.profit),
            "Profit differs from the trial balance",
        ),
        (
            close == [v["P11"], v["P12"], v["P13"]],
            "Equity components do not reconcile",
        ),
        (
            v["F21"] == v["P08"],
            "Cash flows do not reconcile to cash and bank balances",
        ),
    ] {
        if !ok {
            warnings.insert(msg.into());
        }
    }
    Ok(Period {
        values: v
            .into_iter()
            .map(|(k, n)| (k.into(), n.to_string()))
            .collect(),
        sources,
        warnings,
        equity,
    })
}

#[test]
fn comparative_trading_statements() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("sme-report-{}", std::process::id()));
        let pool = crate::database::open(&path).await.unwrap();
        for (date, d, c, n) in [
            ("2025-12-01", "1000", "3000", 10000),
            ("2025-12-01", "1200", "3000", 100),
            ("2025-12-31", "1000", "4000", 500),
            ("2026-01-01", "1200", "2000", 3500),
            ("2026-01-02", "1100", "4000", 3000),
            ("2026-01-02", "5000", "1200", 2000),
            ("2026-01-03", "1000", "1100", 1800),
            ("2026-01-04", "2000", "1000", 1000),
            ("2026-01-05", "1010", "1000", 700),
            ("2026-01-31", "5100", "1010", 200),
            ("2026-02-01", "1000", "4000", 9999),
        ] {
            sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
            SELECT d.business_id,?,'test',d.id,c.id,? FROM accounts d JOIN accounts c ON d.business_id=c.business_id
            WHERE d.code=? AND c.code=?").bind(date).bind(n).bind(d).bind(c).execute(&pool).await.unwrap();
        }
        let r = load(
            &pool,
            "2026-01-01",
            "2026-01-31",
            "2025-12-01",
            "2025-12-31",
        )
        .await
        .unwrap();
        assert_eq!(r.lines.len(), 99);
        assert!(r.current.warnings.is_empty(), "{:?}", r.current.warnings);
        let prior = r.prior.unwrap();
        assert!(prior.warnings.is_empty(), "{:?}", prior.warnings);
        assert_eq!(prior.values["F14"], "10000");
        assert_eq!(prior.values["F07"], "500");
        // The comparative equity schedule is a roll-forward for the prior period,
        // ending at the balance-sheet equity total for that same cutoff.
        assert_eq!(prior.values["E01"], "0");
        assert_eq!(prior.values["E06"], "10100");
        assert_eq!(prior.values["E09"], "10600");
        for (k, n) in [
            ("I03", "1000"),
            ("I13", "800"),
            ("C04", "800"),
            ("P13", "1300"),
            ("P10", "13900"),
            ("E09", "11400"),
            ("F07", "600"),
            ("F21", "11100"),
        ] {
            assert_eq!(r.current.values[k], n, "{k}");
        }
        assert!(
            load(
                &pool,
                "2026-01-01",
                "2026-01-31",
                "2025-12-01",
                "2026-01-01"
            )
            .await
            .is_err()
        );
        sqlx::query("DELETE FROM reporting_mappings WHERE line_code='I06'")
            .execute(&pool)
            .await
            .unwrap();
        let draft = load(&pool, "", "2026-01-31", "", "").await.unwrap();
        assert!(draft.current.warnings.iter().any(|x| x.contains("5100")));
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
}

#[test]
fn indirect_cash_flow_reconciles_credit_trade_and_settlements() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("sme-cashflow-{}", std::process::id()));
        let pool = crate::database::open(&path).await.unwrap();
        for (date, debit, credit, amount) in [
            ("2025-12-31", "1000", "3000", 10_000),
            ("2026-01-02", "1100", "4000", 1_000),
            ("2026-01-03", "1000", "1100", 600),
            ("2026-01-04", "1200", "2000", 500),
            ("2026-01-05", "2000", "1010", 200),
        ] {
            sqlx::query(
                "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                 SELECT d.business_id,?,'cash flow test',d.id,c.id,? FROM accounts d
                 JOIN accounts c ON c.business_id=d.business_id
                 WHERE d.code=? AND c.code=?",
            )
            .bind(date)
            .bind(amount)
            .bind(debit)
            .bind(credit)
            .execute(&pool)
            .await
            .unwrap();
        }
        let report = load(&pool, "2026-01-01", "2026-12-31", "", "")
            .await
            .unwrap();
        assert!(
            report.current.warnings.is_empty(),
            "{:?}",
            report.current.warnings
        );
        for (key, expected) in [
            ("F05", "-600"),
            ("F07", "400"),
            ("F20", "10000"),
            ("F21", "10400"),
        ] {
            assert_eq!(report.current.values[key], expected, "{key}");
        }
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    });
}

#[test]
fn split_capital_and_credit_sale_reconcile() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("sme-splits-{}", std::process::id()));
        let pool = crate::database::open(&path).await.unwrap();
        let mut tx = pool.begin().await.unwrap();
        for (entry, lines) in [
            (1, [("1000", 600), ("1010", 400), ("3000", -1000)]),
            (2, [("1000", 200), ("1100", 300), ("4000", -500)]),
        ] {
            for (code, value) in lines {
                sqlx::query("INSERT INTO journal_postings(business_id,entry_id,account_id,movement)
                    SELECT business_id,?,id,? FROM accounts WHERE code=? AND business_id=(SELECT id FROM current_business)")
                    .bind(entry).bind(value).bind(code).execute(&mut *tx).await.unwrap();
            }
            sqlx::query(
                "INSERT INTO journal_headers(id,business_id,posted_on,memo)
                SELECT ?,id,'2026-01-10','Split' FROM current_business",
            )
            .bind(entry)
            .execute(&mut *tx)
            .await
            .unwrap();
        }
        tx.commit().await.unwrap();
        let period = load(&pool, "2026-01-01", "2026-01-31", "", "")
            .await
            .unwrap()
            .current;
        assert_eq!(period.values["F14"], "1000");
        assert_eq!(period.values["E06"], "1000");
        assert_eq!(period.values["F05"], "-300");
        assert_eq!(period.values["F21"], "1200");
        assert!(period.warnings.is_empty(), "{:?}", period.warnings);
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}

#[test]
fn custom_expense_mapping_reconciles_and_rejects_incompatible_changes() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("sme-mapping-{}", std::process::id()));
        let pool = crate::database::open(&path).await.unwrap();
        sqlx::raw_sql("INSERT INTO accounts(business_id,code,name,kind)
            SELECT id,'5500','Delivery','expense' FROM current_business;
            INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
            SELECT a.business_id,'2026-04-07','Delivery payment',a.id,c.id,12345
            FROM accounts a JOIN accounts c USING(business_id) WHERE a.code='5500' AND c.code='1000';")
            .execute(&pool).await.unwrap();
        let before = load(&pool, "2026-04-01", "2026-04-30", "", "")
            .await
            .unwrap();
        assert!(before.current.warnings.iter().any(|w| w.contains("5500")));
        let key = &before.business_key;
        assert!(assign(&pool, "other", "5500", "I05").await.is_err());
        assign(&pool, key, "5500", "I06").await.unwrap();
        assign(&pool, key, "5500", "I05").await.unwrap();
        assert!(assign(&pool, key, "5500", "P08").await.is_err());
        assert!(assign(&pool, key, "5500", "I13").await.is_err());
        let after = load(&pool, "2026-04-01", "2026-04-30", "", "")
            .await
            .unwrap();
        assert_eq!(after.current.values["I05"], "12345");
        assert_eq!(after.current.values["I13"], "-12345");
        assert_eq!(after.current.values["F21"], "-12345");
        assert!(
            after.current.warnings.is_empty(),
            "{:?}",
            after.current.warnings
        );
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
