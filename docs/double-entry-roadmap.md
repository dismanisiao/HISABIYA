# Double-entry delivery plan

The project already posts ordinary sales, purchases, payments and expenses as balanced debit/credit pairs. This plan grows that foundation into a dependable general ledger. It is not yet a claim that HISABIYA is equivalent to GnuCash.

## Stage 1 — General journal transactions (current branch)
- Let one transaction contain multiple account lines, with debits and credits independently entered.
- Reject transactions unless every line has exactly one side and total debit paisa equals total credit paisa.
- Persist the header and lines atomically; keep existing two-sided business workflows and ledger totals working.
- Upgrade existing `.hisabiya` files without rewriting posted records.

## Stage 2 — Reviewable general ledger
- Display each transaction as one transaction with its split lines available for inspection.
- Add account activity/detail views and a trial-balance drill-down that ties back to those same lines.
- Add reversal/correction entries instead of editing posted history. **Manual journal reversal is implemented:** it adds opposite account movements as a new linked transaction, preserves the original, and prevents duplicate reversals.

## Stage 3 — Accounts and periods
- Improve account hierarchy, account types, opening balances, and period start/close controls.
- Validate opening balances and closing adjustments against the ledger equation.

## Stage 4 — Reconciliation and control
- Add bank/cash reconciliation with statement balance, cleared transactions, and an explicit zero-difference check.
- Add durable backups, integrity checks, and audit history for important actions.

## Stage 5 — Workflow completeness and release
- Test complete purchase-to-payment and sale-to-receipt stories, tax, inventory, and reporting against hand-worked examples.
- Validate reports and localized accounting practices with a qualified accountant before real books rely on them.
- Test packaged installs and recovery across supported operating systems.

**Posting rule:** posted transactions are permanent. Correct mistakes with clearly linked reversal/correction transactions; never silently edit historical balances.
