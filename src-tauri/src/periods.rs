use crate::ledger::error;
use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Serialize)]
pub(crate) struct Review {
    events: Vec<(String, String, String)>,
    years: Vec<(i64, String, String, String, Option<String>)>,
    openings: Vec<(i64, String, String)>,
    vat: Vec<(String, String, String, String)>,
}

#[tauri::command]
pub(crate) async fn review_books(state: State<'_, crate::workspace::WorkspaceDb>) -> Result<Review, String> {
    review(&state.pool()?).await.map_err(error)
}

async fn review(pool: &SqlitePool) -> Result<Review, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let years=sqlx::query_as("SELECT f.id,label,start_date,end_date,nullif(status,'open') FROM fiscal_years f WHERE business_id=(SELECT id FROM current_business) ORDER BY start_date DESC").fetch_all(&mut *tx).await?;
    let openings=sqlx::query_as("SELECT o.year_id,coalesce(a.code||' '||a.name,'Accumulated earnings'),cast(signed_paisa as text) FROM opening_balances o LEFT JOIN accounts a ON a.id=o.account_id WHERE o.business_id=(SELECT id FROM current_business) AND signed_paisa<>0 ORDER BY o.year_id,a.code").fetch_all(&mut *tx).await?;
    let vat=sqlx::query_as("SELECT substr(posted_on,1,7),cast(sum(input_paisa) as text),cast(sum(output_paisa) as text),cast(sum(output_paisa)-sum(input_paisa) as text) FROM vat_activity WHERE business_id=(SELECT id FROM current_business) GROUP BY 1 ORDER BY 1 DESC").fetch_all(&mut *tx).await?;
    let events=sqlx::query_as("SELECT recorded_at,event,detail FROM book_events WHERE business_id=(SELECT id FROM current_business) ORDER BY id DESC LIMIT 100").fetch_all(&mut *tx).await?;
    tx.commit().await?;
    Ok(Review {
        events,
        years,
        openings,
        vat,
    })
}

#[tauri::command]
pub(crate) async fn add_year(
    state: State<'_, crate::workspace::WorkspaceDb>,
    label: String,
    start: String,
    end: String,
) -> Result<(), String> {
    sqlx::query("INSERT INTO fiscal_years(business_id,label,start_date,end_date) VALUES((SELECT id FROM current_business),?,?,?)").bind(label.trim()).bind(start).bind(end).execute(&state.pool()?).await.map_err(|_|"Check the label and dates. Years cannot overlap.")?;
    Ok(())
}

#[tauri::command]
pub(crate) async fn close_year(
    state: State<'_, crate::workspace::WorkspaceDb>,
    year: i64,
    end: String,
    reopen: bool,
) -> Result<(), String> {
    let (from, to) = if reopen {
        ("closed", "open")
    } else {
        ("open", "closed")
    };
    let result = sqlx::query(
        "UPDATE fiscal_years SET status=? WHERE business_id=(SELECT id FROM current_business)
        AND id=? AND end_date=? AND status=? AND (? OR end_date<date('now','localtime'))",
    )
    .bind(to)
    .bind(year)
    .bind(end)
    .bind(from)
    .bind(reopen)
    .execute(&state.pool()?)
    .await
    .map_err(error)?;
    if result.rows_affected() != 1 {
        return Err("Year changed. Refresh the review.".into());
    }
    Ok(())
}

#[test]
fn review_empty_books() {
    tauri::async_runtime::block_on(async {
        let dir = std::env::temp_dir().join(format!("hisabiya-review-test-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let pool = crate::database::open(&dir).await.unwrap();
        assert!(review(&pool).await.unwrap().vat.is_empty());
        pool.close().await;
        std::fs::remove_dir_all(dir).unwrap();
    });
}
