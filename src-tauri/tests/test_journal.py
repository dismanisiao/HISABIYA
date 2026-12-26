"""Exercise SQLite constraints independently of the Tauri command."""
import sqlite3
import unittest
from pathlib import Path


class JournalTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        for migration in sorted((Path(__file__).resolve().parents[1] / "migrations").glob("*.sql")):
            self.db.executescript(migration.read_text())

    def test_unbalanced_postings_cannot_be_sealed_or_committed(self):
        self.db.execute("INSERT INTO journal_postings VALUES(1,1,1,100),(1,1,2,-99)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "must balance"):
            self.db.execute("INSERT INTO journal_headers(id,business_id,posted_on,memo) VALUES(1,1,'2026-01-01','Bad')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.commit()
        self.db.rollback()
        self.assertEqual(self.db.execute("SELECT count(*) FROM journal_lines").fetchone(), (0,))

    def test_other_business_account_rejected(self):
        self.db.execute("INSERT INTO businesses(name) VALUES('Other')")
        self.db.execute("INSERT INTO accounts(id,business_id,code,name,kind) VALUES(99,2,'1000','Cash','asset')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO journal_postings VALUES(1,1,99,100)")

    def test_voucher_register_and_net_trial_balance(self):
        for date, debit, credit, paisa in [
            ("2026-01-02", 1, 2, 12345),
            ("2026-01-01", 2, 1, 345),
        ]:
            self.db.execute(
                "INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa) "
                "VALUES(1,?,'Transfer',?,?,?)", (date, debit, credit, paisa)
            )
        self.assertEqual(self.db.execute(
            "SELECT voucher,account,debit_npr,credit_npr FROM journal_register"
        ).fetchall(), [
            ("JV-000001", "Cash", "123.45", None),
            ("JV-000001", "Bank", None, "123.45"),
            ("JV-000002", "Bank", "3.45", None),
            ("JV-000002", "Cash", None, "3.45"),
        ])
        self.assertEqual(self.db.execute(
            "SELECT account,debit_npr,credit_npr FROM trial_balance WHERE signed_paisa<>0"
        ).fetchall(), [("Cash", "120.00", None), ("Bank", None, "120.00")])
        self.assertEqual(self.db.execute(
            "SELECT sum(signed_paisa) FROM trial_balance"
        ).fetchone(), (0,))

    def test_owner_capital_links_only_valid_business_journals(self):
        self.db.execute("INSERT INTO businesses(name) VALUES('Second')")
        self.db.execute("INSERT INTO owners(business_id,name) VALUES(1,'A'),(2,'B')")
        self.db.execute("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa) "
                        "VALUES(1,'2026-01-01','Capital',1,6,12345),(1,'2026-01-02','Transfer',1,2,45)")
        for owner, entry in [(2, 1), (1, 2)]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("INSERT INTO capital_contributions VALUES(1,1,?,?)", (owner, entry))
        self.db.execute("INSERT INTO capital_contributions VALUES(1,1,1,1)")
        self.assertEqual(self.db.execute(
            "SELECT owner,amount_paisa,method,voucher FROM capital_register"
        ).fetchone(), ("A", 12345, "Cash", "JV-000001"))

    def test_period_and_account_controls(self):
        self.db.execute("INSERT INTO fiscal_years(business_id,label,start_date,end_date,status) "
                        "VALUES(1,'2025','2025-01-01','2025-12-31','closed')")
        self.db.execute("UPDATE accounts SET parent_account_id=1 WHERE id=2")
        for sql in ["UPDATE accounts SET parent_account_id=2 WHERE id=1",
                    "UPDATE accounts SET parent_account_id=1 WHERE id=6",
                    "DELETE FROM fiscal_years"]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(sql)
        insert = ("INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa) "
                  "VALUES(1,?,'Transfer',1,2,101)")
        for date in ["2025-01-01", "2025-12-31"]:
            with self.assertRaisesRegex(sqlite3.IntegrityError, "closed"):
                self.db.execute(insert, (date,))
        self.db.execute(insert, ("2026-01-01",))
        self.db.execute("UPDATE accounts SET is_active=0 WHERE id=2")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "inactive"):
            self.db.execute(insert, ("2026-01-02",))
        self.assertEqual(self.db.execute("SELECT count(*) FROM journal_headers").fetchone(), (1,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM journal_entries").fetchone(), (1,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM journal_postings").fetchone(), (2,))
