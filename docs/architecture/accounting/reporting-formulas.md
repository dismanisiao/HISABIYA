# Hisabiya · NFRS for SMEs 2017

One standalone Nepal trading company with continuing operations. This working template uses expenses by function and two statements for performance. Confirm eligibility, applicable amendments, material line items and disclosures before issue. Split out material balances such as deferred tax or provisions where relevant.

[ASB Nepal’s section index](https://asbnepal.gov.np/nfrs-for-sme-2017) supplies the section numbering. The [Scribd example](https://www.scribd.com/document/764188408/NFRS-Format-Blank-1) informed the comparative layout. These are independently prepared calculations, subject to review against the Nepal text. The [international SME training material](https://www.ifrs.org/supporting-implementation/2015-ifrs-for-smes-supporting-materials/) provides background.

## 1. Formula catalogue

Use the row IDs in part 2. Apply each calculation separately to each year. Enter costs, dividends and outflows as positive deductions where the formula subtracts them. Net flows, adjustments, gains, losses and tax benefits carry their economic sign. Use integer paisa internally and convert to NPR for display.

### Supporting schedules and checks

| ID | SME section | Measure | Calculation |
|---|---|---|---|
| S01 | 23 | Net merchandise sales (I01) | Recognised goods revenue excluding VAT − returns − discounts not already deducted |
| S02 | 13 | Stock issue cost (I02) | Pre-issue stock cost × quantity issued ÷ units available |
| S03 | 13 | Estimated net selling amount | Expected selling price − costs to complete − costs to sell |
| S04 | 13, 27 | Closing inventory (P05) | Sum of lower of cost and S03 for each assessed item |
| S05 | 13, 27 | Additional write-down | Max(0, current carrying value − S03) per assessed item |
| S06 | 17 | Straight-line depreciation | Max(0, opening carrying value − residual value) ÷ remaining useful periods for an available asset |
| S07 | 18 | Straight-line amortisation | Depreciable amount ÷ useful periods assuming uniform consumption and unchanged estimates |
| S08 | 11 | Trade receivables (P06) | Gross receivables − recognised impairment allowance |
| S09 | 29 | Tax expense (I12) | Current tax expense + deferred tax expense allocated to profit or loss |
| S10 | 7 | Working capital (F05) | Increase in operating liabilities − increase in noncash operating assets, excluding movements adjusted elsewhere |
| S11 | 6 | Equity row total | Capital + reserves + retained earnings for that row |
| V01 | 4 | Balance check | P10 − P24 |
| V02 | 6 | Equity check | E09 total − P14 |
| V03 | 7 | Cash check | F21 − P08 |
| V04 | 6 | Transfers check | E08 total |
| V05 | 5, 6 | Comprehensive income check | C04 − E04 total − E05 total |

Every V check should equal zero. Also reconcile each E09 component to P11–P13 and opening cash to prior closing cash. Investigate missing inputs before treating a check as passed.

S02 uses Hisabiya’s moving average at each issue. Require positive available stock and round the extended cost once, half up. Sum posted costs net of reversals for I02. Avoid counting discounts or depreciation twice. For S10 remove noncash changes, borrowing movements and tax balances already handled separately. Exclude internal cash transfers. F04 must reverse any income or expense whose cash flow is presented outside operations. Document interest classification in note 25.

### Statement calculations

| Row | SME section | Measure | Calculation |
|---|---|---|---|
| P04 | 4 | Total non-current assets | P01 + P02 + P03 |
| P09 | 4 | Total current assets | P05 + P06 + P07 + P08 |
| P10 | 4 | Total assets | P04 + P09 |
| P14 | 4 | Total equity | P11 + P12 + P13 |
| P17 | 4 | Total non-current liabilities | P15 + P16 |
| P22 | 4 | Total current liabilities | P18 + P19 + P20 + P21 |
| P23 | 4 | Total liabilities | P17 + P22 |
| P24 | 4 | Total equity and liabilities | P14 + P23 |
| I03 | 5 | Gross profit | I01 − I02 |
| I08 | 5 | Operating profit | I03 + I04 − I05 − I06 − I07 |
| I11 | 5 | Profit before tax | I08 + I09 − I10 |
| I13 | 5 | Profit for the year | I11 − I12 |
| C01 | 5 | Profit for the year | I13 |
| C04 | 5 | Total comprehensive income | C01 + C02 + C03 |
| E03 | 6 | Adjusted opening balances | E01 + E02 |
| E04 | 6 | Profit allocated to retained earnings | I13 in retained earnings only |
| E05 | 6 | Other comprehensive income allocated to reserves | C02 + C03 in reserves only |
| E09 | 6 | Closing balances | E03 + E04 + E05 + E06 − E07 + E08 per component |
| F01 | 7 | Profit for the year | I13 |
| F02 | 7 | Income tax expense added back | I12 |
| F07 | 7 | Net operating cash flow | F01 + F02 + F03 + F04 + F05 − F06 |
| F11 | 7 | Net investing cash flow | F09 − F08 + F10 |
| F17 | 7 | Net financing cash flow | F12 − F13 + F14 − F15 + F16 |
| F18 | 7 | Net change before exchange effects | F07 + F11 + F17 |
| F21 | 7 | Closing cash and equivalents | F20 + F18 + F19 |

## 2. Blank comparative report

**[Registered business name]** · Separate financial statements · NPR · [rounding unit]

Replace the date placeholders with the actual fiscal dates. Repeat the equity table for the prior year. Fill the notes with comparative amounts where applicable and explanatory text. Blank cells require review. Show confirmed zeros as a dash.

### 1. Statement of financial position

As at [date] · comparative [prior date]

| ID | Particulars | Note | Current FY | Prior FY |
|---|---|---|---:|---:|
| P01 | Property, plant and equipment | 4 |  |  |
| P02 | Intangible assets | 5 |  |  |
| P03 | Other non-current assets | 6 |  |  |
| P04 | **Total non-current assets** |  |  |  |
| P05 | Inventory | 7 |  |  |
| P06 | Trade receivables, net | 8 |  |  |
| P07 | Other current assets | 9 |  |  |
| P08 | Cash and cash equivalents | 10 |  |  |
| P09 | **Total current assets** |  |  |  |
| P10 | **Total assets** |  |  |  |
| P11 | Contributed capital | 11 |  |  |
| P12 | Reserves | 11 |  |  |
| P13 | Retained earnings including current profit | 11 |  |  |
| P14 | **Total equity** |  |  |  |
| P15 | Non-current borrowings | 12 |  |  |
| P16 | Other non-current liabilities | 13 |  |  |
| P17 | **Total non-current liabilities** |  |  |  |
| P18 | Trade payables | 14 |  |  |
| P19 | Current borrowings and instalments | 12 |  |  |
| P20 | Income tax payable | 15 |  |  |
| P21 | Other current liabilities | 16 |  |  |
| P22 | **Total current liabilities** |  |  |  |
| P23 | **Total liabilities** |  |  |  |
| P24 | **Total equity and liabilities** |  |  |  |

### 2. Income statement

Year ended [date] · comparative [prior date]

| ID | Particulars | Note | Current FY | Prior FY |
|---|---|---|---:|---:|
| I01 | Net sales | 17 |  |  |
| I02 | Cost of sales | 18 |  |  |
| I03 | **Gross profit** |  |  |  |
| I04 | Other operating income | 19 |  |  |
| I05 | Selling and distribution costs | 20 |  |  |
| I06 | Administration costs | 21 |  |  |
| I07 | Other operating expenses | 22 |  |  |
| I08 | **Operating profit** |  |  |  |
| I09 | Finance income | 23 |  |  |
| I10 | Finance costs | 23 |  |  |
| I11 | **Profit before tax** |  |  |  |
| I12 | Income tax expense | 15 |  |  |
| I13 | **Profit for the year** |  |  |  |

### 3. Statement of comprehensive income

Year ended [date] · comparative [prior date]

| ID | Particulars | Note | Current FY | Prior FY |
|---|---|---|---:|---:|
| C01 | **Profit for the year** |  |  |  |
| C02 | Other comprehensive income never reclassified, net of tax | 24 |  |  |
| C03 | Other comprehensive income potentially reclassified, net of tax | 24 |  |  |
| C04 | **Total comprehensive income** |  |  |  |

### 4. Statement of changes in equity

Year ended [date] · repeat for [prior date]

| ID | Particulars | Note | Capital | Reserves | Retained earnings | Total |
|---|---|---|---:|---:|---:|---:|
| E01 | Opening balances | 11 |  |  |  |  |
| E02 | Prior-period corrections and policy adjustments | 11 |  |  |  |  |
| E03 | **Adjusted opening balances** |  |  |  |  |  |
| E04 | **Profit allocated to retained earnings** |  |  |  |  |  |
| E05 | **Other comprehensive income allocated to reserves** |  |  |  |  |  |
| E06 | Owner contributions | 11 |  |  |  |  |
| E07 | Dividends declared | 11 |  |  |  |  |
| E08 | Transfers between components | 11 |  |  |  |  |
| E09 | **Closing balances** |  |  |  |  |  |

### 5. Statement of cash flows (indirect method)

Year ended [date] · comparative [prior date]

| ID | Particulars | Note | Current FY | Prior FY |
|---|---|---|---:|---:|
| F01 | **Profit for the year** |  |  |  |
| F02 | **Income tax expense added back** |  |  |  |
| F03 | Depreciation and amortisation expensed | 4, 5 |  |  |
| F04 | Other noncash and classification adjustments | 25 |  |  |
| F05 | Operating working capital adjustment | 25 |  |  |
| F06 | Operating income tax paid | 15 |  |  |
| F07 | **Net operating cash flow** |  |  |  |
| F08 | Purchase of long-term assets | 25 |  |  |
| F09 | Asset disposal proceeds | 25 |  |  |
| F10 | Other net investing flows | 25 |  |  |
| F11 | **Net investing cash flow** |  |  |  |
| F12 | Borrowing proceeds | 12 |  |  |
| F13 | Principal repaid | 12 |  |  |
| F14 | Capital received in cash | 11 |  |  |
| F15 | Dividends paid | 11 |  |  |
| F16 | Other net financing flows | 25 |  |  |
| F17 | **Net financing cash flow** |  |  |  |
| F18 | **Net change before exchange effects** |  |  |  |
| F19 | Exchange effect on cash and equivalents | 25 |  |  |
| F20 | Opening cash and equivalents | 10 |  |  |
| F21 | **Closing cash and equivalents** |  |  |  |

### 6. Notes to the financial statements

Year ended [date] · comparative [prior date]

| ID | Particulars | Note | Current FY | Prior FY | Explanation |
|---|---|---|---:|---:|---:|
| N01 | Entity, operations and reporting period | 1 |  |  |  |
| N02 | Basis of preparation, currency and rounding | 2 |  |  |  |
| N03 | Material policies, estimates and judgements | 3 |  |  |  |
| N04 | Tangible assets and depreciation roll-forward | 4 |  |  |  |
| N05 | Intangibles and amortisation roll-forward | 5 |  |  |  |
| N06 | Other long-term assets by category | 6 |  |  |  |
| N07 | Stock categories, costing method and write-downs | 7 |  |  |  |
| N08 | Gross receivables and impairment allowance | 8 |  |  |  |
| N09 | Advances and other current assets | 9 |  |  |  |
| N10 | Cash components and reconciliation | 10 |  |  |  |
| N11 | Capital, reserves and distributions | 11 |  |  |  |
| N12 | Borrowing terms, maturities and movements | 12 |  |  |  |
| N13 | Other long-term obligations | 13 |  |  |  |
| N14 | Trade creditors and terms | 14 |  |  |  |
| N15 | Current tax, deferred tax and reconciliation | 15 |  |  |  |
| N16 | Accruals and other current obligations | 16 |  |  |  |
| N17 | Revenue categories and recognition | 17 |  |  |  |
| N18 | Cost of inventories sold | 18 |  |  |  |
| N19 | Other income breakdown | 19 |  |  |  |
| N20 | Distribution expense breakdown | 20 |  |  |  |
| N21 | Administrative expense breakdown | 21 |  |  |  |
| N22 | Other expenses and expenses by nature | 22 |  |  |  |
| N23 | Finance income and expense breakdown | 23 |  |  |  |
| N24 | Other comprehensive income and related tax | 24 |  |  |  |
| N25 | Cash adjustments, classification and noncash transactions | 25 |  |  |  |
| N26 | Related parties and outstanding balances | 26 |  |  |  |
| N27 | Commitments, contingencies and subsequent events | 27 |  |  |  |
| N28 | Transition reconciliations when first adopting | 28 |  |  |  |

## 3. SQLite reference

[Migration 011](../../../src-tauri/migrations/011_sme_reporting.sql) stores the layout under `NFRS_SME_2017`. Order templates, columns and lines by their respective position. The [SME calculation engine](../../../src-tauri/src/reports/sme.rs) evaluates ordered row references with addition and subtraction. It computes equity by component and cash classifications from journal entries. Supporting schedule descriptions remain reference text. S02 runs when posting sales. [Migration 010](../../../src-tauri/migrations/010_reporting_formulas.sql) retains the earlier general references and daily ledger movements. Those daily movements alone cannot produce adjusted financial statements.

Existing and newly created starter accounts receive suggested mappings where missing. Recoverable VAT goes to P07 and VAT payable to P21. Rent and utilities default to administration. Review the allocation by function and map custom accounts before reporting. No fiscal period, policy or framework is activated by these definitions.

```sql
SELECT t.title, l.line_code, l.label, l.note_refs, f.formula
FROM report_templates t
JOIN report_lines l USING (framework, statement)
LEFT JOIN reporting_formulas f ON f.code = l.formula_code
WHERE t.framework = 'NFRS_SME_2017'
ORDER BY t.position, l.position;
```

## 4. Using the draft statements

Open **NFRS** from the sidebar or the accounting tabs. Select dates and press **Apply**. Leaving From blank includes all activity through the cutoff. To compare periods, enter all four dates and end the comparison before the current period starts. Use the statement selector to switch views. Expand a subtotal to inspect its calculation, or a mapped account row to inspect current amounts.

The current and prior periods share one SQLite read transaction. Position uses closing balances, income uses period activity, and retained earnings include cumulative unclosed profit. This assumes no closing journals that clear income or expense during the selected period. Resolve missing mapping warnings before relying on totals. Unmapped accounts are omitted from the affected lines.

The indirect cash statement treats cash and bank as cash equivalents, excludes transfers between them and treats interest as operating. It recognises cash purchases and sales of long-term assets, loan principal, capital receipts and income tax payments based on the opposite journal account. Check these assumptions against actual transactions. The engine excludes owner-contributed stock from operating cash flows.

The equity schedule allocates current profit to retained earnings. In the desktop NFRS view, expand Statement adjustments to enter current and comparative amounts in NPR. Blank inputs retain the engine defaults. Opening corrections apply by equity component. Transfers to capital and reserves offset retained earnings. Enter declared and paid dividends separately as positive deductions. Net OCI flows into reserves. Depreciation is a cash flow add-back only. Other adjustments include net investing and financing flows and exchange effects. Check the reconciliation warnings against the ledger after editing.

Adjustments apply only to the displayed draft and reset when leaving, refreshing or changing periods. They do not post journals or change the underlying ledger. The notes view links figures to a disclosure checklist. Narrative notes, off-ledger valuations and tax calculations require separate preparation. Matching subtotals alone do not establish compliance.
