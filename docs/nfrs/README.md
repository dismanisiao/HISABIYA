# HISABIYA NFRS v2 implementation guide

Use the [reporting brief](HISABIYA-NFRS-Only.md) for formulas and acceptance tests and the [eight-page PDF](HISABIYA-NFRS-Formats.pdf) for layout. Label the three outputs **NFRS-oriented drafts**. Cash flow, a full disclosure package and statutory compliance assessment are outside this brief.

## How one journal entry reaches the reports

For example, an April office salary of NPR 1,000 debits salary expense and credits cash. Assuming no tax change, administrative expenses rise by 1,000 in the function view. Staff costs rise by the same amount in the alternative nature view. Profit falls by 1,000 in either view. That reduces closing retained earnings once. Cash falls by 1,000 independently, so the balance check still passes.

Keep the GnuCash-inspired workflow in [the existing screen](../../src/App.tsx). Let a reviewer expand a statement row into mapped accounts and inspect the original journal entries by date, memo and amount.

## Data boundary

The earlier proposal included a new database. Section 1 of the supplied brief calls for read-only reporting over the existing adjusted ledger. Keep posted journals authoritative. Decide separately where to store versioned mappings before adding schema changes. Use isolated databases for tests.

Start with [reports.rs](../../src-tauri/src/reports.rs), registered in [lib.rs](../../src-tauri/src/lib.rs). The suggested reports/sme.rs path is absent on this branch. The trial balance provides account IDs internally, dates, movements and opening balances. Preserve IDs for mapping and drill-down. Verify sources for technical closing entries, adjustments, equity movement types and cost breakdowns before treating results as complete.

Read one business, both periods and one mapping version in a consistent snapshot. Include drafts only in an explicit preview and exclude superseded drafts. Refresh, view changes and export must never post entries or change inventory.

## Statement logic and PDF page index

| View | Blank / worked pages | Calculation |
|---|---|---|
| Profit or loss by function | 1 / 5 | Revenue less cost of sales gives gross profit. Add other income and subtract distribution, administration and other operating costs. |
| Profit or loss by nature | 2 / 6 | Reclassify the same costs. With detailed purchases, add closing less opening inventory and deduct purchases, freight, staff and remaining costs once. Omit the inventory adjustment when using verified consumption. |
| Changes in equity | 3 / 7 | Start with restated opening equity. Add net income, other comprehensive income and contributions, then deduct distributions. Internal transfers have zero total effect. |
| Financial position | 4 / 8 | Sum current and non-current assets and liabilities independently through the end date. Use closing equity from page 7. Require assets less liabilities less equity to equal zero paisa. |

Both expense views use inclusive period activity excluding technical closing entries. Deduct finance costs and recognised tax from operating profit, then add signed after-tax discontinued operations. Never count a transfer to retained earnings as another profit. Carry unpaid prior bills forward even when the period starts later.

Map by stable account ID and purpose. Splits must sum to the original amount. Reject duplicated allocations, parent plus child totals and circular formulas. Report missing inputs by account, amount, period and affected line. Keep unaffected views available.

Calculate in integer paisa. Use debit less credit for assets and expenses and the reverse for other groups. Contra accounts follow their parent sign. Convert only for display by dividing by 100 for NPR or 100,000 for NPR thousands. Show deductions in parentheses. Distinguish zero, unavailable comparisons and inapplicable rows. Use the same result for screen, print and any existing export.

## Worked reconciliation

All figures below are NPR thousands. Use section 5 of the brief for exact paisa assertions and section 6 for the full test matrix.

| Check | 20X2 | Illustrative 20X1 |
|---|---:|---:|
| Gross profit | 175 | 150 |
| Operating profit in either view | 85 | 60 |
| Net income | 60 | 40 |
| Opening equity | 350 | 310 |
| Closing equity | 410 | 350 |
| Liabilities | 250 | 250 |
| Assets | 660 | 600 |
| Difference | 0 | 0 |

The nature breakdown explains recorded cost of sales of 440 through 150 + 450 + 5 + 45 − 210. Adding those inputs as postings would duplicate costs. Without the breakdown, flag the nature view as incomplete.

Test the omitted wage accrual separately. Removing 5 from wages, cost of sales and wages payable with fixed tax leaves profit at 65, equity at 415 and liabilities at 245. The balance still reconciles. Independent payroll evidence is needed to detect the omission.

## Using the draft viewer

Open **Nepal reporting → NFRS statements**. The initial period is calendar year to date. Set the actual accounting dates and optionally select an earlier comparison. The date inputs use Gregorian dates. Expand a detail row and then an account to see signed journal sources. Choose Print to print the active statement.

The [Rust snapshot](../../src-tauri/src/reports/nfrs.rs) reads the current business, existing SME mappings, note references and posted journal lines in one transaction. [The report model](../../src/nfrs/model.ts) computes both periods in integer paisa. [The viewer](../../src/nfrs/Nfrs.tsx) and [statement tables](../../src/nfrs/Statements.tsx) share the results with print.

**Review inputs** applies temporary classifications to the current snapshot. Switching statement tabs preserves them. Leaving NFRS or selecting Refresh & reset clears them. No mapping permissions or accounting data change.

- Accounts without a supported mapping need a detail line. Each account has one line per presentation. Split classifications across multiple detail rows are unavailable.
- Classify cost of sales as merchandise consumed only with verified support. For mixed costs, select the breakdown and enter the inventory change, purchases including freight and direct wages separately for each period in NPR. These figures explain the existing cost. They never post a second expense.
- Journal headers lack a technical closing flag. Review proposed direct transfers between equity and income or expenses. Unconfirmed entries remain ordinary activity. Multi-step clearing journals through intermediaries need separate evidence.
- Only posted adjustments are available. There is no source for draft adjustments, independent payroll checks, ownership allocations or historical mapping versions. The viewer assumes a single owner group and uses the current snapshot's mappings for both periods. Missing history through a prior cut-off displays as unavailable. Verify period coverage independently.

## Verification on 30 December 2026

Run `node tests/nfrs.test.mjs` with Node 26, `cargo test --offline --manifest-path src-tauri/Cargo.toml`, `npm run lint` and `npm run build` from the project root.

| Check | Observed result |
|---|---|
| Section 5 fixture | All JSON amounts matched. Both operating profits were 85, net income 60, equity 410 and assets 660 in NPR thousands. |
| Missing breakdown and duplicate salary | Function profit remained 85. Missing inputs were flagged. Duplicating salary produced a 60 difference. |
| Missing wage accrual | Profit 65, equity 415, liabilities 245, difference 0. |
| April cut-off | Profit NPR 3,000, assets NPR 63,000. The March bill carried forward and May activity was excluded. |
| Technical close and equity movements | Confirmed close preserved income 60 and equity 410. The loss and owner movement case closed at 85. |
| Mapping, comparison and display | Invalid classifications were flagged. Prior equity carried forward, a verified zero stayed available and NPR 660,000 displayed as 660 in thousands. |
| Read-only checks | Repeated reads returned the same two sale postings in an isolated SQLite workspace. The calculation fixture remained unchanged. |
| Interface | Headless WebKit with simulated Tauri data displayed the three statements, review controls, alternative presentation and missing comparison. A sample comparative position report fit one A4 page. |

The packaged desktop workflow with a real business file and long multi-page printouts remains unverified.
