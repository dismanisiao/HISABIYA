//! Local storage shared by Tauri's backend services.
use sqlx::{
    Connection, SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use std::path::Path;

const SCHEMA_VERSION: i64 = 11;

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
