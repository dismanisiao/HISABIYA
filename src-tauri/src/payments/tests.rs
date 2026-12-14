use super::*;
use crate::{contacts, purchases, sales};
use serde_json::json;

fn request(n: u32, receipt: bool, amounts: &[(i64, &str)]) -> Payment {
    Payment {
        request_id: format!("{n:036}"),
        direction: if receipt { "receipt" } else { "payment" }.into(),
        contact: if receipt { 2 } else { 1 },
        method: if receipt { "Cash" } else { "Bank" }.into(),
        date: "2025-02-01".into(),
        reference: "Test".into(),
        allocations: amounts
            .iter()
            .map(|(document, amount)| Allocation {
                document: *document,
                amount: (*amount).into(),
            })
            .collect(),
    }
}

#[test]
fn settle_multiple_documents() {
    tauri::async_runtime::block_on(async {
        let path = std::env::temp_dir().join(format!("payment-test-{}", std::process::id()));
        std::fs::create_dir(&path).unwrap();
        let pool = crate::database::open(&path).await.unwrap();
        sqlx::raw_sql("INSERT INTO contacts(business_id,name,customer,supplier,credit_paisa) VALUES (1,'Vendor',0,1,NULL),(1,'Buyer',1,0,20000);
      INSERT INTO products(business_id,sku,name,category,unit,reorder_level) VALUES(1,'A','Tea','','Box',0);")
      .execute(&pool).await.unwrap();
        let invoice = |id: u32| {
            serde_json::from_value(json!({
      "customer":2,"date":"2025-01-15","payment":"Credit","notes":"","request_id":format!("{id:036}"),
      "discount":"0","vat":"5","items":[{"product":1,"quantity":1,"price":"95"}]
    })).unwrap()
        };
        for n in 1..=2 {
            let bill=serde_json::from_value(json!({
          "supplier":1,"reference":format!("B{n}"),"date":"2025-01-15","payment":"Credit","notes":"","vat":"0",
          "items":[{"product":1,"quantity":10,"cost":"10"}]
        })).unwrap();
            purchases::post(&pool, bill).await.unwrap();
            sales::post(&pool, invoice(n)).await.unwrap();
        }
        assert!(sales::post(&pool, invoice(3)).await.is_err());
        assert_eq!(register(&pool).await.unwrap().documents.len(), 4);
        for lines in [
            vec![(1, "100.01")],
            vec![(1, "2"), (1, "3")],
            vec![(1, "-1")],
            vec![(1, "1.001")],
        ] {
            assert!(post(&pool, request(1, true, &lines)).await.is_err());
        }
        let mut early = request(1, true, &[(1, "25")]);
        early.date = "2025-01-01".into();
        assert!(post(&pool, early).await.is_err());
        let mut wrong = request(1, true, &[(1, "25")]);
        wrong.contact = 1;
        assert!(post(&pool, wrong).await.is_err());

        // One receipt closes the first invoice and partially pays the second.
        let split = || request(1, true, &[(1, "100"), (2, "25.25")]);
        assert_eq!(post(&pool, split()).await.unwrap(), 1);
        assert_eq!(post(&pool, split()).await.unwrap(), 1);
        assert!(post(&pool, request(2, true, &[(2, "75")])).await.is_err());
        post(&pool, request(2, false, &[(1, "55.55")]))
            .await
            .unwrap();
        let people = contacts::list(&pool).await.unwrap();
        assert_eq!(people[0].receivable, "7475");
        assert_eq!(people[1].payable, "14445");
        let ledger = register(&pool).await.unwrap();
        assert_eq!(ledger.history.len(), 2);
        assert_eq!(ledger.history[1].lines.len(), 2);

        // Simulate a late failure. Neither a journal nor a partial settlement may survive.
        sqlx::query("CREATE TRIGGER fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'test'); END")
      .execute(&pool).await.unwrap();
        assert!(
            post(&pool, request(3, true, &[(2, "74.75")]))
                .await
                .is_err()
        );
        sqlx::query("DROP TRIGGER fail")
            .execute(&pool)
            .await
            .unwrap();
        post(&pool, request(3, true, &[(2, "74.75")]))
            .await
            .unwrap();
        post(&pool, request(4, false, &[(1, "44.45"), (2, "100")]))
            .await
            .unwrap();
        pool.close().await;
        let pool = crate::database::open(&path).await.unwrap();
        let settled = register(&pool).await.unwrap();
        assert_eq!(settled.history.len(), 4);
        assert!(settled.documents.is_empty());
        let balances:Vec<(String,i64)>=sqlx::query_as("SELECT code,sum(movement) FROM journal_lines JOIN accounts ON accounts.id=account_id GROUP BY code ORDER BY code").fetch_all(&pool).await.unwrap();
        assert_eq!(
            balances,
            vec![
                ("1000".into(), 20000),
                ("1010".into(), -20000),
                ("1100".into(), 0),
                ("1200".into(), 18000),
                ("2000".into(), 0),
                ("2100".into(), -1000),
                ("4000".into(), -19000),
                ("5000".into(), 2000)
            ]
        );
        // Settled invoices release credit capacity for the next sale.
        sales::post(&pool, invoice(3)).await.unwrap();
        pool.close().await;
        std::fs::remove_dir_all(path).unwrap();
    })
}
