"""Verify upgrading a populated business database and mapping its ledger."""
import sqlite3
import unittest
from pathlib import Path

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


class ReportingTests(unittest.TestCase):
    def setUp(self):
        # Start with business data from the previous schema version.
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript((MIGRATIONS / "001_businesses.sql").read_text())
        self.db.execute("INSERT INTO businesses(name) VALUES ('A'), ('B')")
        self.db.executescript((MIGRATIONS / "002_reporting.sql").read_text())
        self.db.execute("INSERT INTO accounts(business_id, code, name, kind) VALUES (1,'101','Cash','asset')")

    def test_account_numbers_are_local_to_each_business(self):
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone(), (2,))
        insert = "INSERT INTO accounts(business_id, code, name, kind) VALUES (?,'101','Bank','asset')"
        self.db.execute(insert, (2,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(insert, (1,))

    def test_independent_reporting_formats(self):
        # Example internal line identifiers only, not official standard codes.
        insert = "INSERT INTO reporting_mappings VALUES (?, ?, 'financial_position', ?)"
        self.db.execute(insert, (1, "NFRS_SME_2017", "cash_and_equivalents"))
        self.db.execute(insert, (1, "internal", "cash_on_hand"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(insert, (1, "internal", "duplicate"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(insert, (99, "internal", "missing_account"))
        self.assertEqual(self.db.execute("SELECT name FROM accounts").fetchall(), [("Cash",)])
