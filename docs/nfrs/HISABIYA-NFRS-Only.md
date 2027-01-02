# HISABIYA · NFRS reporting only

**Implementation brief for Codex** · Updated 30 December 2026  
**Reporting reference** · NFRS for SMEs 2017 · Single trading business · NPR

> **Task for Codex.** Implement only the missing NFRS reporting features in the existing HISABIYA project. Inspect the current NFRS screen, report services, account mappings and tests first. Extend them in place. Read the existing adjusted ledger and generate the three linked statements below. Use the complete tables in section 7 for the screen and print layouts, support both ways of presenting expenses, reconcile the results and run the reporting tests. Leave all other modules and live accounting records unchanged. Report the changed files, checks run, actual results and any inputs the reporting layer still lacks.

**[Go to the four statement layouts](#7-statement-formats-for-screen-print-and-export)** · [Formulas](#2-profit-or-loss-statement) · [Test figures](#5-worked-test-for-the-reporting-service)

## 1. Scope and working mechanism

The application already records transactions. Start where the adjusted balances are available.

**Implement here** — NFRS report queries, reporting mappings, statement calculations, the existing NFRS screen, comparative columns, supporting account detail and report tests. If the app already prints or exports these statements, use the same report result there.

**Leave unchanged** — sales, purchases, stock movements, inventory valuation, cost of goods sold (COGS) posting, payments, tax calculation, journals, fiscal closing, authentication, AI and unrelated reports. Generating or refreshing a report must never write a voucher, change a stock value, post an adjustment or close a period. Preserve existing mapping permissions.

The project report identifies `src-tauri/src/reports/sme.rs` as a starting point. Verify the current path. Reuse the existing Rust reporting service, Tauri interface and React screen where present. Treat the row keys below as labels for understanding the formulas. Keep equivalent IDs already used in the repository.

### Data flow

1. Select the business, current period, comparison period, expense view and display unit. Read all statements from a consistent snapshot with the same mapping version.
2. Read posted balances and existing adjustments. Include an explicitly selected draft adjustment only in its labelled preview. Exclude the draft after its replacement has posted.
3. Map account balances into statement detail rows. Calculate profit for the period, carry it into the equity movement schedule once and read closing assets and liabilities independently.
4. Check the results at full precision. Display the amounts and allow a reviewer to inspect the underlying accounts, note references and source records.

| Report | Data to use |
|---|---|
| Profit or loss | Income and expenses from the first through the last accounting date. Exclude year-end clearing entries. |
| Changes in equity | Restated opening equity immediately before the first day and equity movements during the period. |
| Financial position | Closing balances through the reporting date, including all balances brought forward. |
| Comparison | Repeat the same logic at the prior dates. Show a missing comparison as unavailable. Keep a verified zero as zero. |

For a monthly report, April income contains April activity. April’s balance sheet includes a supplier bill from March if it remains unpaid. Use either an opening snapshot plus subsequent movements or the complete relevant history, never both.

### Reporting rules

- **Signs.** Use debits less credits for assets and expenses. Use credits less debits for income, liabilities and equity. Apply the parent category’s sign to contra accounts. Preserve negative amounts. The formulas below subtract a positive expense once.
- **Mapping.** Map by stable account identity and purpose. A salary appears once in each alternative view. If an account is split, the allocations must equal the original amount. Never sum a parent and its children together. Flag unmapped balances, conflicting mappings and circular subtotals.
- **Precision.** Keep exact whole paisa throughout. Divide by 100 to display NPR or by 100,000 to display NPR (’000). Show deductions and losses in parentheses. Round only at display time. Calculate all totals before rounding.
- **Missing information.** When required detail is missing, name the account, period and affected line. Mark the affected result incomplete and keep available statements usable. Do not manufacture a balance, assume a tax rate or change another module to fill the gap.

## 2. Profit or Loss Statement

**Heading** · For the period ended [date]  
**Columns** · Particulars | Notes | Current period | Prior period when comparing

[View the function layout](#a-profit-or-loss-by-function) · [View the nature layout](#b-profit-or-loss-by-nature)

Give the user a choice between **By function** and **By nature**. Each view presents the same period’s performance. Switching views must leave net income, closing equity and the financial position unchanged.

### A. By function of expense

This view groups expenses by the activity they support.

| ID | Particulars | Amount or formula |
|---|---|---|
| F01 | Revenue from operations | Recognised operating sales net of returns and discounts, excluding VAT collected. Use the posted net figure where available. |
| F02 | Cost of sales | Existing net posted COGS for the period. Use the amount once. |
| F03 | **Gross profit** | `F01 − F02` |
| F04 | Other income | Applicable income outside ordinary sales |
| F05 | Distribution expenses | Selling and delivery functions |
| F06 | Administrative expenses | Office salaries, rent, insurance and other administration |
| F07 | Other operating expenses | Remaining operating expenses |
| F08 | **Profit from operations** | `F03 + F04 − F05 − F06 − F07` |

**Stock safeguard.** The classroom calculation `opening stock + net purchases + eligible direct costs − closing stock` can check a simple trading exercise. In HISABIYA, COGS is already recorded when stock is issued. Never deduct the classroom calculation or closing stock again from F02.

### B. By nature of expense

This view groups the same costs by what was consumed. For example, an office salary moves from F06 to N05. It must not also appear as an administrative deduction in the same view.

| ID | Particulars | Amount or formula |
|---|---|---|
| N01 | Revenue from operations | Same source as F01 |
| N02 | Other income | Same source as F04 |
| N03 | Changes in inventories | Signed `closing − opening` when presenting the inventory change separately |
| N04 | Materials, consumables or merchandise | Use the matching cost basis described below |
| N05 | Staff costs | Wages, salaries and benefits attributable to the period |
| N06 | Depreciation and amortisation | Recognised charges by nature |
| N07 | Distribution expenses | Textbook heading. Restrict to unduplicated residuals in the textbook view. |
| N08 | Administrative expenses | Same restriction as N07 |
| N09 | Other operating expenses | Remaining expense types once, with a supporting breakdown |
| N10 | **Profit from operations** | `N01 + N02 + N03 − N04 − N05 − N06 − N07 − N08 − N09` |

Choose one defensible inventory presentation from existing data.

- **Trading business with reliable cost detail.** N03 shows the signed change in merchandise. N04 shows net merchandise purchases and eligible inward freight. Show separately identifiable direct wages in N05. Reconcile the breakdown to F02. Account for returns, losses and reclassifications once.
- **Trading business with a verified merchandise-consumption figure.** Use it in N04 and omit the separate N03 adjustment. Do not repeat any costs already contained in that figure.
- **Textbook production labels.** Use “Changes in inventories of finished goods and work in progress” and “Raw materials and consumables used” only when the business has those balances. Do not create manufacturing data for a shop.

In a pure nature presentation, break functional groups into their underlying cost types. Keep N07 and N08 as non-additive detail or omit them. If preserving the textbook headings, visibly distinguish any residual presentation. If only an unexplained COGS total is available, flag the missing breakdown instead of guessing how much is staff cost, freight or merchandise.

### C. Common rows after operating profit

| ID | Particulars | Amount or formula |
|---|---|---|
| P01 | Profit from operations | F08 or N10 from the selected view |
| P02 | Finance costs | Existing period finance expenses |
| P03 | **Profit before tax** | `P01 − P02` in the supplied layout |
| P04 | Income tax expense | Signed recognised tax attributable to continuing operations, including applicable deferred tax |
| P05 | **Profit from continuing operations** | `P03 − P04` |
| P06 | Profit or loss on discontinued operations, net of tax | Signed after-tax amount, excluded from continuing rows |
| P07 | **Net income for the year or period** | `P05 + P06` |
| P08 | Attributable to owners | `P07 − P09` when attribution applies |
| P09 | Attributable to non-controlling interests | Existing supported allocation only |

P08 and P09 explain P07. Never deduct them again. For a standalone business there is no non-controlling allocation. Where a line does not apply, keep it distinct from a missing required input. Keep other comprehensive income (OCI) separate from P07.

## 3. Statement of Changes in Equity

[View the equity layout](#c-changes-in-equity)

**Heading** · For the period ended [date]

Read the opening balance of each component and show the movements individually. Use the textbook column order. This example uses NPR (’000).

| Particulars | Share capital | Share premium or discount | Reserves | Accumulated profit or loss | Total |
|---|---:|---:|---:|---:|---:|
| Opening balance | 300 | 0 | 0 | 50 | 350 |
| Net income from P07 | 0 | 0 | 0 | 60 | 60 |
| Other movements in this example | 0 | 0 | 0 | 0 | 0 |
| **Closing balance** | **300** | **0** | **0** | **110** | **410** |

- `Closing component = restated opening component + signed movements in that component`.
- `Closing retained earnings = restated opening retained earnings + owners’ profit − dividends ± direct movements and transfers`.
- `Closing total equity = restated opening equity + profit or loss + OCI + contributions − distributions ± other external equity movements`.
- A transfer between retained earnings and reserves has zero total effect. For a proprietor, use the existing capital and drawings accounts.

**Year-end protection.** Include untransferred earnings through the reporting date exactly once. If the year is already closed, the ledger may include those earnings in retained earnings. Reconcile the roll-forward to that closing figure. Do not add P07 again. The same reporting period must show the same profit and closing equity before and after a technical closing transfer.

## 4. Statement of Financial Position

[View the financial position layout](#d-financial-position)

**Heading** · As at [date]  
**Columns** · Particulars | Notes | Current closing date | Prior closing date

Use the following section order and detail rows from the textbook. Show the subtotal after each group. The current liabilities on page 163 continue the borrowing row from page 162.

| Group | Detail rows in display order |
|---|---|
| A1 · Non-current assets | Property, plant and equipment · Intangible assets · Biological assets · Investment property · Investments in associates · Other investments · Deferred tax assets · Other receivables |
| A2 · Current assets | Investments · Inventories · Biological assets · Income tax receivable · Trade and other receivables · Cash and cash equivalents · Assets classified as held for sale, if applicable |
| E · Equity | Share capital · Reserves including reconciled components from section 3 · Non-controlling interests, where applicable |
| L1 · Non-current liabilities | Loans and borrowings · Employee benefits · Deferred government grants or revenue · Derivative financial liabilities · Provisions · Deferred tax liabilities |
| L2 · Current liabilities | Loans and borrowings · Trade and other payables · Income tax liability · Employee benefits · Provisions · Liabilities directly associated with assets held for sale, if applicable |

**Classification.** Use the approved operating cycle, expected settlement or realisation, trading purpose, cash restrictions and rights at the reporting date. Apply the twelve-month tests to the appropriate amounts. Split loans using existing maturity information. Do not guess maturity from the account name. Preserve separate keys for identically named current and non-current rows.

**Carrying values.** Read equipment net of applicable accumulated depreciation and impairment. Read receivables net of related allowances. Avoid deducting an allowance again from an already net balance. Read closing inventory at the recognised carrying amount.

| Printed subtotal | Formula |
|---|---|
| Total non-current assets | A1 detail sum |
| Total current assets | A2 detail sum |
| **Total assets** | `A1 + A2` |
| **Total equity** | `E = closing total from section 3`. If reserves include retained earnings, show the component breakdown in the note. |
| Total non-current liabilities | L1 detail sum |
| Total current liabilities | L2 detail sum |
| **Total liabilities** | `L1 + L2` |
| **Total equity and liabilities** | `E + L1 + L2` |
| Balance check, for the reviewer | `A1 + A2 − E − L1 − L2 = 0` in paisa |

Never calculate equity as the unexplained balancing difference. Keep the textbook’s held-for-sale rows conditional. The project uses the SME reference, under which the full NFRS held-for-sale classification does not automatically apply.

## 5. Worked test for the reporting service

Use this **adjusted, pre-closing trial balance** as test input. Values are in **NPR thousands**. Multiply each amount by 100,000 once when constructing a paisa-based test. These are example account names, not production account IDs. The balance sheet assumes the loan qualifies as non-current.

| Debit account | Amount | Credit account | Amount |
|---|---:|---|---:|
| Furniture and machinery | 300 | Share capital | 300 |
| Goodwill | 40 | Opening retained earnings | 50 |
| Inventory | 210 | Bank loan | 150 |
| Trade receivables | 80 | Trade payables | 80 |
| Prepaid insurance | 5 | Wages payable | 5 |
| Cash | 25 | Interest payable | 5 |
| Cost of sales | 440 | Income tax payable | 10 |
| Office salaries | 60 | Sales revenue | 615 |
| Office rent | 30 | Commission income | 20 |
| Insurance expense | 10 | | |
| Bad debts | 10 | | |
| Finance costs | 15 | | |
| Income tax expense | 10 | | |
| **Total** | **1,235** | **Total** | **1,235** |

The following detail is supplied **only to classify the same costs by nature**. Opening merchandise is 150, net purchases 450, inward freight 5, closing stock 210 and direct wages 45. Direct wages include 5 accrued. The expense breakdown reconciles to the recorded cost of sales because `150 + 450 + 5 + 45 − 210 = 440`. Do not add these supporting amounts to the trial balance.

| Check | Calculation in NPR (’000) | Expected |
|---|---|---:|
| Gross profit | `615 − 440` | 175 |
| Function operating profit | `175 + 20 − 0 − (60 + 30 + 10) − 10` | 85 |
| Nature operating profit | `615 + 20 + (210 − 150) − (450 + 5) − (45 + 60) − (30 + 10 + 10)` | 85 |
| Profit before tax | `85 − 15` | 70 |
| Net income | `70 − 10 + 0` | 60 |
| Closing retained earnings | `50 + 60` | 110 |
| Total equity | `300 + 110` | 410 |
| Non-current and current assets | `300 + 40` and `210 + 80 + 5 + 25` | 340 and 320 |
| Non-current and current liabilities | `150` and `80 + 5 + 5 + 10` | 150 and 100 |
| Total assets | `340 + 320` | 660 |
| Total equity and liabilities | `410 + 150 + 100` | 660 |

### Expected output for automated tests

All monetary values below are **integer paisa**. Compare actual report results to these values in tests. Never hardcode them into the application.

```json
{
  "unit": "paisa",
  "trial_balance_each_side": 123500000,
  "gross_profit": 17500000,
  "operating_profit_by_function": 8500000,
  "operating_profit_by_nature": 8500000,
  "profit_before_tax": 7000000,
  "net_income": 6000000,
  "closing_retained_earnings": 11000000,
  "total_equity": 41000000,
  "non_current_assets": 34000000,
  "current_assets": 32000000,
  "total_assets": 66000000,
  "non_current_liabilities": 15000000,
  "current_liabilities": 10000000,
  "total_liabilities": 25000000,
  "total_equity_and_liabilities": 66000000,
  "difference": 0
}
```

## 6. Acceptance criteria for Codex

Run these checks on isolated report inputs or a test database. Record the actual result for each test. These are expected outcomes.

| Test | Expected behaviour |
|---|---|
| Both expense views | The section 5 example matches the JSON. Changing the view does not change income, equity or the balance sheet. |
| Missing nature detail | Withhold the supporting breakdown of the mixed cost of sales. The function view remains usable. The nature view identifies the unavailable detail. |
| Duplicate classification | Include the 60 office salary twice in the nature calculation. The resulting difference of 60 is detected before the view is treated as reconciled. |
| Missing wage accrual | Remove 5 from direct wages, recorded COGS and wages payable, keeping the given tax fixed. Net income is 65, equity 415 and liabilities 245. The balance check still passes. Only a comparison to independent wage evidence can establish the omission. |
| Opening and closing balances | Use April revenue of NPR 15,000, COGS of NPR 12,000, closing cash of NPR 15,000 and inventory of NPR 48,000. Carry a March supplier balance of NPR 60,000 forward. With zero opening equity and no other activity, April profit is NPR 3,000 and assets are NPR 63,000. |
| Before and after technical close | With the section 5 figures, net income stays 60 and closing equity stays 410. A transfer to retained earnings must never produce equity of 470. |
| Loss and owner movements | Opening equity 100, loss 20, contribution 10 and distribution 5 give closing equity 85. An internal reserve transfer leaves that total unchanged. |
| Missing or inconsistent mapping | Show the affected account, period and amount. Do not create an artificial balancing entry. |
| Comparison and formatting | A missing prior period is unavailable. A true zero displays as zero. NPR 660,000 displays as 660 in NPR thousands. Any existing export uses the same figures. |
| Read-only behaviour | Repeated report generation, changing periods, changing views and exporting produce no new accounting, inventory or payment records. Existing non-NFRS tests remain unaffected. |

**Completion report.** Identify the NFRS files changed, commands run and results. List unavailable source fields and affected rows. Separate unrun tests from failures. Confirm that all changes stayed inside reporting and that no live records were modified.

## 7. Statement formats for screen, print and export

Use the following tables as the display specification. The formulas in sections 2–4 supply the amounts. The application already has the underlying accounting records. Keep formula IDs, debug fields, the trial balance and internal checks out of the printed statements.

### How to use the format

The tables below work on their own. For a visual check, compare the rendered statements with the corresponding pages of *HISABIYA-NFRS-Formats.pdf*.

| Layout | Formula source | Blank template | Worked example |
|---|---|---:|---:|
| A. Profit or loss by function | Section 2A followed by 2C | Page 1 | Page 5 |
| B. Profit or loss by nature | Section 2B followed by 2C | Page 2 | Page 6 |
| C. Changes in equity | Section 3 | Page 3 | Page 7 |
| D. Financial position | Section 4 | Page 4 | Page 8 |

**Reading the tables.** The symbols `xxx` and `(xxx)` stand for an amount and a deduction. The symbol `xxx / (xxx)` means a signed result. Insert actual values at run time. Use parentheses for negative results, a true zero for a measured zero and an em dash for an inapplicable item. Mark missing required data as unavailable and identify the affected row. Leave the Notes cell empty when no supporting note exists.

**Heading and dates.** Centre the business name, statement title, applicable basis and date. Use the business’s actual fiscal cut-off. The textbook’s dual-date form is “For the year ended … Ashad 20XX (… July 20XX)” or “As at … Ashad 20XX (… July 20XX)”. When both calendars are displayed, obtain the two labels from the same verified date. Never infer the July day from the year alone. For shorter periods use “For the period ended” and “Net income for the period”.

**Column rules.** The printed textbook profit statement uses one amount column, labelled 20X1 here. For comparison mode use the selected current period first and the previous period second, for example 20X2 then 20X1. Repeat the equity table for each period, keeping its component columns intact. The statement of financial position always identifies the two closing dates when compared. Year labels are examples. Use full dates for non-annual comparisons.

### A. Profit or loss by function

**[Registered business name]**  
**Profit or Loss Statement**  
*On the basis of function of expense*  
For the year ended [closing date]  
Figures in NPR (’000)

| Particulars | Notes | 20X1 |
|---|:---:|---:|
| Revenue from operations |  | xxx |
| Cost of sales |  | (xxx) |
| **Gross profit** |  | **xxx** |
| Other income |  | xxx |
| Distribution expenses |  | (xxx) |
| Administrative expenses |  | (xxx) |
| Other operating expenses |  | (xxx) |
| **Profit from operations** |  | **xxx** |
| Finance costs |  | (xxx) |
| **Profit before tax** |  | **xxx** |
| Income tax expense |  | (xxx) |
| **Profit from continuing operations** |  | **xxx** |
| Profit or (loss) on discontinued operations, net of tax |  | xxx / (xxx) |
| **Net income for the year** |  | **xxx** |
| **Net income attributable to** |  |  |
| Owners of the company |  | xxx |
| Non-controlling interests |  | xxx |

F08 supplies P01. Print this subtotal only once. Show P08 and P09 as an allocation beneath net income when relevant.

### B. Profit or loss by nature

**[Registered business name]**  
**Profit or Loss Statement**  
*On the basis of nature of expense*  
For the year ended [closing date]  
Figures in NPR (’000)

| Particulars | Notes | 20X1 |
|---|:---:|---:|
| Revenue from operations |  | xxx |
| Other income |  | xxx |
| Changes in inventories of finished goods and work in progress |  | xxx / (xxx) |
| Raw materials and consumables used |  | (xxx) |
| Staff costs and expenses |  | (xxx) |
| Depreciation and amortisation expense |  | (xxx) |
| Distribution expenses |  | (xxx) |
| Administrative expenses |  | (xxx) |
| Other operating expenses |  | (xxx) |
| **Profit from operations** |  | **xxx** |
| Finance costs |  | (xxx) |
| **Profit before tax** |  | **xxx** |
| Income tax expense |  | (xxx) |
| **Profit from continuing operations** |  | **xxx** |
| Profit or (loss) on discontinued operations, net of tax |  | xxx / (xxx) |
| **Net income for the year** |  | **xxx** |
| **Net income attributable to** |  |  |
| Owners of the company |  | xxx |
| Non-controlling interests |  | xxx |

This is the book’s full label set. In the trading example on page 6, N03 is “Increase in merchandise inventory” and N04 is “Net purchases and inward freight”. Change “Increase” to “Decrease” when appropriate. The two functional headings N07 and N08 retain zero residual amounts in this example because the underlying costs have already been classified. Use section 2B to avoid counting them twice. N10 supplies P01 and prints once.

### C. Changes in equity

**[Registered business name]**  
**Statement of Changes in Equity**  
For the year ended [closing date]  
Figures in NPR (’000)

| Particulars | Share capital | Share premium / discount account | Reserves | Net income or loss account | Total |
|---|---:|---:|---:|---:|---:|
| Balance on [prior closing date] | xxx | xxx | xxx | xxx | xxx |
| Movements during the year | xxx | xxx | xxx | xxx | xxx |
| **Balance on [current closing date]** | **xxx** | **xxx** | **xxx** | **xxx** | **xxx** |

The heading “Net income or loss account” follows the book. Its opening and closing amounts are accumulated earnings. The current profit is a movement between them. The compact “Movements during the year” row can expand to the movements defined in section 3. Display either its total or its additive detail when summing the change. If added detail is visible under the total, treat the total as a subtotal.

### D. Financial position

**[Registered business name]**  
**Statement of Financial Position**  
As at [closing date]  
Figures in NPR (’000)

| Assets | Notes | 20X2 | 20X1 |
|---|:---:|---:|---:|
| **Non-current assets** |  |  |  |
| Property, plant and equipment |  | xxx | xxx |
| Intangible assets |  | xxx | xxx |
| Biological assets |  | xxx | xxx |
| Investment property |  | xxx | xxx |
| Investments in associates |  | xxx | xxx |
| Other investments |  | xxx | xxx |
| Deferred tax assets |  | xxx | xxx |
| Other receivables |  | xxx | xxx |
| **Total non-current assets** |  | **xxx** | **xxx** |
| **Current assets** |  |  |  |
| Investments |  | xxx | xxx |
| Inventories |  | xxx | xxx |
| Biological assets |  | xxx | xxx |
| Income tax receivable |  | xxx | xxx |
| Trade and other receivables |  | xxx | xxx |
| Cash and cash equivalents |  | xxx | xxx |
| Assets classified as held for sale |  | xxx | xxx |
| **Total current assets** |  | **xxx** | **xxx** |
| **Total assets** |  | **xxx** | **xxx** |
| **Equity** |  |  |  |
| Share capital |  | xxx | xxx |
| Reserves |  | xxx | xxx |
| Non-controlling interests |  | xxx | xxx |
| **Total equity** |  | **xxx** | **xxx** |
| **Liabilities** |  |  |  |
| **Non-current liabilities** |  |  |  |
| Loans and borrowings |  | xxx | xxx |
| Employee benefits |  | xxx | xxx |
| Deferred government grants or revenue |  | xxx | xxx |
| Derivative financial liabilities |  | xxx | xxx |
| Provisions |  | xxx | xxx |
| Deferred tax liabilities |  | xxx | xxx |
| **Total non-current liabilities** |  | **xxx** | **xxx** |
| **Current liabilities** |  |  |  |
| Loans and borrowings |  | xxx | xxx |
| Trade and other payables |  | xxx | xxx |
| Income tax liability |  | xxx | xxx |
| Employee benefits |  | xxx | xxx |
| Provisions |  | xxx | xxx |
| Liabilities directly associated with assets classified as held for sale |  | xxx | xxx |
| **Total current liabilities** |  | **xxx** | **xxx** |
| **Total liabilities** |  | **xxx** | **xxx** |
| **Total equity and liabilities** |  | **xxx** | **xxx** |

The two current-liability fragments on textbook pages 162 and 163 form a single group. Keep “Loans and borrowings” first, then “Trade and other payables”. Preserve the conditional treatment of the held-for-sale rows in section 4. The printed report ends with total equity and liabilities.

### Presentation and layout checks

- Left-align particulars. Indent detail beneath each group. Centre note numbers. Right-align amount columns using tabular digits. Bold section headings, subtotals and final totals. The application may keep its existing screen typeface.
- For printing use a legible serif typeface, black text on A4, light column rules and short dotted leaders inside the particulars column. Keep leaders out of the account names and exported data. Use a double rule for final totals. Do not draw a border around the page.
- Target one page per layout. If long labels or extra disclosures require another page, repeat the business, statement, date, unit and column headings. Keep a heading with its first row and a total with the preceding detail. Never truncate a number.
- Keep one selected profit view per generated statement. The two worked views are shown together only for comparison. On small screens keep the labels and period headings readable and allow horizontal scrolling inside the table.
- Confirm before delivery that the three statements have the same selected business, currency and cut-off, that net income appears once in equity and that every total reconciles in both periods.

### Worked format check

The companion PDF uses the section 5 values as **20X2**. The **20X1** figures are a separate fictional comparison for checking the layout and opening equity. All amounts below are NPR thousands. None of these values belongs in production defaults.

| Check | 20X2 | Illustrative 20X1 |
|---|---:|---:|
| Revenue | 615 | 550 |
| Cost of sales | (440) | (400) |
| Gross profit | 175 | 150 |
| Operating profit, both views | 85 | 60 |
| Net income | 60 | 40 |
| Opening equity | 350 | 310 |
| Closing equity | 410 | 350 |
| Total liabilities | 250 | 250 |
| Total assets | 660 | 600 |
| Total equity and liabilities | 660 | 600 |
| Difference | 0 | 0 |

The previous year’s closing equity of 350 becomes the current year’s opening balance. Net income of 60 increases accumulated earnings from 50 to 110. The statement of financial position includes those earnings in reserves and explains the amount in note 9.

## Reference and limits

Use the supplied *Principles of Accounting II* photographs, pages 161–163, for layout. The worked test adapts [NEB Grade XII Accounting, Set B, 2023, question 20](https://gurubaa.com/wp-content/uploads/2023/04/1041.-Account-XII-Set-B.pdf#page=5) into a pre-adjusted reporting example. Its adjustments and loan classification are example assumptions.

The project reference is [ASB Nepal, NFRS for SMEs 2017](https://asbnepal.gov.np/nfrs-for-sme-2017), sections 3–6. For the presentation distinction, see [ICAN’s 2025 comparison, page 2](https://en.ican.org.np/_browsable/file/resouces/guidance_note.pdf#page=2). The IFRS Foundation’s 2018 educational modules explain [financial position](https://www.ifrs.org/content/dam/ifrs/supporting-implementation/smes/module-04.pdf), [expense classification](https://www.ifrs.org/content/dam/ifrs/supporting-implementation/smes/module-05.pdf) and [equity movements](https://www.ifrs.org/content/dam/ifrs/supporting-implementation/smes/module-06.pdf).

Label the outputs **NFRS-oriented drafts**. This task covers the three requested statements. It excludes full statutory compliance assessment, cash flow implementation and preparation of a complete disclosure package.
