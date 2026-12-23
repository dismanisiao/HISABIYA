# Hisabiya project map

The desktop app records transactions locally. To trace an invoice, start with the sales form,
follow the sale through the Rust command, then look up the rows that affect stock and accounts.

| Question | Where to look |
| --- | --- |
| What can a business user do? | [Use cases](architecture/accounting/use-cases.svg) and [implementation status](architecture/accounting/progress.md) |
| Where does each input go? | [Context, process and posting DFDs](architecture/accounting/dfd/dfd.md) |
| Which keys join the tables? | [Schema 15 ER diagrams](architecture/accounting/schema-erd.md) |
| What does a single transaction do? | [Journal](architecture/accounting/journal.md), [sales](architecture/accounting/sales-flow.md), [purchases](architecture/accounting/purchase-flow.md) |
| How can I view diagrams without Mermaid? | [Data flow](architecture/accounting/data-flow.svg), [core ERD](architecture/accounting/accounting-erd.svg), [schema](architecture/accounting/schema.svg) |

## Follow a sale through the files

1. [Sales UI](../src/sales/) collects the invoice. [Workspace navigation](../src/workspace/Sidebar.tsx) lists the available screens.
2. [Tauri command registration](../src-tauri/src/lib.rs) connects the UI to [post_sale](../src-tauri/src/sales.rs).
3. [Sales tables](../src-tauri/migrations/008_sales.sql) retain the invoiced customer details and item costs. [Journal posting rules](../src-tauri/migrations/012_journal_lines.sql) connect the accounting entries to the ledger.
4. [Stock and balance views](../src-tauri/migrations/015_stock_changes.sql) incorporate returns. [Reports](../src-tauri/src/reports.rs) read accounting data for the trial balance.

## Reading the diagrams

Open the Markdown files on GitHub or in a Mermaid-enabled preview. The DFD arrows name the data moving between processes. The ERD lines describe relationships between stored rows. The [older conceptual model](architecture/accounting/ERD.md) and [target design](architecture/accounting/target-erd.md) are separate from the implemented schema.

The [database initializer](../src-tauri/src/database.rs) applies ordered [migrations](../src-tauri/migrations/) to the app-local SQLite file. When a migration changes a table, update its ER diagram and any affected data flows. Keep customer records and local database files out of the documentation.
