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
