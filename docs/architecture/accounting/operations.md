# Working with schema 18

Start from the combined branch `integration/database-work`. The individual branches are stacked. The intermediate fiscal branch used a temporary lock design that schema 18 replaces. Use the combined version for review.

See the [physical diagram and data dictionary](schema.md) and [SME calculations](reporting-formulas.md). Regenerate the diagram from the repository root with `python tools/schema.py > docs/architecture/accounting/schema.md`.

## Before starting the desktop app

The desktop app migrates its local file at startup. Older builds reject newer schemas. Keep a separate backup before opening an existing workspace. For the default Linux installation, run these commands from the repository root with the app closed. Select new names if the destinations exist.

```sh
books="${XDG_DATA_HOME:-$HOME/.local/share}/com.tauri.dev/hisabiya.sqlite3"
python tools/books.py check "$books"
python tools/books.py backup "$books" "$HOME/hisabiya-before-upgrade.sqlite3"
python tools/books.py restore "$HOME/hisabiya-before-upgrade.sqlite3" "$HOME/hisabiya-restored.sqlite3"
python tools/books.py check "$HOME/hisabiya-restored.sqlite3"
```

The tool reads trusted schema 16 or newer files. It verifies SQLite integrity, foreign keys, journal balances, originating documents, payment allocations, stock totals and VAT reversal limits. It refuses to overwrite files. Restore produces a verified separate file. To activate it, close HISABIYA, preserve the previous database and its SQLite sidecars together in a separate directory, then place the verified file at the original path. Never mix sidecars from different snapshots. Backups contain the full unencrypted books.

## Review workflow

- Under Inventory, expand a SKU and choose an adjustment, sales return, purchase return or unit. Each submission handles one product. Gains require the cost per base unit. A return uses the original document.
- Under NFRS, select dates and review the draft comparative statements. Manual adjustments are temporary and do not post to the ledger. Resolve reconciliation warnings before relying on the output.
- Settings shows monthly input and output VAT from accounts 1300 and 2100, including reversals. Amounts come from recorded transactions. The totals do not validate tax rates or prepare a tax return.
- Add fiscal years using inclusive dates. Owners can close an elapsed year or reopen it by typing the displayed end date. Reopening and posting into earlier periods can change subsequent openings. Cumulative income and expenses appear as accumulated earnings. No balancing entry is duplicated.
- Settings lists the latest 100 journal, account creation and fiscal status events from schema 18 onward. Query `book_events` for retained events and `posting_history` for historical voucher lines. Events do not identify the user or cover every metadata change.

## Optional Linux policy

An administrator can provide a root-managed `/etc/hisabiya/roles.json` mapping numeric Linux user IDs to roles. Restart the app after changes. Example configuration follows.

```json
{"1000":"owner","1001":"bookkeeper","1002":"viewer"}
```

Viewers can read reports and lists. Bookkeepers can also post and maintain products and contacts. Owners can also create accounts and manage fiscal years. With a policy present, unknown IDs and malformed policies deny application commands. Without a policy, or on other platforms, the app retains single-owner behavior. These checks govern Tauri commands. Each Linux account still has its own local file. Direct file access and startup migrations remain outside these checks.

## Verification

```sh
python -B -m unittest discover -s tools
(cd src-tauri && cargo test --offline)
npm run build
npm run lint
```

The query plan tests cover product purchase lookup, business journal lookup and recent events. Measure performance on a representative copy before drawing conclusions about production latency.
