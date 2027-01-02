use crate::workspace::WorkspaceDb;
use sqlx::SqlitePool;
use tauri::State;

#[derive(serde::Serialize)]
pub(crate) struct DashboardData {
    revenue: String,
    expenses: String,
    profit: String,
    previous_revenue: String,
    previous_expenses: String,
    receivables: String,
    payables: String,
    inventory_value: String,
    trend: Vec<TrendPoint>,
    expense_breakdown: Vec<ExpenseSlice>,
    recent: Vec<RecentEntry>,
    low_stock: Vec<LowStock>,
}

#[derive(serde::Serialize)]
struct TrendPoint {
    period: String,
    label: String,
    revenue: String,
    expenses: String,
}

#[derive(serde::Serialize)]
struct ExpenseSlice {
    code: String,
    account: String,
    amount: String,
}

#[derive(serde::Serialize)]
struct RecentEntry {
    id: i64,
    date: String,
    memo: String,
    amount: String,
}

#[derive(serde::Serialize)]
struct LowStock {
    id: i64,
    name: String,
    quantity: i64,
    reorder_level: i64,
}

#[tauri::command]
pub(crate) async fn dashboard_data(state: State<'_, WorkspaceDb>) -> Result<DashboardData, String> {
    let pool = state.pool()?;
    let today: String = sqlx::query_scalar("SELECT date('now','localtime')")
        .fetch_one(&pool)
        .await
        .map_err(|error| error.to_string())?;
    snapshot(&pool, &today)
        .await
        .map_err(|error| error.to_string())
}

async fn snapshot(pool: &SqlitePool, as_of: &str) -> Result<DashboardData, sqlx::Error> {
    let (revenue, expenses, previous_revenue, previous_expenses): (String, String, String, String) =
        sqlx::query_as(
            "SELECT
               CAST(coalesce(sum(CASE WHEN a.kind='income'
                    AND h.posted_on>=date(?1,'start of month')
                    AND h.posted_on<date(?1,'start of month','+1 month') THEN -p.movement
                    WHEN a.kind='income' THEN 0 END),0) AS TEXT),
               CAST(coalesce(sum(CASE WHEN a.kind='expense'
                    AND h.posted_on>=date(?1,'start of month')
                    AND h.posted_on<date(?1,'start of month','+1 month') THEN p.movement
                    WHEN a.kind='expense' THEN 0 END),0) AS TEXT),
               CAST(coalesce(sum(CASE WHEN a.kind='income'
                    AND h.posted_on>=date(?1,'start of month','-1 month')
                    AND h.posted_on<date(?1,'start of month') THEN -p.movement
                    WHEN a.kind='income' THEN 0 END),0) AS TEXT),
               CAST(coalesce(sum(CASE WHEN a.kind='expense'
                    AND h.posted_on>=date(?1,'start of month','-1 month')
                    AND h.posted_on<date(?1,'start of month') THEN p.movement
                    WHEN a.kind='expense' THEN 0 END),0) AS TEXT)
             FROM journal_headers h
             JOIN journal_postings p ON p.entry_id=h.id AND p.business_id=h.business_id
             JOIN accounts a ON a.id=p.account_id AND a.business_id=h.business_id
             WHERE h.business_id=(SELECT id FROM current_business)",
        )
        .bind(as_of)
        .fetch_one(pool)
        .await?;
    let profit =
        revenue.parse::<i128>().unwrap_or_default() - expenses.parse::<i128>().unwrap_or_default();

    let trend = sqlx::query_as::<_, (String, String, String, String)>(
        "WITH RECURSIVE months(month_num, start_date) AS (
            SELECT 0, date(?1,'start of month','-5 months')
            UNION ALL SELECT month_num+1,date(start_date,'+1 month') FROM months WHERE month_num<5
         ), totals AS (
            SELECT strftime('%Y-%m',h.posted_on) AS period,
              CAST(sum(CASE WHEN a.kind='income' THEN -p.movement ELSE 0 END) AS TEXT) AS revenue,
              CAST(sum(CASE WHEN a.kind='expense' THEN p.movement ELSE 0 END) AS TEXT) AS expenses
            FROM journal_headers h
            JOIN journal_postings p ON p.entry_id=h.id AND p.business_id=h.business_id
            JOIN accounts a ON a.id=p.account_id AND a.business_id=h.business_id
            WHERE h.business_id=(SELECT id FROM current_business)
              AND h.posted_on>=date(?1,'start of month','-5 months')
              AND h.posted_on<date(?1,'start of month','+1 month')
            GROUP BY strftime('%Y-%m',h.posted_on)
         )
         SELECT strftime('%Y-%m',months.start_date),strftime('%b',months.start_date),
                coalesce(totals.revenue,'0'),coalesce(totals.expenses,'0')
         FROM months LEFT JOIN totals ON totals.period=strftime('%Y-%m',months.start_date)
         ORDER BY months.month_num",
    )
    .bind(as_of)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|(period, label, revenue, expenses)| TrendPoint {
        period,
        label,
        revenue,
        expenses,
    })
    .collect();

    let receivables: String = sqlx::query_scalar(
        "SELECT CAST(coalesce(sum(due),0) AS TEXT) FROM sale_balances
         WHERE business_id=(SELECT id FROM current_business)",
    )
    .fetch_one(pool)
    .await?;
    let payables: String = sqlx::query_scalar(
        "SELECT CAST(coalesce(sum(due),0) AS TEXT) FROM purchase_balances
         WHERE business_id=(SELECT id FROM current_business)",
    )
    .fetch_one(pool)
    .await?;
    let inventory_value: String = sqlx::query_scalar(
        "SELECT CAST(coalesce(sum(value_paisa),0) AS TEXT) FROM stock_movements
         WHERE business_id=(SELECT id FROM current_business)",
    )
    .fetch_one(pool)
    .await?;
    let expense_breakdown = sqlx::query_as::<_, (String, String, String)>(
        "SELECT a.code,a.name,CAST(sum(p.movement) AS TEXT)
         FROM journal_headers h
         JOIN journal_postings p ON p.entry_id=h.id AND p.business_id=h.business_id
         JOIN accounts a ON a.id=p.account_id AND a.business_id=h.business_id
         WHERE h.business_id=(SELECT id FROM current_business) AND a.kind='expense'
           AND h.posted_on>=date(?1,'start of month')
           AND h.posted_on<date(?1,'start of month','+1 month')
         GROUP BY a.id HAVING sum(p.movement)>0 ORDER BY sum(p.movement) DESC,a.code LIMIT 5",
    )
    .bind(as_of)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|(code, account, amount)| ExpenseSlice {
        code,
        account,
        amount,
    })
    .collect();
    let recent = sqlx::query_as::<_, (i64, String, String, String)>(
        "SELECT h.id,h.posted_on,h.memo,
                CAST(coalesce(sum(CASE WHEN p.movement>0 THEN p.movement ELSE 0 END),0) AS TEXT)
         FROM journal_headers h LEFT JOIN journal_postings p
           ON p.entry_id=h.id AND p.business_id=h.business_id
         WHERE h.business_id=(SELECT id FROM current_business)
         GROUP BY h.id ORDER BY h.posted_on DESC,h.id DESC LIMIT 6",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|(id, date, memo, amount)| RecentEntry {
        id,
        date,
        memo,
        amount,
    })
    .collect();
    let low_stock = sqlx::query_as::<_, (i64, String, i64, i64)>(
        "SELECT p.id,p.name,coalesce(sum(m.quantity),0),p.reorder_level
         FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id AND m.business_id=p.business_id
         WHERE p.business_id=(SELECT id FROM current_business) AND p.reorder_level>0
         GROUP BY p.id HAVING coalesce(sum(m.quantity),0)<=p.reorder_level
         ORDER BY coalesce(sum(m.quantity),0),p.name LIMIT 8",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|(id, name, quantity, reorder_level)| LowStock { id, name, quantity, reorder_level })
    .collect();

    Ok(DashboardData {
        revenue,
        expenses,
        profit: profit.to_string(),
        previous_revenue,
        previous_expenses,
        receivables,
        payables,
        inventory_value,
        trend,
        expense_breakdown,
        recent,
        low_stock,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;

    #[test]
    fn snapshot_reports_real_period_totals_trend_activity_and_low_stock() {
        tauri::async_runtime::block_on(async {
            let root =
                std::env::temp_dir().join(format!("hisabiya-dashboard-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(&root).unwrap();
            let pool = database::open(&root).await.unwrap();
            let today: String = sqlx::query_scalar("SELECT date('now','localtime')")
                .fetch_one(&pool)
                .await
                .unwrap();
            let current_month: String = sqlx::query_scalar("SELECT date(?1,'start of month')")
                .bind(&today)
                .fetch_one(&pool)
                .await
                .unwrap();
            let previous_month: String =
                sqlx::query_scalar("SELECT date(?1,'start of month','-1 day')")
                    .bind(&today)
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            for (date, debit, credit, amount) in [
                (current_month.as_str(), "1000", "4000", 12_000_i64),
                (current_month.as_str(), "5100", "1000", 3_000_i64),
                (previous_month.as_str(), "1000", "4000", 7_000_i64),
            ] {
                sqlx::query("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                    SELECT b.id,?1,'Dashboard test',d.id,c.id,?4 FROM current_business b
                    JOIN accounts d ON d.business_id=b.id AND d.code=?2
                    JOIN accounts c ON c.business_id=b.id AND c.code=?3")
                    .bind(date).bind(debit).bind(credit).bind(amount)
                    .execute(&pool).await.unwrap();
            }
            sqlx::query(
                "INSERT INTO products(business_id,sku,name,category,unit,reorder_level)
                SELECT id,'LOW-1','Low stock item','Test','each',2 FROM current_business",
            )
            .execute(&pool)
            .await
            .unwrap();

            let result = snapshot(&pool, &today).await.unwrap();
            assert_eq!(result.revenue, "12000");
            assert_eq!(result.expenses, "3000");
            assert_eq!(result.profit, "9000");
            assert_eq!(result.previous_revenue, "7000");
            assert_eq!(result.trend.len(), 6);
            assert_eq!(result.trend.last().unwrap().revenue, "12000");
            assert_eq!(result.trend.last().unwrap().expenses, "3000");
            assert_eq!(result.recent.len(), 3);
            assert_eq!(result.low_stock.len(), 1);
            assert_eq!(result.low_stock[0].name, "Low stock item");

            pool.close().await;
            std::fs::remove_dir_all(root).unwrap();
        });
    }
}
