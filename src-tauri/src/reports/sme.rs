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

#[tauri::command]
pub(crate) async fn sme_statements(
    pool: tauri::State<'_, SqlitePool>,
    start: String,
    end: String,
    prior_start: String,
    prior_end: String,
) -> Result<Statements, String> {
    load(&pool, &start, &end, &prior_start, &prior_end)
        .await
        .map_err(|e| {
            log::error!("SME statements: {e}");
            "Cannot prepare statements. Check dates, comparison period and template.".to_string()
        })
}

async fn load(
    pool: &SqlitePool,
    start: &str,
    end: &str,
    prior_start: &str,
    prior_end: &str,
) -> Result<Statements, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let business = sqlx::query_scalar("SELECT name FROM current_business")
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
    let mappings: Vec<(String, String)> = sqlx::query_as(
        "SELECT a.code,m.line_code FROM reporting_mappings m JOIN accounts a ON m.account_id=a.id
         JOIN report_lines l USING(framework,statement,line_code)
         WHERE a.business_id=(SELECT id FROM current_business) AND m.framework='NFRS_SME_2017'
         AND l.formula_code IS NULL",
    )
    .fetch_all(&mut *tx)
    .await?;
    let mappings = mappings.into_iter().collect();
    let current = prepare(snapshot(&mut tx, start, end).await?, &mappings, &lines)?;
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
    // Journal entries are two-sided. Pair legs by entry id to exclude internal
    // transfers and distinguish cash contributions from noncash capital.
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
    for (id, pair) in legs {
        let [(a, x), (b, y)] = pair[..] else { continue };
        let (other, cash) = if a == "P08" {
            (b, x)
        } else if b == "P08" {
            (a, y)
        } else {
            ("", 0)
        };
        match other {
            "P01" | "P02" | "P03" if cash < 0 => *v.entry("F08").or_default() -= cash,
            "P01" | "P02" | "P03" => *v.entry("F09").or_default() += cash,
            "P15" | "P19" if cash > 0 => *v.entry("F12").or_default() += cash,
            "P15" | "P19" => *v.entry("F13").or_default() -= cash,
            "P11" if cash > 0 => *v.entry("F14").or_default() += cash,
            "I12" | "P20" => *v.entry("F06").or_default() -= cash,
            _ => {}
        }
        for (k, delta) in pair {
            // Exclude opening stock funded by capital and other noncash
            // investing or financing movements from working capital.
            let operating = |code: &str| {
                code.starts_with('I')
                    || matches!(code, "P05" | "P06" | "P07" | "P08" | "P18" | "P21")
            };
            if operating(a) && operating(b) && matches!(k, "P05" | "P06" | "P07" | "P18" | "P21") {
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
