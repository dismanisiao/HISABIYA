import sqlite3
import unittest
from pathlib import Path


class StockMigration(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        scripts = sorted((Path(__file__).resolve().parents[1] / "migrations").glob("*.sql"))
        for script in scripts:
            if script.name.startswith("015_"):
                self.db.execute("INSERT INTO products(business_id,sku,name,category,unit,reorder_level) "
                                "VALUES(1,'A','Tea','','Box',1),(1,'B','Coffee','','Box',1)")
            self.db.executescript(script.read_text())

    def test_existing_products_share_base_unit(self):
        self.assertEqual(self.db.execute(
            "SELECT u.name,numerator,denominator FROM product_units r JOIN units u ON u.id=r.unit_id"
        ).fetchall(), [("Box", 1, 1)] * 2)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM product_units")
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_conversions_and_stock_value_must_match(self):
        self.db.execute("INSERT INTO units(name) VALUES('Pack')")
        self.db.execute("INSERT INTO product_units VALUES(1,2,6,1)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "conversion"):
            self.db.execute("INSERT INTO stock_change_items VALUES(1,1,1,2,2,11,500)")
        self.db.execute("INSERT INTO journal_postings VALUES(1,1,4,500),(1,1,6,-500)")
        self.db.execute("INSERT INTO journal_headers(id,business_id,posted_on,memo) "
                        "VALUES(1,1,'2025-01-01','Test')")
        self.db.execute("INSERT INTO stock_change_items VALUES(1,1,1,2,2,12,499)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "differ"):
            self.db.execute("INSERT INTO stock_changes VALUES(1,1,1,NULL,NULL,'Test',?,0,0)", ('a'*36,))
        self.db.rollback()
        self.assertEqual(self.db.execute("SELECT count(*) FROM stock_change_register").fetchone(), (0,))
