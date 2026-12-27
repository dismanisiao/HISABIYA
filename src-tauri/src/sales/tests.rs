use super::*;
use crate::purchases::test_receipt;

fn invoice(n: u32, method: &str) -> Invoice {
    Invoice {
        request_id: format!("{n:036}"),
        date: "2025-02-01".into(),
        customer: 2,
        payment: method.into(),
        discount: "5".into(),
        vat: "10".into(),
        notes: "Test sale".into(),
        items: vec![
            Item {
                product: 1,
                quantity: 5,
                price: "150".into(),
            },
            Item {
                product: 2,
                quantity: 1,
                price: "20".into(),
            },
        ],
    }
}

#[test]
fn rounding_preserves_the_last_paisa() {
    assert_eq!(issue_cost(100, 3, 1), Some(33));
    assert_eq!(issue_cost(67, 2, 1), Some(34));
    assert_eq!(issue_cost(33, 1, 1), Some(33));
    assert_eq!(issue_cost(33, 1, 2), None);
    assert_eq!(issue_cost(0, 0, 1), None);
}

#[test]
fn purchase_sale_and_reconciliation() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("sales-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        sqlx::raw_sql("INSERT INTO contacts(business_id,name,customer,supplier,credit_paisa) VALUES (1,'Supplier',0,1,NULL),(1,'Buyer',1,0,77500);
        INSERT INTO products(business_id,sku,name,category,unit,reorder_level) VALUES (1,'A','Tea','','Box',1),(1,'B','Coffee','','Bag',1);")
        .execute(&pool).await.unwrap();
        test_receipt(&pool, "P1", "100").await.unwrap();
        test_receipt(&pool, "P2", "120").await.unwrap();

        // Only one posting survives repeated confirmation, including the audit trail.
        assert_eq!(post(&pool, invoice(1, "Credit")).await.unwrap(), 1);
        assert_eq!(post(&pool, invoice(1, "Credit")).await.unwrap(), 1);
        let invoices = history(&pool).await.unwrap();
        assert_eq!(invoices.len(), 1);
        let first = &invoices[0];
        assert_eq!(first.total, "77500");
        assert_eq!(first.cost, "56000");
        assert_eq!(first.profit, "20500");
        assert_eq!(first.lines.len(), 2);
        assert_eq!(
            crate::contacts::list(&pool).await.unwrap()[0].receivable,
            "77500"
        );

        // Checks that fail before writing, and one failure after the journal has been inserted.
        assert!(
            post(&pool, invoice(2, "Credit"))
                .await
                .unwrap_err()
                .contains("credit limit")
        );
        let mut over = invoice(3, "Cash");
        over.items[0].quantity = 16;
        assert!(post(&pool, over).await.unwrap_err().contains("available"));
        let mut early = invoice(4, "Bank");
        early.date = "2025-01-31".into();
        assert!(post(&pool, early).await.unwrap_err().contains("later"));
        assert!(test_receipt(&pool, "P3", "99").await.is_err());
        sqlx::query("CREATE TRIGGER fail_line BEFORE INSERT ON sale_items BEGIN SELECT RAISE(ABORT,'test'); END").execute(&pool).await.unwrap();
        assert!(post(&pool, invoice(5, "Cash")).await.is_err());
        sqlx::query("DROP TRIGGER fail_line")
            .execute(&pool)
            .await
            .unwrap();

        // Cash and bank use different accounts. Deplete both products exactly.
        let mut cash = invoice(6, "Cash");
        cash.vat = "0".into();
        assert_eq!(post(&pool, cash).await.unwrap(), 2);
        let mut bank = invoice(7, "Bank");
        bank.items.pop();
        bank.items[0].quantity = 10;
        assert_eq!(post(&pool, bank).await.unwrap(), 3);
        pool.close().await;
        let pool = crate::database::open(&path).await.unwrap();
        let balances:Vec<(String,i64)>=sqlx::query_as("SELECT a.code,sum(movement) FROM journal_lines l JOIN accounts a ON l.account_id=a.id GROUP BY a.code ORDER BY a.code").fetch_all(&pool).await.unwrap();
        assert_eq!(
            balances,
            vec![
                ("1000".into(), -145500),
                ("1010".into(), 150500),
                ("1100".into(), 77500),
                ("1200".into(), 0),
                ("2100".into(), -2000),
                ("4000".into(), -302500),
                ("5000".into(), 222000)
            ]
        );
        let totals:(i64,i64,i64)=sqlx::query_as("SELECT sum(quantity),sum(value_paisa),(SELECT count(*) FROM audit_events WHERE event='sale.posted') FROM stock_movements").fetch_one(&pool).await.unwrap();
        assert_eq!(totals, (0, 0, 8));
        assert_eq!(history(&pool).await.unwrap().len(), 3);
        assert_eq!(summary(&pool).await.unwrap().1, "77500");

        // Reconcile the actual purchase and invoice paths to the statement payload.
        let statements = crate::reports::sme::load(&pool, "", "2025-02-28", "", "")
            .await
            .unwrap();
        let report = serde_json::to_value(statements).unwrap();
        let current = &report["current"];
        assert_eq!(current["warnings"], serde_json::json!([]));
        for (code, expected) in [
            ("I01", "302500"),
            ("I02", "222000"),
            ("I13", "80500"),
            ("P06", "77500"),
            ("P21", "2000"),
            ("E09", "80500"),
            ("P10", "82500"),
            ("P24", "82500"),
            ("F21", "5000"),
        ] {
            assert_eq!(current["values"][code], expected, "{code}");
        }
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
