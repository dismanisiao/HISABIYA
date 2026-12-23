//! Local storage shared by Tauri's backend services.
use sqlx::{
    Connection, SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use std::path::Path;

const SCHEMA_VERSION: i64 = 13;

pub(crate) async fn open(directory: &Path) -> Result<SqlitePool, sqlx::Error> {
    open_file(&directory.join("hisabiya.sqlite3")).await
}

pub(crate) async fn open_file(path: &Path) -> Result<SqlitePool, sqlx::Error> {
    // A HISABIYA workspace is one SQLite document at the path selected by the user.
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent)?;
    }
    let options = SqliteConnectOptions::new()
        .filename(path)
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

    // Apply only missing migrations. Dropping an incomplete transaction rolls it back.
    if version < 1 {
        sqlx::raw_sql(include_str!("../migrations/001_businesses.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 2 {
        sqlx::raw_sql(include_str!("../migrations/002_reporting.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 3 {
        sqlx::raw_sql(include_str!("../migrations/003_journal.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 4 {
        sqlx::raw_sql(include_str!("../migrations/004_expenses.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 5 {
        sqlx::raw_sql(include_str!("../migrations/005_inventory.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 6 {
        sqlx::raw_sql(include_str!("../migrations/006_contacts.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 7 {
        sqlx::raw_sql(include_str!("../migrations/007_purchases.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 8 {
        sqlx::raw_sql(include_str!("../migrations/008_sales.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 9 {
        sqlx::raw_sql(include_str!("../migrations/009_payments.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 10 {
        sqlx::raw_sql(include_str!("../migrations/010_reporting_formulas.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 11 {
        sqlx::raw_sql(include_str!("../migrations/011_sme_reporting.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 12 {
        sqlx::raw_sql(include_str!("../migrations/012_multi_split_journals.sql"))
            .execute(&mut *tx)
            .await?;
    }
    if version < 13 {
        sqlx::raw_sql(include_str!("../migrations/013_journal_reversals.sql"))
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(pool)
}

pub(crate) async fn create_file(path: &Path) -> Result<SqlitePool, String> {
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|error| format!("Could not create workspace file: {error}"))?;
    drop(file);
    match open_file(path).await {
        Ok(pool) => Ok(pool),
        Err(error) => {
            let _ = std::fs::remove_file(path);
            Err(error.to_string())
        }
    }
}

pub(crate) async fn open_existing_file(path: &Path) -> Result<SqlitePool, String> {
    if !path.is_file() {
        return Err("The selected workspace file does not exist.".into());
    }
    let probe = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(
            SqliteConnectOptions::new()
                .filename(path)
                .create_if_missing(false)
                .foreign_keys(true),
        )
        .await
        .map_err(|error| format!("Could not read this workspace file: {error}"))?;
    let version: i64 = sqlx::query_scalar("PRAGMA user_version")
        .fetch_one(&probe)
        .await
        .map_err(|error| error.to_string())?;
    let has_businesses: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='businesses')",
    )
    .fetch_one(&probe)
    .await
    .map_err(|error| error.to_string())?;
    probe.close().await;
    if !has_businesses || version == 0 {
        return Err("This file is not a HISABIYA workspace.".into());
    }
    if version > SCHEMA_VERSION {
        return Err("This workspace was created by a newer version of HISABIYA.".into());
    }
    open_file(path).await.map_err(|error| error.to_string())
}

pub(crate) async fn save_copy(pool: &SqlitePool, destination: &Path) -> Result<(), String> {
    if destination.exists() {
        return Err("A file already exists at the selected location.".into());
    }
    if let Some(parent) = destination
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let file_name = destination
        .file_name()
        .ok_or_else(|| "Choose a file name for this workspace.".to_owned())?
        .to_string_lossy();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_nanos();
    let temporary =
        destination.with_file_name(format!(".{file_name}.{}.{}.tmp", std::process::id(), stamp));
    let sql_path = temporary.to_string_lossy().into_owned();
    if let Err(error) = sqlx::query("VACUUM INTO ?1")
        .bind(sql_path)
        .execute(pool)
        .await
    {
        let _ = std::fs::remove_file(&temporary);
        return Err(error.to_string());
    }
    let created = std::fs::hard_link(&temporary, destination)
        .map_err(|error| format!("Could not create workspace file: {error}"));
    let _ = std::fs::remove_file(&temporary);
    created
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creating_a_workspace_never_overwrites_an_existing_file() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir().join(format!(
                "hisabiya-no-overwrite-{}.hisabiya",
                std::process::id()
            ));
            let _ = std::fs::remove_file(&path);
            let original = open_file(&path).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('Keep me')")
                .execute(&original)
                .await
                .unwrap();
            original.close().await;

            assert!(create_file(&path).await.is_err());
            let reopened = open_existing_file(&path).await.unwrap();
            let name: String =
                sqlx::query_scalar("SELECT name FROM businesses WHERE name='Keep me'")
                    .fetch_one(&reopened)
                    .await
                    .unwrap();
            assert_eq!(name, "Keep me");
            reopened.close().await;
            std::fs::remove_file(path).unwrap();
        });
    }

    #[test]
    fn opening_an_unrelated_sqlite_file_does_not_migrate_it() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir().join(format!(
                "hisabiya-unrelated-{}.hisabiya",
                std::process::id()
            ));
            let _ = std::fs::remove_file(&path);
            let raw = SqlitePoolOptions::new()
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(&path)
                        .create_if_missing(true),
                )
                .await
                .unwrap();
            sqlx::query("CREATE TABLE personal_notes(value TEXT)")
                .execute(&raw)
                .await
                .unwrap();
            raw.close().await;

            assert!(open_existing_file(&path).await.is_err());
            let check = SqlitePoolOptions::new()
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(&path)
                        .create_if_missing(false),
                )
                .await
                .unwrap();
            let business_tables: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='businesses'",
            )
            .fetch_one(&check)
            .await
            .unwrap();
            assert_eq!(business_tables, 0);
            check.close().await;
            std::fs::remove_file(path).unwrap();
        });
    }

    #[test]
    fn save_as_creates_an_independent_hisabiya_file() {
        tauri::async_runtime::block_on(async {
            let base = std::env::temp_dir();
            let source_path = base.join(format!(
                "hisabiya-save-source-{}.sqlite3",
                std::process::id()
            ));
            let copy_path = base.join(format!(
                "hisabiya-save-copy-{}.hisabiya",
                std::process::id()
            ));
            let _ = std::fs::remove_file(&source_path);
            let _ = std::fs::remove_file(&copy_path);
            let source = open_file(&source_path).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('Before copy')")
                .execute(&source)
                .await
                .unwrap();

            save_copy(&source, &copy_path).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('After copy')")
                .execute(&source)
                .await
                .unwrap();
            let copied = open_file(&copy_path).await.unwrap();
            let names: Vec<String> = sqlx::query_scalar("SELECT name FROM businesses ORDER BY id")
                .fetch_all(&copied)
                .await
                .unwrap();
            assert_eq!(names, vec!["Kathmandu Mini Mart", "Before copy"]);

            source.close().await;
            copied.close().await;
            std::fs::remove_file(source_path).unwrap();
            std::fs::remove_file(copy_path).unwrap();
        });
    }

    #[test]
    fn custom_workspace_file_survives_close_and_reopen() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir().join(format!(
                "hisabiya-workspace-{}.hisabiya",
                std::process::id()
            ));
            let _ = std::fs::remove_file(&path);

            let pool = open_file(&path).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('Portable shop')")
                .execute(&pool)
                .await
                .unwrap();
            pool.close().await;

            assert!(path.is_file(), "a workspace is one local file");
            let reopened = open_file(&path).await.unwrap();
            let name: String =
                sqlx::query_scalar("SELECT name FROM businesses WHERE name='Portable shop'")
                    .fetch_one(&reopened)
                    .await
                    .unwrap();
            assert_eq!(name, "Portable shop");
            reopened.close().await;
            std::fs::remove_file(path).unwrap();
        });
    }

    #[test]
    fn schema_twelve_upgrade_keeps_existing_two_sided_entries() {
        tauri::async_runtime::block_on(async {
            let path = std::env::temp_dir()
                .join(format!("hisabiya-v12-upgrade-{}.db", std::process::id()));
            let _ = std::fs::remove_file(&path);
            let raw = SqlitePoolOptions::new()
                .connect_with(
                    SqliteConnectOptions::new()
                        .filename(&path)
                        .create_if_missing(true),
                )
                .await
                .unwrap();
            for migration in [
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
                include_str!("../migrations/012_multi_split_journals.sql"),
            ] {
                sqlx::raw_sql(migration).execute(&raw).await.unwrap();
            }
            sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa) SELECT b.id,'2026-01-01','Opening test',d.id,c.id,12345 FROM current_business b JOIN accounts d ON d.business_id=b.id AND d.code='1000' JOIN accounts c ON c.business_id=b.id AND c.code='3000'")
                .execute(&raw).await.unwrap();
            raw.close().await;
            let upgraded = open_file(&path).await.unwrap();
            let (version, lines): (i64, i64) = sqlx::query_as("SELECT (SELECT user_version FROM pragma_user_version),(SELECT count(*) FROM journal_lines WHERE entry_id=1)")
                .fetch_one(&upgraded).await.unwrap();
            assert_eq!((version, lines), (SCHEMA_VERSION, 2));
            upgraded.close().await;
            std::fs::remove_file(path).unwrap();
        });
    }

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
            sqlx::raw_sql(
                "INSERT INTO journal_entries(business_id, posted_on, memo, debit_id, credit_id, paisa)
                 SELECT d.business_id, '2026-01-01', 'Test', d.id, c.id, t.amount
                 FROM (SELECT '1000' dr, '4000' cr, 900 amount
                       UNION ALL SELECT '5100', '2000', 200) t
                 JOIN accounts d ON d.code=t.dr
                 JOIN accounts c ON c.code=t.cr AND c.business_id=d.business_id;"
            ).execute(&pool).await.unwrap();
            let totals: (i64, i64) =
                sqlx::query_as("SELECT net_assets, profit_loss FROM reporting_daily")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            assert_eq!(totals, (700, 700));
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
