"""Check the first migration against a fresh in-memory SQLite database."""

import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).resolve().parents[1] / "migrations/001_businesses.sql"


class BusinessSchemaTests(unittest.TestCase):
    def setUp(self):
        # Isolate every case from real company data.
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(MIGRATION.read_text())
        self.db.execute("INSERT INTO businesses (name) VALUES ('Shop A'), ('Shop B')")

    def add_year(self, business, label, start, end):
        self.db.execute(
            "INSERT INTO fiscal_years (business_id, label, start_date, end_date) "
            "VALUES (?, ?, ?, ?)", (business, label, start, end)
        )

    def test_business_defaults_and_constraints(self):
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone(), (1,))
        self.assertEqual(self.db.execute("SELECT currency FROM businesses").fetchone(), ("NPR",))
        for name, currency in [("  ", "NPR"), ("Shop", "12!")]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("INSERT INTO businesses (name, currency) VALUES (?, ?)", (name, currency))

    def test_business_reference(self):
        # Neither creation nor deletion may leave an orphaned year.
        with self.assertRaises(sqlite3.IntegrityError):
            self.add_year(3, "A", "2025-01-01", "2025-12-31")
        self.add_year(1, "A", "2025-01-01", "2025-12-31")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM businesses WHERE id = 1")

    def test_invalid_dates(self):
        for start in ["invalid", "2025-02-29", "2025-12-31", "2026-01-01"]:
            with self.subTest(start=start), self.assertRaises(sqlite3.IntegrityError):
                self.add_year(1, "A", start, "2025-12-31")

    def test_business_boundaries(self):
        # Two shops can use identical dates. Consecutive periods may be adjacent.
        for business in (1, 2):
            self.add_year(business, "A", "2024-02-29", "2025-02-28")
        self.add_year(1, "B", "2025-03-01", "2026-02-28")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "overlap"):
            self.add_year(1, "C", "2026-02-28", "2027-02-28")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "overlap"):
            self.db.execute("UPDATE fiscal_years SET start_date = '2025-02-28' WHERE label = 'B'")
        # An edit that only intersects the original row is valid.
        self.db.execute("UPDATE fiscal_years SET start_date = '2025-03-02' WHERE label = 'B'")


if __name__ == "__main__":
    unittest.main()
