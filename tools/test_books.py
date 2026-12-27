from pathlib import Path
import sqlite3
import tempfile
import unittest

from books import recover


class Books(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)/'books.db'
        self.db = db = sqlite3.connect(self.path)
        self.addCleanup(db.close)
        for migration in sorted((Path(__file__).resolve().parents[1]/'src-tauri/migrations').glob('*.sql')):
            db.executescript(migration.read_text())
        db.execute("INSERT INTO businesses(name) VALUES('Test')")
        db.commit()

    def test_roundtrip(self):
        copy = self.path.with_suffix('.backup')
        restored = self.path.with_suffix('.restored')
        recover(self.path, copy)
        recover(copy, restored)
        with self.assertRaises(FileExistsError):
            recover(copy, self.path)
        self.db.execute("ATTACH ? AS restored", (str(restored),))
        self.assertEqual(self.db.execute("SELECT name FROM restored.businesses WHERE name='Test'").fetchone(), ('Test',))

    def test_invalid(self):
        self.db.execute("DROP TRIGGER check_journal_balance")
        self.db.execute("INSERT INTO journal_headers(business_id,posted_on,memo) VALUES(1,'2026-03-01','bad')")
        self.db.commit()
        with self.assertRaises(ValueError):
            recover(self.path)

    def test_close(self):
        db = self.db
        post = """INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
                  SELECT d.business_id,?,'Capital',d.id,c.id,12345
                  FROM accounts d JOIN accounts c USING(business_id)
                  WHERE d.code='1000' AND c.code='3000'"""
        db.execute(post, ('2020-01-01',))
        db.executescript("""
            INSERT INTO fiscal_years(business_id,label,start_date,end_date)
            VALUES(1,'A','2020-01-01','2020-12-31'),(1,'B','2021-01-01','2021-12-31');
            UPDATE fiscal_years SET status='closed' WHERE label='A';
        """)
        with self.assertRaisesRegex(sqlite3.IntegrityError,'Fiscal year is closed'):
            db.execute(post, ('2020-12-31',))
        db.execute(post, ('2021-01-01',))
        self.assertEqual(db.execute("""SELECT sum(signed_paisa),max(signed_paisa)
            FROM opening_balances WHERE year_id=(SELECT id FROM fiscal_years WHERE label='B')""").fetchone(), (0,12345))
        self.assertEqual(db.execute('SELECT count(*) FROM posting_history').fetchone(),(4,))
        db.execute("UPDATE fiscal_years SET status='open' WHERE label='A'")
        db.execute(post, ('2020-12-31',))
        self.assertEqual(db.execute("SELECT count(*) FROM book_events WHERE event LIKE 'year.%'").fetchone(),(2,))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("DELETE FROM book_events")

    def test_vat_and_posting_integrity(self):
        db = self.db
        db.executescript("""
          INSERT INTO accounts(business_id,code,name,kind) VALUES(1,'2100','VAT payable','liability');
          INSERT INTO journal_entries(business_id,posted_on,memo,debit_id,credit_id,paisa)
          SELECT 1,'2020-01-01','VAT',a.id,b.id,101 FROM accounts a JOIN accounts b USING(business_id)
          WHERE a.code='1000' AND b.code='2100';
        """)
        self.assertEqual(db.execute('SELECT input_paisa,output_paisa FROM vat_activity').fetchone(), (0,101))
        recover(self.path)
        db.executescript("DROP TRIGGER immutable_posting; UPDATE journal_postings SET movement=movement*2;")
        with self.assertRaisesRegex(ValueError,'Source posting mismatch'):
            recover(self.path)

    def test_query_plans(self):
        for table, predicate, index in [
            ('purchase_items','product_id=1','purchases_by_product'),
            ('journal_postings','business_id=1 AND entry_id=1','postings_by_business_entry'),
            ('book_events','business_id=1 ORDER BY id DESC LIMIT 100','events_by_business')
        ]:
            plan = self.db.execute(f'EXPLAIN QUERY PLAN SELECT * FROM {table} WHERE {predicate}').fetchall()
            self.assertIn(index, str(plan))
