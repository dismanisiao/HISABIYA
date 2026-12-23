# HISABIYA delivery roadmap

This roadmap focuses on making the accounting workflow dependable before expanding features.

## Stage 1 — Local workspace files (implemented on `feature/workspace-files`)
- Create, open, and copy a workspace as a `.hisabiya` file.
- Store the business database in the selected file and reopen the last selected file on launch.
- Keep the existing app-local database intact; `Save as…` is the safe route to create a portable copy.
- Verify file validation, no-overwrite behavior, persistence, and full existing accounting tests.

## Stage 2 — Protect business data
- Add explicit backup and restore flows, integrity checks, and clear recovery guidance.
- Exercise interruption and permission-error paths; never silently overwrite an existing business file.
- Clarify that data commits automatically and that an additional backup is still recommended.

## Stage 3 — Finish core daily workflows
- Walk through contacts, products/opening stock, purchases, sales, receipts/payments, expenses, and journals as a user.
- Close gaps in input validation, editing/correction workflows, and visible confirmation/error states.
- Add end-to-end tests for complete business scenarios, not just individual commands.

## Stage 4 — Accounting/report confidence
- Validate trial balance and statements against hand-calculated examples and reconcile every total.
- Label draft or manually-adjusted reports plainly and keep the NFRS work isolated until independently verified.
- Add regression cases for corrections, tax, inventory valuation, and period boundaries.

## Stage 5 — Release readiness
- Test packaged desktop builds on supported operating systems, including file dialogs and portable files.
- Add installer/update checks, migration coverage, accessibility review, and a beginner-friendly first-run guide.
- Only then describe the app as ready for real business books; until then, users should keep backups and verify reports.
