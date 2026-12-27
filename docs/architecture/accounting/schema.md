# HISABIYA physical schema 18

Generated with `python tools/schema.py`. Each arrow points to a referenced table. Labels show the referencing columns.

```mermaid
flowchart LR
  accounts["accounts"]
  audit_events["audit_events"]
  book_events["book_events"]
  businesses["businesses"]
  capital_contributions["capital_contributions"]
  contacts["contacts"]
  expenses["expenses"]
  fiscal_years["fiscal_years"]
  inventory_movements["inventory_movements"]
  journal_entries["journal_entries"]
  journal_headers["journal_headers"]
  journal_postings["journal_postings"]
  owners["owners"]
  payment_allocations["payment_allocations"]
  payments["payments"]
  product_units["product_units"]
  products["products"]
  purchase_items["purchase_items"]
  purchases["purchases"]
  report_columns["report_columns"]
  report_lines["report_lines"]
  report_templates["report_templates"]
  reporting_formulas["reporting_formulas"]
  reporting_mappings["reporting_mappings"]
  sale_items["sale_items"]
  sales["sales"]
  stock_change_items["stock_change_items"]
  stock_changes["stock_changes"]
  units["units"]
  warehouses["warehouses"]
  accounts -->|parent_account_id| accounts
  accounts -->|business_id| businesses
  audit_events -->|entry_id| journal_entries
  book_events -->|business_id| businesses
  capital_contributions -->|business_id, journal_entry_id| journal_headers
  capital_contributions -->|business_id, owner_id| owners
  contacts -->|business_id| businesses
  expenses -->|entry_id| journal_entries
  fiscal_years -->|business_id| businesses
  inventory_movements -->|business_id, entry_id| journal_entries
  inventory_movements -->|business_id, warehouse_id| warehouses
  inventory_movements -->|business_id, product_id| products
  journal_entries -->|business_id, credit_id| accounts
  journal_entries -->|business_id, debit_id| accounts
  journal_headers -->|business_id, source_id| journal_entries
  journal_headers -->|business_id| businesses
  journal_postings -->|business_id, entry_id| journal_headers
  journal_postings -->|business_id, account_id| accounts
  owners -->|business_id| businesses
  payment_allocations -->|business_id, purchase_id| purchases
  payment_allocations -->|business_id, sale_id| sales
  payment_allocations -->|business_id, payment_id| payments
  payments -->|business_id, entry_id| journal_entries
  payments -->|business_id, contact_id| contacts
  payments -->|business_id| businesses
  product_units -->|unit_id| units
  product_units -->|product_id| products
  products -->|business_id| businesses
  purchase_items -->|business_id, product_id| products
  purchase_items -->|business_id, purchase_id| purchases
  purchases -->|business_id, vat_entry| journal_entries
  purchases -->|business_id, entry_id| journal_entries
  purchases -->|business_id, supplier_id| contacts
  purchases -->|business_id, warehouse_id| warehouses
  purchases -->|business_id| businesses
  report_columns -->|framework, statement| report_templates
  report_lines -->|framework, statement| report_templates
  report_lines -->|formula_code| reporting_formulas
  reporting_mappings -->|account_id| accounts
  sale_items -->|business_id, product_id| products
  sale_items -->|business_id, sale_id| sales
  sales -->|business_id, cost_entry| journal_entries
  sales -->|business_id, vat_entry| journal_entries
  sales -->|business_id, revenue_entry| journal_entries
  sales -->|business_id, warehouse_id| warehouses
  sales -->|business_id, customer_id| contacts
  sales -->|business_id| businesses
  stock_change_items -->|business_id, change_id| stock_changes
  stock_change_items -->|business_id, product_id| products
  stock_change_items -->|product_id, unit_id| product_units
  stock_changes -->|business_id, purchase_id| purchases
  stock_changes -->|business_id, sale_id| sales
  stock_changes -->|business_id, warehouse_id| warehouses
  stock_changes -->|business_id, id| journal_headers
  warehouses -->|business_id| businesses
```

## Data dictionary

### accounts

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| code | TEXT |  |
| name | TEXT |  |
| kind | TEXT |  |
| parent_account_id | INTEGER |  |
| is_active | INTEGER |  |

### audit_events

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| event | TEXT |  |
| entry_id | INTEGER |  |
| created_at | TEXT |  |

### book_events

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| event | TEXT |  |
| record_id | INTEGER |  |
| detail | TEXT |  |
| recorded_at | TEXT |  |

### businesses

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| name | TEXT |  |
| currency | TEXT |  |
| created_at | TEXT |  |
| pan_vat_no | TEXT |  |

### capital_contributions

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| owner_id | INTEGER |  |
| journal_entry_id | INTEGER |  |

### contacts

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| name | TEXT |  |
| phone | TEXT |  |
| email | TEXT |  |
| address | TEXT |  |
| tax_number | TEXT |  |
| customer | INTEGER |  |
| supplier | INTEGER |  |
| credit_paisa | INTEGER |  |
| terms | TEXT |  |
| created_at | TEXT |  |

### expenses

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| entry_id | INTEGER |  |

### fiscal_years

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| label | TEXT |  |
| start_date | TEXT |  |
| end_date | TEXT |  |
| created_at | TEXT |  |
| status | TEXT |  |

### inventory_movements

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| product_id | INTEGER |  |
| warehouse_id | INTEGER |  |
| entry_id | INTEGER |  |
| kind | TEXT |  |
| quantity | INTEGER |  |

### journal_entries

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| posted_on | TEXT |  |
| memo | TEXT |  |
| debit_id | INTEGER |  |
| credit_id | INTEGER |  |
| paisa | INTEGER |  |
| created_at | TEXT |  |

### journal_headers

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| posted_on | TEXT |  |
| memo | TEXT |  |
| created_at | TEXT |  |
| source_id | INTEGER |  |
| voucher | TEXT generated |  |
| reference | TEXT |  |

### journal_postings

| Column | Type | Primary key position |
|---|---|---|
| business_id | INTEGER |  |
| entry_id | INTEGER | 1 |
| account_id | INTEGER | 2 |
| movement | INTEGER |  |

### owners

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| name | TEXT |  |

### payment_allocations

| Column | Type | Primary key position |
|---|---|---|
| business_id | INTEGER |  |
| payment_id | INTEGER |  |
| sale_id | INTEGER |  |
| purchase_id | INTEGER |  |
| paisa | INTEGER |  |

### payments

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| contact_id | INTEGER |  |
| direction | TEXT |  |
| method | TEXT |  |
| reference | TEXT |  |
| request_id | TEXT |  |
| entry_id | INTEGER |  |

### product_units

| Column | Type | Primary key position |
|---|---|---|
| product_id | INTEGER | 1 |
| unit_id | INTEGER | 2 |
| numerator | INTEGER |  |
| denominator | INTEGER |  |

### products

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| sku | TEXT |  |
| name | TEXT |  |
| category | TEXT |  |
| unit | TEXT |  |
| reorder_level | INTEGER |  |

### purchase_items

| Column | Type | Primary key position |
|---|---|---|
| business_id | INTEGER |  |
| purchase_id | INTEGER | 1 |
| product_id | INTEGER | 2 |
| quantity | INTEGER |  |
| unit_paisa | INTEGER |  |

### purchases

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| supplier_id | INTEGER |  |
| reference | TEXT |  |
| payment | TEXT |  |
| notes | TEXT |  |
| entry_id | INTEGER |  |
| vat_entry | INTEGER |  |
| warehouse_id | INTEGER |  |

### report_columns

| Column | Type | Primary key position |
|---|---|---|
| framework | TEXT | 1 |
| statement | TEXT | 2 |
| position | INTEGER | 3 |
| label | TEXT |  |

### report_lines

| Column | Type | Primary key position |
|---|---|---|
| framework | TEXT | 1 |
| statement | TEXT |  |
| position | INTEGER |  |
| line_code | TEXT | 2 |
| label | TEXT |  |
| note_refs | TEXT |  |
| formula_code | TEXT |  |

### report_templates

| Column | Type | Primary key position |
|---|---|---|
| framework | TEXT | 1 |
| statement | TEXT | 2 |
| position | INTEGER |  |
| title | TEXT |  |
| period_label | TEXT |  |

### reporting_formulas

| Column | Type | Primary key position |
|---|---|---|
| code | TEXT | 1 |
| reference | TEXT |  |
| formula | TEXT |  |
| implementation | TEXT |  |

### reporting_mappings

| Column | Type | Primary key position |
|---|---|---|
| account_id | INTEGER | 1 |
| framework | TEXT | 2 |
| statement | TEXT |  |
| line_code | TEXT |  |

### sale_items

| Column | Type | Primary key position |
|---|---|---|
| business_id | INTEGER |  |
| sale_id | INTEGER | 1 |
| product_id | INTEGER | 2 |
| product_name | TEXT |  |
| unit | TEXT |  |
| quantity | INTEGER |  |
| price | INTEGER |  |
| cost | INTEGER |  |

### sales

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| request_id | TEXT |  |
| business_id | INTEGER |  |
| customer_id | INTEGER |  |
| customer_name | TEXT |  |
| address | TEXT |  |
| tax_number | TEXT |  |
| warehouse_id | INTEGER |  |
| payment | TEXT |  |
| notes | TEXT |  |
| discount | INTEGER |  |
| revenue_entry | INTEGER |  |
| vat_entry | INTEGER |  |
| cost_entry | INTEGER |  |

### stock_change_items

| Column | Type | Primary key position |
|---|---|---|
| business_id | INTEGER |  |
| change_id | INTEGER | 1 |
| product_id | INTEGER | 2 |
| unit_id | INTEGER |  |
| entered_quantity | INTEGER |  |
| quantity | INTEGER |  |
| value_paisa | INTEGER |  |

### stock_changes

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| warehouse_id | INTEGER |  |
| sale_id | INTEGER |  |
| purchase_id | INTEGER |  |
| reason | TEXT |  |
| request_id | TEXT |  |
| goods | INTEGER |  |
| vat | INTEGER |  |

### units

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| name | TEXT |  |

### warehouses

| Column | Type | Primary key position |
|---|---|---|
| id | INTEGER | 1 |
| business_id | INTEGER |  |
| name | TEXT |  |

## Views

- `capital_register`
- `current_business`
- `expense_choices`
- `journal_lines`
- `journal_register`
- `opening_balances`
- `payment_documents`
- `posting_history`
- `purchase_balances`
- `purchase_register`
- `reporting_daily`
- `sale_balances`
- `sale_register`
- `sme_starter_mappings`
- `stock_change_register`
- `stock_movements`
- `trial_balance`
- `vat_activity`
