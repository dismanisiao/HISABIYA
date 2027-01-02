use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;

#[derive(serde::Serialize)]
pub(crate) struct Snapshot {
    business: String,
    accounts: Vec<(
        String,
        String,
        String,
        String,
        Option<String>,
        Option<String>,
    )>,
    postings: Vec<(String, String, String, String, String)>,
}

#[tauri::command]
pub(crate) async fn nfrs_snapshot(
    state: tauri::State<'_, WorkspaceDb>,
) -> Result<Snapshot, String> {
    read(&state.pool()?).await.map_err(|e| {
        log::error!("NFRS snapshot: {e}");
        "Cannot read the selected NPR business and its reporting mappings.".into()
    })
}

async fn read(pool: &SqlitePool) -> Result<Snapshot, sqlx::Error> {
    // Keep mappings and both periods on one SQLite snapshot even if a voucher
    // posts concurrently. Date changes in the viewer reuse these same rows.
    let mut tx = pool.begin().await?;
    let business = sqlx::query_scalar(
        "SELECT name FROM businesses WHERE id=(SELECT id FROM current_business) AND currency='NPR'",
    )
    .fetch_one(&mut *tx)
    .await?;
    let accounts = sqlx::query_as(
        "SELECT CAST(a.id AS TEXT),a.code,a.name,a.kind,m.line_code,l.note_refs
         FROM accounts a LEFT JOIN reporting_mappings m ON m.account_id=a.id AND m.framework='NFRS_SME_2017'
         LEFT JOIN report_lines l ON l.framework=m.framework AND l.line_code=m.line_code
         WHERE a.business_id=(SELECT id FROM current_business) ORDER BY a.code"
    ).fetch_all(&mut *tx).await?;
    // Preserve identifiers and signed paisa across the JavaScript number boundary.
    let postings = sqlx::query_as(
        "SELECT CAST(p.account_id AS TEXT), CAST(j.id AS TEXT),j.posted_on,j.memo,CAST(p.movement AS TEXT)
         FROM journal_headers j JOIN journal_postings p ON p.entry_id=j.id AND p.business_id=j.business_id
         WHERE j.business_id=(SELECT id FROM current_business) ORDER BY j.posted_on,j.id"
    ).fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Snapshot {
        business,
        accounts,
        postings,
    })
}

#[test]
fn snapshot_is_read_only() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("nfrs-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
            SELECT d.business_id,'2026-04-01','Sale',d.id,c.id,12345 FROM accounts d, accounts c WHERE d.code='1000' AND c.code='4000'")
            .execute(&pool).await.unwrap();
        for _ in 0..2 {
            let s = read(&pool).await.unwrap();
            let sale = s.accounts.iter().find(|a| a.1 == "4000").unwrap();
            assert_eq!(sale.4.as_deref(), Some("I01"));
            assert_eq!(s.postings.len(), 2);
            assert!(s.postings.iter().any(|p| p.0 == sale.0 && p.4 == "-12345"));
        }
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
