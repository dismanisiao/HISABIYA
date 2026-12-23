# Hisabiya entity relationship diagrams

[Project map](../../project-overview.md) · [Data flows](dfd/dfd.md) · [Schema SVG](schema.svg) · [SQL migrations](../../../src-tauri/migrations/)

Schema 15 has 29 tables and 15 views. Each diagram expands one group of tables. Boxes without fields refer to tables expanded elsewhere. Relationship labels give the child columns in foreign key order.

Read from the parent on the left to the child on the right. `||` means exactly one, `o|` zero or one, `o{` zero or many. A dashed line means at least one foreign key column falls outside the child primary key. PK and FK mark primary and foreign key columns. Multiple PK fields form one key. The diagrams show declared keys. Triggers can impose stricter rules.

1. [Business and ownership](#business-and-ownership)
2. [Journals and expenses](#journals-and-expenses)
3. [Invoices and bills](#invoices-and-bills)
4. [Payments and settlement](#payments-and-settlement)
5. [Inventory and units](#inventory-and-units)
6. [Corrections and returns](#corrections-and-returns)
7. [Reporting definitions](#reporting-definitions)

![Core accounting relationships](accounting-erd.svg)

## Business and ownership

An account can have a parent account. An owner is a capital contributor. The linked journal supplies the date and value of a contribution. Ownership does not identify the operator who entered a transaction.

![Business and ownership](figures/schema-erd-01.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    businesses {
        integer id PK
        text name
        text currency
        text created_at
        text pan_vat_no "optional"
    }
    fiscal_years {
        integer id PK
        integer business_id FK
        text label
        text start_date
        text end_date
        text created_at
        text status
    }
    accounts {
        integer id PK
        integer business_id FK
        text code
        text name
        text kind
        integer parent_account_id FK "optional"
        integer is_active
    }
    owners {
        integer id PK
        integer business_id FK
        text name
    }
    capital_contributions {
        integer id PK
        integer business_id FK
        integer owner_id FK
        integer journal_entry_id FK
    }
    contacts {
        integer id PK
        integer business_id FK
        text name
        text phone
        text email
        text address
        text tax_number "optional"
        integer customer
        integer supplier
        integer credit_paisa "optional"
        text terms
        text created_at
    }
    businesses ||..o{ fiscal_years : "business_id"
    businesses ||..o{ accounts : "business_id"
    accounts |o..o{ accounts : "parent_account_id"
    businesses ||..o{ owners : "business_id"
    owners ||..o{ capital_contributions : "business_id, owner_id"
    journal_headers ||..o| capital_contributions : "business_id, journal_entry_id"
    businesses ||..o{ contacts : "business_id"
```

</details>

## Journals and expenses

A two-account source produces a header through a trigger. Manual multi-line journals can have no source. Join the source through `source_id`, since the header and source have independent IDs. A posted header requires at least two postings. The composite posting key allows each account once per voucher.

![Journals and expenses](figures/schema-erd-02.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    journal_entries {
        integer id PK
        integer business_id FK
        text posted_on
        text memo
        integer debit_id FK
        integer credit_id FK
        integer paisa
        text created_at
    }
    journal_headers {
        integer id PK
        integer business_id FK
        text posted_on
        text memo
        text created_at
        integer source_id FK "optional"
        text voucher "generated"
        text reference "optional"
    }
    journal_postings {
        integer business_id FK
        integer entry_id PK, FK
        integer account_id PK, FK
        integer movement
    }
    expenses {
        integer id PK
        integer entry_id FK
    }
    audit_events {
        integer id PK
        text event
        integer entry_id FK
        text created_at
    }
    accounts ||..o{ journal_entries : "business_id, debit_id"
    accounts ||..o{ journal_entries : "business_id, credit_id"
    businesses ||..o{ journal_headers : "business_id"
    journal_entries |o..o| journal_headers : "business_id, source_id"
    accounts ||..o{ journal_postings : "business_id, account_id"
    journal_headers ||..o{ journal_postings : "business_id, entry_id"
    journal_entries ||..o| expenses : "entry_id"
    journal_entries ||..o{ audit_events : "entry_id"
```

</details>

## Invoices and bills

Sales retain the invoiced customer details and the cost of each item. Revenue and cost use separate entries. VAT links are optional. Purchase items supply quantities and unit prices. A purchase reference is unique within a business and supplier.

![Invoices and bills](figures/schema-erd-03.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    sales {
        integer id PK
        text request_id
        integer business_id FK
        integer customer_id FK
        text customer_name
        text address
        text tax_number
        integer warehouse_id FK
        text payment
        text notes
        integer discount
        integer revenue_entry FK
        integer vat_entry FK "optional"
        integer cost_entry FK
    }
    sale_items {
        integer business_id FK
        integer sale_id PK, FK
        integer product_id PK, FK
        text product_name
        text unit
        integer quantity
        integer price
        integer cost
    }
    purchases {
        integer id PK
        integer business_id FK
        integer supplier_id FK
        text reference
        text payment
        text notes
        integer entry_id FK
        integer vat_entry FK "optional"
        integer warehouse_id FK
    }
    purchase_items {
        integer business_id FK
        integer purchase_id PK, FK
        integer product_id PK, FK
        integer quantity
        integer unit_paisa
    }
    businesses ||..o{ sales : "business_id"
    contacts ||..o{ sales : "business_id, customer_id"
    warehouses ||..o{ sales : "business_id, warehouse_id"
    journal_entries ||..o| sales : "business_id, revenue_entry"
    journal_entries |o..o| sales : "business_id, vat_entry"
    journal_entries ||..o| sales : "business_id, cost_entry"
    sales ||..o{ sale_items : "business_id, sale_id"
    products ||..o{ sale_items : "business_id, product_id"
    businesses ||..o{ purchases : "business_id"
    warehouses ||..o{ purchases : "business_id, warehouse_id"
    contacts ||..o{ purchases : "business_id, supplier_id"
    journal_entries ||..o| purchases : "business_id, entry_id"
    journal_entries |o..o| purchases : "business_id, vat_entry"
    purchases ||..o{ purchase_items : "business_id, purchase_id"
    products ||..o{ purchase_items : "business_id, product_id"
```

</details>

## Payments and settlement

A payment belongs to one contact. Each allocation points to exactly one sale or purchase. The two optional document links are mutually exclusive. A payment can cover multiple documents and a document can receive several payments.

![Payments and settlement](figures/schema-erd-04.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    payments {
        integer id PK
        integer business_id FK
        integer contact_id FK
        text direction
        text method
        text reference
        text request_id
        integer entry_id FK
    }
    payment_allocations {
        integer business_id FK
        integer payment_id FK
        integer sale_id FK "optional"
        integer purchase_id FK "optional"
        integer paisa
    }
    businesses ||..o{ payments : "business_id"
    contacts ||..o{ payments : "business_id, contact_id"
    journal_entries ||..o| payments : "business_id, entry_id"
    payments ||..o{ payment_allocations : "business_id, payment_id"
    sales |o..o{ payment_allocations : "business_id, sale_id"
    purchases |o..o{ payment_allocations : "business_id, purchase_id"
```

</details>

## Inventory and units

Products and units meet in `product_units`. Its numerator and denominator describe the conversion. For a complete stock history use `stock_movements`, which also includes document lines and corrections.

![Inventory and units](figures/schema-erd-05.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    products {
        integer id PK
        integer business_id FK
        text sku
        text name
        text category
        text unit
        integer reorder_level
    }
    warehouses {
        integer id PK
        integer business_id FK
        text name
    }
    inventory_movements {
        integer id PK
        integer business_id FK
        integer product_id FK
        integer warehouse_id FK
        integer entry_id FK
        text kind
        integer quantity
    }
    units {
        integer id PK
        text name
    }
    product_units {
        integer product_id PK, FK
        integer unit_id PK, FK
        integer numerator
        integer denominator
    }
    businesses ||..o{ products : "business_id"
    businesses ||..o{ warehouses : "business_id"
    products ||..o{ inventory_movements : "business_id, product_id"
    warehouses ||..o{ inventory_movements : "business_id, warehouse_id"
    journal_entries ||..o| inventory_movements : "business_id, entry_id"
    products ||--o{ product_units : "product_id"
    units ||--o{ product_units : "unit_id"
```

</details>

## Corrections and returns

A stock change shares its ID with a journal header. Returns reference the original sale or purchase. An item retains the entered quantity and the converted quantity. The product and unit must be a registered pair.

![Corrections and returns](figures/schema-erd-06.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    stock_changes {
        integer id PK, FK
        integer business_id FK
        integer warehouse_id FK
        integer sale_id FK "optional"
        integer purchase_id FK "optional"
        text reason
        text request_id
        integer goods
        integer vat
    }
    stock_change_items {
        integer business_id FK
        integer change_id PK, FK
        integer product_id PK, FK
        integer unit_id FK
        integer entered_quantity
        integer quantity
        integer value_paisa
    }
    journal_headers ||..o| stock_changes : "business_id, id"
    warehouses ||..o{ stock_changes : "business_id, warehouse_id"
    sales |o..o{ stock_changes : "business_id, sale_id"
    purchases |o..o{ stock_changes : "business_id, purchase_id"
    product_units ||..o{ stock_change_items : "product_id, unit_id"
    products ||..o{ stock_change_items : "business_id, product_id"
    stock_changes ||..o{ stock_change_items : "business_id, change_id"
```

</details>

## Reporting definitions

Templates use a framework and statement pair. Lines can refer to formulas. Account mappings store line codes without a foreign key to report lines. These definitions alone do not establish NFRS compliance.

![Reporting definitions](figures/schema-erd-07.svg)

<details>
<summary>Full Mermaid diagram</summary>

```mermaid
erDiagram
    reporting_mappings {
        integer account_id PK, FK
        text framework PK
        text statement
        text line_code
    }
    reporting_formulas {
        text code PK
        text reference
        text formula
        text implementation
    }
    report_templates {
        text framework PK
        text statement PK
        integer position
        text title
        text period_label
    }
    report_columns {
        text framework PK, FK
        text statement PK, FK
        integer position PK
        text label
    }
    report_lines {
        text framework PK, FK
        text statement FK
        integer position
        text line_code PK
        text label
        text note_refs "optional"
        text formula_code FK "optional"
    }
    accounts ||--o{ reporting_mappings : "account_id"
    report_templates ||--o{ report_columns : "framework, statement"
    reporting_formulas |o..o{ report_lines : "formula_code"
    report_templates ||..o{ report_lines : "framework, statement"
```

</details>

## Derived views

Views read existing rows. Summing a view together with its underlying entries can double-count amounts.

| Purpose | SQLite views |
| --- | --- |
| Default business and expense options | `current_business`, `expense_choices` |
| Posting detail, account balances and owner capital | `journal_lines`, `journal_register`, `trial_balance`, `capital_register` |
| Posted invoices and supplier bills | `sale_register`, `purchase_register` |
| Open amounts and settlement documents | `sale_balances`, `purchase_balances`, `payment_documents` |
| Quantities and corrections | `stock_movements`, `stock_change_register` |
| Reporting inputs | `reporting_daily`, `sme_starter_mappings` |

For example, follow a sale from `sales.revenue_entry` to `journal_entries.id`, then through `journal_headers.source_id` to the header. Join its ID and business to `journal_postings.entry_id` and `business_id`. The posting account gives the name shown in the register.
