import sqlite3
import unittest
from pathlib import Path


class StarterMappings(unittest.TestCase):
    def test_upgrade_restores_missing_objects_and_preserves_custom_assignments(self):
        migrations = Path(__file__).resolve().parents[1] / "migrations"
        repair = migrations / "016_restore_starter_mappings.sql"
        for missing_view in (False, True):
            for missing_trigger in (False, True):
                with self.subTest(view=missing_view, trigger=missing_trigger):
                    db = sqlite3.connect(":memory:")
                    self.addCleanup(db.close)
                    db.execute("PRAGMA foreign_keys = ON")
                    for script in sorted(migrations.glob("*.sql")):
                        if script == repair:
                            break
                        db.executescript(script.read_text())
                    self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (15,))
                    if missing_trigger:
                        db.execute("DROP TRIGGER map_sme_starter_account")
                    if missing_view:
                        db.execute("DROP VIEW sme_starter_mappings")
                    db.execute("DELETE FROM reporting_mappings WHERE account_id IN "
                               "(SELECT id FROM accounts WHERE code='1000')")
                    db.execute("UPDATE reporting_mappings SET line_code='P06' WHERE account_id IN "
                               "(SELECT id FROM accounts WHERE code='1010')")
                    db.executescript(repair.read_text())
                    self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (16,))
                    db.execute("INSERT INTO accounts(business_id,code,name,kind) VALUES "
                               "(1,'2100','VAT payable','liability'),(1,'1300','Custom','asset')")
                    rows = db.execute(
                        "SELECT code,line_code FROM accounts LEFT JOIN reporting_mappings "
                        "ON accounts.id=account_id AND framework='NFRS_SME_2017' "
                        "WHERE code IN ('1000','1010','1300','2100') ORDER BY code"
                    ).fetchall()
                    self.assertEqual(rows, [('1000', 'P08'), ('1010', 'P06'),
                                            ('1300', None), ('2100', 'P21')])
                    self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
