"""Generate the clickable ER diagram without reading a user's database."""
import sqlite3
from html import escape
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
for script in sorted((root / "src-tauri/migrations").glob("*.sql")):
    db.executescript(script.read_text())

groups = [
    ("Organization", "#e4eff9", ["businesses fiscal_years owners", "capital_contributions audit_events expenses"]),
    ("Accounting", "#e1f2e9", ["accounts journal_headers journal_postings journal_entries"]),
    ("Inventory", "#fbf1d7", ["products units product_units", "warehouses inventory_movements", "stock_changes stock_change_items"]),
    ("Contacts and payments", "#e3f2f4", ["contacts payments payment_allocations"]),
    ("Sales and purchases", "#fae9e1", ["sales sale_items purchases purchase_items"]),
    ("Reporting", "#eee9fa", ["report_templates report_columns report_lines", "reporting_formulas reporting_mappings"]),
]
tables = {n for n, in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
assert tables == {n for _, _, bands in groups for band in bands for n in band.split()}
views = [n for n, in db.execute("SELECT name FROM sqlite_schema WHERE type='view' ORDER BY name")]
version = db.execute("PRAGMA user_version").fetchone()[0]
svg = []
add = svg.append


def rect(x, y, w, h, color, r=0):
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{color}"/>')


def text(x, y, s, size=15, color="#17334a", weight=400):
    add(f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}">{escape(str(s))}</text>')


def fields(name):
    return db.execute(f"PRAGMA table_xinfo({name})").fetchall()


def card(name, x, y, width):
    add(f'<g id="{name}">')
    rect(x, y, width, 39, "#175e95", 5)
    text(x+12, y+26, name.upper(), 18, "white", 700)
    refs = {}
    for _, _, target, key, dest, *_ in db.execute(f"PRAGMA foreign_key_list({name})"):
        refs.setdefault(key, set()).add((target, dest))
    for i, (_, key, kind, _, _, pk, hidden) in enumerate(fields(name)):
        top = y+39+31*i
        rect(x, top, width, 31, "#fff" if i%2 == 0 else "#f4f8fb")
        tags = [k for k, flag in [('PK', pk), ('FK', key in refs), ('G', hidden)] if flag]
        text(x+9, top+21, '/'.join(tags), 12, "#226958", 700)
        text(x+60, top+21, key, 14)
        text(x+209, top+21, kind, 12, "#547189")
        if key in refs:
            items = sorted(refs[key])
            target, dest = items[0]
            tip = ', '.join(f'{t}.{d}' for t,d in items)
            label = target if len(items)==1 else f'{len(items)} targets'
            add(f'<a xlink:href="#{target}"><title>{tip}</title>')
            text(x+281, top+21, '→ '+label, 13, '#175e95')
            add('</a>')
    add('</g>')


text(46, 59, 'HISABIYA   /   SQLite entity relationships', 34, weight=700)
text(46, 99, f'Schema {version}     •     {len(tables)} tables     •     {len(views)} views      |      PK   Primary key       FK   Foreign key       G   Generated column       →   Referenced table (hover for columns)', 19)
y = 130
for title, color, bands in groups:
    heights = [max(len(fields(n)) for n in band.split())*31+62 for band in bands]
    rect(30, y, 1900, sum(heights)+61, color, 18)
    text(57, y+39, title, 24, weight=700)
    y += 61
    for band, height in zip(bands, heights):
        names = band.split()
        width = 1860//len(names)
        for i, name in enumerate(names):
            card(name, 60+i*width, y, width-20)
        y += height
    y += 20
text(50, y+26, 'Read-only views', 22, weight=700)
for i, name in enumerate(views):
    text(50+380*(i%5), y+63+30*(i//5), name, 17)
y += 85+30*((len(views)+4)//5)
rect(30, y, 1900, 126, "#fff1da", 16)
text(55,y+34,"Planned extensions • outside the current schema",21,weight=700)
text(55,y+69,"Accounting    journal drafts, reversals and line notes",18)
text(55,y+101,"Settlement    refunds above outstanding credit          Audit    actor and change history",18)
out = root / "docs/architecture/accounting/schema.svg"
out.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1960" height="{y+160}" font-family="DejaVu Sans">\n'
               + f'<rect width="1960" height="{y+160}" fill="white"/>\n' + '\n'.join(svg) + '\n</svg>\n')
