"""Generate the physical ER diagram from an empty, in-memory installation."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(':memory:')
for sql in sorted((root/'src-tauri/migrations').glob('*.sql')):
    db.executescript(sql.read_text())
version = db.execute("PRAGMA user_version").fetchone()[0]
print(f"# HISABIYA physical schema {version}\n")
print("Generated with `python tools/schema.py`. Each arrow points to a referenced table. Labels show the referencing columns.\n")
print("```mermaid\nflowchart LR")
tables = [row[0] for row in db.execute(
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
for table in tables:
    print(f'  {table}["{table}"]')
for table in tables:
    keys = {}
    for key, _, parent, column, *_ in db.execute(f'PRAGMA foreign_key_list("{table}")'):
        keys.setdefault((key, parent), []).append(column)
    for (_, parent), columns in keys.items():
        print(f'  {table} -->|{", ".join(columns)}| {parent}')
print("```\n\n## Data dictionary\n")
for table in tables:
    print(f"### {table}\n\n| Column | Type | Primary key position |\n|---|---|---|")
    for _, name, kind, _, _, pk, hidden in db.execute(f'PRAGMA table_xinfo("{table}")'):
        print(f"| {name} | {kind}{' generated' if hidden else ''} | {pk or ''} |")
    print()
print("## Views\n")
for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='view' ORDER BY name"):
    db.execute(f'SELECT * FROM "{name}" LIMIT 0')
    print(f"- `{name}`")
