# Hisabiya data flow diagrams

[Project map](../../project-overview.md) · [ER diagrams](schema-erd.md) · [SVG overview](data-flow.svg)

These diagrams follow schema 15. Rectangles represent people, rounded boxes represent processes and cylinders represent groups of SQLite tables. Arrow labels identify the information exchanged.

![Accounting data flow overview](data-flow.svg)

## Level 0 — System context

A business user enters records and requests reports. Customers and suppliers supply document details through the operator. The desktop app has no direct connection to their systems.

![Level 0 — System context](figures/dfd-01.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
flowchart LR
    U[Business user] -->|Business details, invoices, bills and payments| H([0. Hisabiya desktop])
    U -->|Journal lines, stock details and report requests| H
    H -->|Validation errors, vouchers and document history| U
    H -->|Stock levels, open balances and trial balance| U
```

</details>

## Level 1 — Local processes and stores

The React interface sends commands through Tauri. Rust services and SQLite constraints validate changes. D1 through D5 are logical groups inside one local database.

![Level 1 — Local processes and stores](figures/dfd-02.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
flowchart TB
    U[Business user]
    M([1. Maintain business records])
    T([2. Record purchases and sales])
    P([3. Apply payments])
    J([4. Post accounting entries])
    R([5. Read registers and reports])
    D1[(D1 Business, accounts and contacts)]
    D2[(D2 Products, warehouses and stock changes)]
    D3[(D3 Invoices, bills and items)]
    D4[(D4 Payments and allocations)]
    D5[(D5 Journals, expenses and audit events)]
    U -->|Account, contact and product details| M
    M -->|Accounts and contacts| D1
    M -->|Products and opening quantities| D2
    M -->|Opening value| J
    U -->|Invoice or bill| T
    D1 -->|Customer or supplier| T
    D2 -->|Product and warehouse data| T
    D3 -->|Previous receipts and issues| T
    T -->|Document and line items| D3
    T -->|Goods, revenue, tax and cost entries| J
    U -->|Receipt or supplier payment| P
    D3 -->|Credit documents| P
    D2 -->|Returns| P
    D4 -->|Prior allocations| P
    P -->|Payment and applied amounts| D4
    P -->|Settlement entry| J
    U -->|Manual journal or expense| J
    D1 -->|Account rules and fiscal periods| J
    J -->|Balanced lines, voucher and applicable events| D5
    J -->|Posting result or error| U
    U -->|Report selection| R
    D1 -->|Account and contact names| R
    D2 -->|Stock adjustments| R
    D3 -->|Trade history and quantities| R
    D4 -->|Settled amounts| R
    D5 -->|Dated postings| R
    R -->|Registers, balances and stock levels| U
```

</details>

A sale or purchase affects stock through its item rows. The stock view combines those rows with opening movements and adjustments. Counting the document lines again as separate movements would double the quantity.

## Level 2 — Process 4, journal posting

![Level 2 — Process 4, journal posting](figures/dfd-03.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
flowchart LR
    U[Business user] -->|Date, memo and manual lines| V([4.1 Validate input])
    S([Document or expense service]) -->|Debit, credit and amount| V
    A[(Accounts and fiscal years)] -->|Eligibility and period status| V
    V -->|Invalid input| U
    V -->|Two-account source| E[(journal_entries)]
    E -->|Source data via trigger| L([4.2 Create signed postings])
    V -->|Manual lines| L
    L -->|Account and signed paisa| D[(journal_postings)]
    D -->|Line count and sum| B([4.3 Check balance and seal voucher])
    L -->|Date, memo and reference| B
    B -->|Accepted header| H[(journal_headers)]
    B -->|Failed checks| U
    H -->|Voucher number| U
```

</details>

The posting lines and header share a transaction. The header requires at least two lines whose signed movements sum to zero. A failed transaction rolls back. The voucher is derived from the header ID. Document services can also write audit events for supported operations.

## Reading a voucher

For a transfer of Rs. 100 from Bank to Cash, the Cash posting holds +10,000 paisa and Bank holds −10,000. The register displays two lines with the same voucher. The trial balance aggregates each account separately.

| Question | Source |
| --- | --- |
| When did it affect the books? | `journal_headers.posted_on` |
| When was it entered? | `journal_headers.created_at` |
| Which account changed? | `journal_postings.account_id` joined to `accounts.id` |
| Who entered it? | Schema 15 has no author field. The current computer user cannot establish historical authorship. |

The standalone Records viewer reads SQLite separately. The diagrams cover the desktop project. Stock corrections and returns have backend commands, with desktop forms still pending at this [checkpoint](progress.md). AI and completed NFRS workflows are outside the current flow.
