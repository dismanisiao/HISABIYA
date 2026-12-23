# Posting a journal in schema 12

In Transactions, choose Manual entry. Enter a date and description, choose each
account once, and add as many lines as needed. For example, debit Rent by NPR
10.01 and Utilities by NPR 4.99, then credit Cash by NPR 10 and Bank by NPR 5.
Both sides total NPR 15. Posting is permanent.

```mermaid
erDiagram
    businesses ||--o{ journal_headers : owns
    journal_entries o|--|| journal_headers : supplies
    journal_headers ||--|{ journal_postings : contains
    accounts ||--o{ journal_postings : receives
    journal_headers {
        INTEGER id PK
        INTEGER business_id FK
        TEXT posted_on
        TEXT memo
        TEXT created_at
        INTEGER source_id FK
    }
    journal_postings {
        INTEGER entry_id PK,FK
        INTEGER account_id PK,FK
        INTEGER business_id FK
        INTEGER movement
    }
```

Manual entries write signed integer paisa to journal_postings inside a single
write transaction. Debits are positive. Credits are negative. A deferred foreign
key requires a header by commit. Inserting the header verifies the lines sum to
zero and seals them against further changes.

Document modules still insert a debit and credit into journal_entries. A trigger
posts both lines in the same transaction. Join documents through
journal_headers.source_id. Only pre-upgrade entries are guaranteed to have
matching header and source IDs. Reports join journal_lines.entry_id to
journal_headers.id. Counting both source records and journal lines would double
count document activity.

## Upgrades

Close all instances and back up the database before first launch. Schema 12
copies existing journal records and their lines in one transaction. Older builds
reject schema 12. Use a separate data directory when switching branches.
Never lower PRAGMA user_version to make an older build open an upgraded file.

## Browsing schema 13

In DB Browser for SQLite, select Browse Data and choose a view.

- `journal_register` lists one line per account with the newest dates first.
- `trial_balance` lists each account's all-time net debit or credit by business,
  including accounts with zero balances. Use the app for date-specific reports.

Amounts in the NPR display columns are formatted text. Use signed_paisa for
exact sums. Voucher numbers such as JV-000001 derive from immutable journal
IDs across the database and do not reset annually. A document may generate
multiple journals. Its own invoice number remains independent. Manual entries
can include a separate external reference of up to 60 characters.
