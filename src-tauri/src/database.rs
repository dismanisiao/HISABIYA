//! Local storage shared by Tauri's backend services.
use sqlx::{
    Connection, SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use std::path::Path;

// Append only. Each script declares its own version inside the transaction.
const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/001_businesses.sql"),
    include_str!("../migrations/002_reporting.sql"),
    include_str!("../migrations/003_journal.sql"),
    include_str!("../migrations/004_expenses.sql"),
    include_str!("../migrations/005_inventory.sql"),
    include_str!("../migrations/006_contacts.sql"),
    include_str!("../migrations/007_purchases.sql"),
    include_str!("../migrations/008_sales.sql"),
    include_str!("../migrations/009_payments.sql"),
    include_str!("../migrations/010_reporting_formulas.sql"),
    include_str!("../migrations/011_sme_reporting.sql"),
    include_str!("../migrations/012_journal_lines.sql"),
    include_str!("../migrations/013_vouchers.sql"),
    include_str!("../migrations/014_organization.sql"),
    include_str!("../migrations/015_stock_changes.sql"),
    include_str!("../migrations/016_restore_starter_mappings.sql"),
    include_str!("../migrations/017_controls.sql"),
    include_str!("../migrations/018_audit.sql"),
];
const SCHEMA_VERSION: i64 = MIGRATIONS.len() as i64;

pub(crate) async fn open(directory: &Path) -> Result<SqlitePool, sqlx::Error> {
    // Use the app's data directory so upgrades leave the user's records intact.
    std::fs::create_dir_all(directory)?;
    let options = SqliteConnectOptions::new()
        .filename(directory.join("hisabiya.sqlite3"))
        .create_if_missing(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await?;

    // Acquire a write lock before reading the version, including on concurrent launches.
    let mut connection = pool.acquire().await?;
    let mut tx = connection.begin_with("BEGIN IMMEDIATE").await?;
    let version: i64 = sqlx::query_scalar("PRAGMA user_version")
        .fetch_one(&mut *tx)
        .await?;
    if !(0..=SCHEMA_VERSION).contains(&version) {
        return Err(sqlx::Error::Protocol(format!(
            "Unsupported HISABIYA schema version {version}"
        )));
    }

    // Schema 12 was used by another branch for journal_splits. That layout
    // does not have the journal_headers created by our schema-12 migration,
    // but user_version alone makes the regular runner believe it is present.
    // Detect that known legacy shape and apply this branch's journal-lines
    // conversion before continuing with migrations 13–16.
    if version == 12 {
        let has_headers: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='journal_headers')",
        )
        .fetch_one(&mut *tx)
        .await?;
        if !has_headers {
            let has_legacy_splits: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='journal_splits')",
            )
            .fetch_one(&mut *tx)
            .await?;
            if !has_legacy_splits {
                return Err(sqlx::Error::Protocol(
                    "Unsupported HISABIYA schema 12 layout".into(),
                ));
            }
            sqlx::raw_sql(MIGRATIONS[11]).execute(&mut *tx).await?;
        }
    }

    // Apply only missing migrations. Dropping an incomplete transaction rolls it back.
    for (index, script) in MIGRATIONS.iter().enumerate().skip(version as usize) {
        sqlx::raw_sql(*script).execute(&mut *tx).await?;
        let expected = index + 1;
        let actual: i64 = sqlx::query_scalar("PRAGMA user_version")
            .fetch_one(&mut *tx)
            .await?;
        if actual != expected as i64 {
            return Err(sqlx::Error::Protocol(format!(
                "Migration {expected} set schema version {actual}"
            )));
        }
    }
    tx.commit().await?;
    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sme_template_matches_documentation_and_maps_new_vat_accounts() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir().join(format!("hisabiya-sme-{}", std::process::id()));
            let pool = open(&path).await.unwrap();
            let doc = include_str!("../../docs/architecture/accounting/reporting-formulas.md");
            let rows: Vec<(String, String)> = sqlx::query_as(
                "SELECT line_code, label FROM report_lines WHERE framework='NFRS_SME_2017'",
            )
            .fetch_all(&pool)
            .await
            .unwrap();
            assert_eq!(rows.len(), 99);
            for (code, label) in rows {
                assert!(
                    doc.replace("**", "")
                        .contains(&format!("| {code} | {label} |"))
                );
            }
            let formulas: Vec<String> = sqlx::query_scalar(
                "SELECT formula FROM reporting_formulas WHERE code GLOB 'NFRS_SME_2017.*'",
            )
            .fetch_all(&pool)
            .await
            .unwrap();
            assert_eq!(formulas.len(), 41);
            for formula in formulas {
                assert!(doc.contains(&format!("| {formula} |")));
            }
            sqlx::query(
                "INSERT INTO accounts(business_id,code,name,kind)
                         SELECT id,'2100','VAT payable','liability' FROM current_business",
            )
            .execute(&pool)
            .await
            .unwrap();
            let line: String = sqlx::query_scalar(
                "SELECT line_code FROM reporting_mappings m JOIN accounts a ON a.id=m.account_id
                 WHERE a.code='2100' AND m.framework='NFRS_SME_2017'",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(line, "P21");
            pool.close().await;
            std::fs::remove_dir_all(path).unwrap();
        });
    }

    #[test]
    fn upgrades_legacy_double_entry_schema_twelve_without_losing_split_postings() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir()
                .join(format!("hisabiya-legacy-v12-compat-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&path);
            std::fs::create_dir(&path).unwrap();
            let mut raw = sqlx::SqliteConnection::connect_with(
                &SqliteConnectOptions::new()
                    .filename(path.join("hisabiya.sqlite3"))
                    .create_if_missing(true)
                    .foreign_keys(true),
            )
            .await
            .unwrap();
            for script in &MIGRATIONS[..11] {
                sqlx::raw_sql(*script).execute(&mut raw).await.unwrap();
            }
            sqlx::query(
                "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                SELECT b.id,'2026-01-01','Old two-line entry',a.id,e.id,10000
                FROM current_business b JOIN accounts a ON a.business_id=b.id AND a.code='1000'
                JOIN accounts e ON e.business_id=b.id AND e.code='3000'",
            )
            .execute(&mut raw)
            .await
            .unwrap();
            sqlx::query(
                "INSERT INTO accounts(business_id,code,name,kind)
                SELECT id,'5300','Supplies','expense' FROM current_business",
            )
            .execute(&mut raw)
            .await
            .unwrap();
            sqlx::raw_sql(include_str!(
                "../tests/fixtures/012_legacy_multi_split_journals.sql"
            ))
            .execute(&mut raw)
            .await
            .unwrap();
            sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa,split_count)
                SELECT b.id,'2026-01-02','Old three-line entry',e.id,a.id,12505,3
                FROM current_business b JOIN accounts a ON a.business_id=b.id AND a.code='1000'
                JOIN accounts e ON e.business_id=b.id AND e.code='5300'")
                .execute(&mut raw)
                .await
                .unwrap();
            sqlx::query("INSERT INTO journal_splits(entry_id,business_id,line_number,account_id,movement)
                SELECT (SELECT max(id) FROM journal_entries),b.id,1,a.id,12505 FROM current_business b JOIN accounts a ON a.business_id=b.id AND a.code='5300'
                UNION ALL SELECT (SELECT max(id) FROM journal_entries),b.id,2,a.id,-10000 FROM current_business b JOIN accounts a ON a.business_id=b.id AND a.code='1000'
                UNION ALL SELECT (SELECT max(id) FROM journal_entries),b.id,3,a.id,-2505 FROM current_business b JOIN accounts a ON a.business_id=b.id AND a.code='2000'")
                .execute(&mut raw)
                .await
                .unwrap();
            raw.close().await.unwrap();

            let upgraded = open(&path).await.unwrap();
            let version: i64 = sqlx::query_scalar("PRAGMA user_version")
                .fetch_one(&upgraded)
                .await
                .unwrap();
            let old_two_line_postings: Vec<(String, i64)> = sqlx::query_as(
                "SELECT a.code,l.movement FROM journal_lines l JOIN accounts a ON a.id=l.account_id
                 WHERE l.entry_id=1 ORDER BY a.code",
            )
            .fetch_all(&upgraded)
            .await
            .unwrap();
            let original_postings: Vec<(String, i64)> = sqlx::query_as(
                "SELECT a.code,l.movement FROM journal_lines l JOIN accounts a ON a.id=l.account_id
                 WHERE l.entry_id=2 ORDER BY l.movement DESC",
            )
            .fetch_all(&upgraded)
            .await
            .unwrap();
            let headers: i64 = sqlx::query_scalar("SELECT count(*) FROM journal_headers")
                .fetch_one(&upgraded)
                .await
                .unwrap();
            assert_eq!(version, SCHEMA_VERSION);
            assert_eq!(headers, 2);
            assert_eq!(
                old_two_line_postings,
                vec![("1000".into(), 10000), ("3000".into(), -10000)]
            );
            assert_eq!(
                original_postings,
                vec![
                    ("5300".into(), 12505),
                    ("2000".into(), -2505),
                    ("1000".into(), -10000)
                ]
            );
            upgraded.close().await;
            std::fs::remove_dir_all(path).unwrap();
        });
    }

    #[test]
    fn upgrades_preserve_postings_and_balances() {
        tauri::async_runtime::block_on(async {
            for version in 3..MIGRATIONS.len() {
                let path = std::env::temp_dir()
                    .join(format!("hisabiya-upgrade-{}-{version}", std::process::id()));
                std::fs::create_dir(&path).unwrap();
                let mut db = sqlx::SqliteConnection::connect_with(
                    &SqliteConnectOptions::new()
                        .filename(path.join("hisabiya.sqlite3"))
                        .create_if_missing(true)
                        .foreign_keys(true),
                )
                .await
                .unwrap();
                for script in &MIGRATIONS[..version] {
                    sqlx::raw_sql(*script).execute(&mut db).await.unwrap();
                }
                sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                    SELECT d.business_id,'2026-01-01','Capital',d.id,c.id,12345
                    FROM accounts d JOIN accounts c USING(business_id)
                    WHERE d.code='1000' AND c.code='3000'")
                    .execute(&mut db).await.unwrap();
                db.close().await.unwrap();

                let pool = open(&path).await.unwrap();
                let lines: Vec<(String,i64)> = sqlx::query_as(
                    "SELECT code,movement FROM journal_lines JOIN accounts ON accounts.id=account_id ORDER BY code"
                ).fetch_all(&pool).await.unwrap();
                assert_eq!(lines, vec![("1000".into(), 12345), ("3000".into(), -12345)]);
                assert!(
                    sqlx::query("PRAGMA foreign_key_check")
                        .fetch_optional(&pool)
                        .await
                        .unwrap()
                        .is_none()
                );
                let current: i64 = sqlx::query_scalar("PRAGMA user_version")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
                assert_eq!(current, SCHEMA_VERSION);
                pool.close().await;
                std::fs::remove_dir_all(path).unwrap();
            }
        });
    }

    #[test]
    fn startup_preserves_records_and_rejects_newer_databases() {
        tauri::async_runtime::block_on(async {
            // Exercise real file storage without touching the user's application data.
            let path = std::env::temp_dir().join(format!("hisabiya-test-{}", std::process::id()));
            std::fs::create_dir(&path).unwrap();
            let pool = open(&path).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('Demo')")
                .execute(&pool)
                .await
                .unwrap();
            pool.close().await;

            let pool = open(&path).await.unwrap();
            let info: (String, i64, i64) = sqlx::query_as(
                "SELECT name, user_version, foreign_keys FROM businesses, pragma_user_version, pragma_foreign_keys WHERE name = 'Demo'"
            ).fetch_one(&pool).await.unwrap();
            assert_eq!(info, ("Demo".into(), SCHEMA_VERSION, 1));
            sqlx::query("PRAGMA user_version = 99")
                .execute(&pool)
                .await
                .unwrap();
            pool.close().await;
            assert!(matches!(open(&path).await, Err(sqlx::Error::Protocol(_))));
            std::fs::remove_dir_all(path).unwrap();
        });
    }
}
