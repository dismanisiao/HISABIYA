# Hisabiya database design

[Schema 15 field reference](schema.svg) lists the implemented tables. Regenerate
it with `python tools/schema_diagram.py`. The diagrams below group the main
relationships by workflow. A dotted line indicates a proposed relationship.

## Organization and journals

```mermaid
erDiagram
    businesses ||--o{ fiscal_years : defines
    businesses ||--o{ owners : has
    owners ||--o{ capital_contributions : makes
    journal_headers ||--o| capital_contributions : documents
    businesses ||--o{ accounts : owns
    accounts o|--o{ accounts : groups
    businesses ||--o{ journal_headers : records
    journal_headers ||--|{ journal_postings : contains
    accounts ||--o{ journal_postings : receives
    journal_entries o|--|| journal_headers : supplies
    journal_entries ||--o| expenses : records
    journal_entries ||--o{ audit_events : tracks
    journal_headers o|..o| journal_headers : reverses
    journal_drafts ||..o{ journal_draft_lines : contains
    accounts ||..o{ journal_draft_lines : references
    journal_drafts o|..o| journal_headers : posts
```

Use one signed amount in integer paisa per posting. The journal register
presents separate debit and credit columns. A journal is posted when sealed.
Keep incomplete drafts separate so they cannot affect the trial balance.
A reversal should link a new balanced header to the original within the same
business and negate every original line. Record the actor and timestamp in an
append-only audit event. Link fiscal years by inclusive date range and business.
Closing a configured year prevents new postings without changing history.

## Stock and units

```mermaid
erDiagram
    businesses ||--o{ products : lists
    businesses ||--o{ warehouses : operates
    warehouses ||--o{ inventory_movements : holds
    products ||--o{ inventory_movements : tracks
    products ||--|{ product_units : accepts
    units ||--o{ product_units : defines
    warehouses ||--o{ stock_changes : affects
    stock_changes ||--|{ stock_change_items : contains
    product_units ||--o{ stock_change_items : measures
    journal_headers ||--o| stock_changes : values
```

Each existing product has a 1/1 base unit. Alternate units use a positive
integer ratio. A conversion must produce whole base units. Each posted item
keeps the entered and converted quantities and references its immutable ratio.
The stock_movements view uses header IDs for all sources starting in schema 15.

## Trade, returns and settlement

```mermaid
erDiagram
    contacts ||--o{ sales : customer
    contacts ||--o{ purchases : supplier
    sales ||--|{ sale_items : contains
    purchases ||--|{ purchase_items : contains
    products ||--o{ sale_items : sold
    products ||--o{ purchase_items : purchased
    contacts ||--o{ payments : settles
    payments ||--|{ payment_allocations : allocates
    sales o|--o{ payment_allocations : receives
    purchases o|--o{ payment_allocations : receives
    sales o|--o{ stock_changes : returned
    purchases o|--o{ stock_changes : returned
    stock_changes ||--|{ stock_change_items : contains
```

The shared stock_changes header links to one sale, one purchase, or neither
for a physical adjustment. The header's primary key is the posted journal ID.
The authoritative posting service is in src-tauri/src/stock_changes.rs.

- Send a unique 36-character request_id to post_stock_change and reuse it only
  for retries of that same operation. Provide date, reason, kind and items.
- Each item has a product ID, optional unit ID and nonzero integer quantity.
  Use add_product_unit with product, name, numerator and denominator first
  for alternate units. The original sales and purchases screens use base units.
- For adjustment, omit document. Positive quantities need unit_cost as a
  decimal NPR string per base unit. Negative quantities use moving average.
  The offset is account 5900. Equal-value swaps require separate adjustments.
- For sales_return or purchase_return, send document and positive quantities.
  The service prorates discount and VAT by cumulative gross value. The final
  return clears any rounding remainder. Sales returns restore original cost.
  Supplier returns relieve moving-average cost and charge any price difference
  to 5000. Review this account policy before using live books.
- Cash and bank returns reverse the original settlement method. Credit returns
  reduce outstanding amounts. Refunds in excess of outstanding credit are
  unsupported. Original invoice and bill totals remain unchanged.
- No separate posting screens are included in this database change.

## Reporting

```mermaid
erDiagram
    accounts ||--o{ reporting_mappings : maps
    report_templates ||--o{ report_columns : defines
    report_templates ||--o{ report_lines : defines
    reporting_formulas o|--o{ report_lines : calculates
```

The mapping uses framework, statement and line code. It has no direct SQLite
foreign key to report_lines. Keep template definitions separate from posted
amounts. A future hierarchy can group line codes within each template.
