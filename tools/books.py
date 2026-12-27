"""Offline SQLite verification and recovery. Use trusted HISABIYA files only."""
import argparse
import os
from pathlib import Path
import sqlite3
from contextlib import closing


def verify(db):
    if db.execute("PRAGMA user_version").fetchone()[0] < 16:
        raise ValueError("Expected HISABIYA schema 16 or later")
    if db.execute("PRAGMA integrity_check").fetchall() != [('ok',)]:
        raise ValueError("SQLite integrity check failed")
    if db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Broken foreign key")
    bad = db.execute("""
        SELECT h.voucher FROM journal_headers h LEFT JOIN journal_postings p
        ON h.id=p.entry_id AND h.business_id=p.business_id
        GROUP BY h.id HAVING count(p.entry_id)<2 OR sum(p.movement)<>0 LIMIT 1
    """).fetchone()
    if bad:
        raise ValueError(f"Unbalanced voucher {bad[0]}")
    if db.execute("""SELECT id FROM journal_entries EXCEPT
                     SELECT source_id FROM journal_headers""").fetchone():
        raise ValueError("Missing journal header")
    checks = {
        "Source posting mismatch": """
          SELECT j.id FROM journal_entries j JOIN journal_headers h ON h.source_id=j.id
          LEFT JOIN journal_postings p ON p.entry_id=h.id
          GROUP BY j.id HAVING j.business_id<>h.business_id OR j.posted_on<>h.posted_on
          OR count(*)<>2 OR sum(p.account_id=j.debit_id AND p.movement=j.paisa)<>1
          OR sum(p.account_id=j.credit_id AND p.movement=-j.paisa)<>1""",
        "Sale amount or cost mismatch": """
          SELECT s.id FROM sale_register s LEFT JOIN sale_items i ON i.sale_id=s.id
          GROUP BY s.id HAVING sum(i.quantity*i.price) IS NOT s.revenue+s.discount
          OR sum(i.cost) IS NOT s.cost""",
        "Purchase amount mismatch": """
          SELECT p.id FROM purchase_register p LEFT JOIN purchase_items i ON i.purchase_id=p.id
          GROUP BY p.id HAVING sum(i.quantity*i.unit_paisa) IS NOT p.goods""",
        "Payment allocation mismatch": """
          SELECT p.id FROM payments p JOIN journal_entries j ON j.id=p.entry_id
          LEFT JOIN payment_allocations a ON a.payment_id=p.id
          GROUP BY p.id HAVING sum(a.paisa) IS NOT j.paisa""",
        "Overallocated sale": "SELECT id FROM sale_balances WHERE due<0",
        "Overallocated purchase": "SELECT id FROM purchase_balances WHERE due<0",
        "Invalid stock balance": """
          SELECT product_id FROM stock_movements GROUP BY product_id,warehouse_id
          HAVING sum(quantity)<0 OR sum(value_paisa)<0
          OR (sum(quantity)=0 AND sum(value_paisa)<>0)""",
        "VAT reversal exceeds invoice": """
          SELECT c.sale_id FROM stock_changes c JOIN sale_register s ON c.sale_id=s.id
          GROUP BY c.sale_id HAVING sum(c.vat)>s.vat
          UNION ALL SELECT c.purchase_id FROM stock_changes c JOIN purchase_register p
          ON c.purchase_id=p.id GROUP BY c.purchase_id HAVING sum(c.vat)>p.vat""",
    }
    for description, query in checks.items():
        problem = db.execute(query+" LIMIT 1").fetchone()
        if problem:
            raise ValueError(f"{description} at record {problem[0]}")


def recover(source, target=None):
    with closing(sqlite3.connect(source.resolve().as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        verify(db)
        if target is None:
            return
        if any(Path(str(target)+ext).exists() for ext in ('-wal','-shm','-journal')):
            raise ValueError("Destination has SQLite sidecar files")
        os.close(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        try:
            with closing(sqlite3.connect(target)) as copy:
                db.backup(copy)
                verify(copy)
        except BaseException:
            target.unlink()
            raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='operation', required=True)
    for name in ('check','backup','restore'):
        sub = commands.add_parser(name)
        sub.add_argument('source', type=Path)
        if name != 'check':
            sub.add_argument('target', type=Path, help='New file only')
    args = parser.parse_args()
    recover(args.source, getattr(args, 'target', None))
    print('Verified', getattr(args, 'target', args.source))
