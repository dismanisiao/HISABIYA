# Hisabiya database checkpoint

Branch `feature/database-foundation` uses SQLite schema 15 with 29 tables and 15 views.

## Diagrams

- [Editable data flow diagrams](dfd/dfd.md) and [schema 15 ER diagrams](schema-erd.md)

- [Accounting data flow](data-flow.svg) follows posting and reporting. The business user appears three times for readability.
- [Core accounting relationships](accounting-erd.svg) and [all schema fields](schema.svg)
- [Desktop use cases](use-cases.svg)
- [Database design and posting rules](target-erd.md)

## Implemented

- Multi-line manual journal form, exact paisa checks, automatic voucher numbers and optional references.
- Database controls for account groups, inactive accounts, owner capital and closed fiscal periods.
- Backend commands for product units, stock adjustments and sales and purchase returns. The register and trial balance include posted changes.

## Resume here

Start with desktop screens for alternate units and stock adjustments, then wire return forms to the existing commands. Verify desktop behavior with a separate test database. Credit returns above the outstanding amount still need a refund workflow. Review the price variance treatment on purchase returns before live use.

Draft journals, reversals and fuller audit history remain open. AI and NFRS integration are paused.

## Verification

From the repository root, run these checks.

```sh
cargo test --offline --manifest-path src-tauri/Cargo.toml
python -B -m unittest discover -s src-tauri/tests
npm run lint
npm run build
```

To try this branch without upgrading the default database, use a separate data directory.

```sh
XDG_DATA_HOME="$HOME/.local/share/hisabiya-schema15-dev" npm run tauri dev
```

Older builds reject newer schemas. Keep real database files outside Git.
