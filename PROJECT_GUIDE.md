# HISABIYA — Project Guide for New Developers

Welcome! This guide is written for someone with **little or no prior experience** with this kind of project. Read it slowly, one section at a time. You don't need to understand everything on day one.

---

## 1. What is HISABIYA?

HISABIYA is a **desktop accounting and inventory management app** for small businesses in Nepal (supermarkets, retail stores, wholesalers, etc.).

Think of it like a digital version of a paper account book (hisabiya = "account book" in Nepali), but with:
- Double-entry bookkeeping (every transaction has a debit and a credit)
- Sales, purchases, inventory, customers, suppliers
- Financial reports (balance sheet, income statement, trial balance)
- NFRS reporting (Nepal Financial Reporting Standards)
- AI-assisted natural language commands ("Record a sale", "Check inventory")

**Key design rule:** The AI suggests and explains, but the actual accounting math and database writes are done by deterministic (predictable) code — not by AI. This keeps the books accurate and auditable.

- **Primary target:** Windows
- **Also supported:** Linux, macOS
- **Currency:** NPR (Nepalese Rupee)

---

## 2. The Technology Stack (in plain English)

| Layer | Technology | What it does |
|-------|-----------|--------------|
| **UI** | React + TypeScript | Builds the screens you see (buttons, forms, tables) |
| **Build tool** | Vite | Starts a local web server and bundles the frontend code |
| **Desktop shell** | Tauri v2 | Wraps the web UI in a real desktop app window (like Electron, but lighter) |
| **Backend** | Rust | Heavy logic, database access, security — runs directly on your computer |
| **Database** | SQLite | A single file on disk that stores all accounting data |
| **Frontend ↔ Backend bridge** | `@tauri-apps/api` | Lets TypeScript call Rust functions (e.g. "post this journal entry") |
| **Styling** | CSS (with CSS variables) | Colors, spacing, light/dark mode |

### How a button click travels through the app

1. You click "Post entry" in the React frontend (`src/ledger/Ledger.tsx`)
2. React calls `invoke("post_entry", {...})` from `@tauri-apps/api/core`
3. Tauri sends the request across the boundary to Rust (`src-tauri/src/ledger.rs`)
4. Rust validates the data, writes to SQLite, and returns success/error
5. React updates the screen with the result

---

## 3. Folder Structure (what lives where)

```
HISABIYA/
├── src/                    # FRONTEND (React + TypeScript)
│   ├── App.tsx             # Main app shell — switches between pages (Home, Sales, Ledger, etc.)
│   ├── main.tsx            # Entry point — boots React into the <div id="root"> in index.html
│   ├── index.css           # Global design tokens (colors, fonts, dark mode)
│   ├── App.css             # Styles for the main shell
│   ├── workspace/Sidebar.tsx   # Left navigation menu
│   ├── ledger/             # The transaction/ledger module (your first error was here!)
│   │   ├── Ledger.tsx      # Shows transaction list + forms to post entries
│   │   ├── Fields.tsx      # Form inputs (date, amount, accounts, description)
│   │   ├── format.ts       # Formats money (NPR) and dates
│   │   ├── types.ts        # TypeScript types for ledger data
│   │   ├── ledger.css      # Ledger-specific styles
│   │   ├── Accounting.tsx  # Book pages (trial balance, balance sheet, etc.)
│   │   ├── StatementTable.tsx
│   │   └── statements.ts
│   ├── sales/              # Sales invoices
│   ├── purchases/          # Purchase bills
│   ├── payments/           # Customer/supplier payments
│   ├── contacts/           # Customers & suppliers
│   ├── inventory/          # Products & stock
│   └── trade/              # Trade forms
├── src-tauri/              # BACKEND (Rust)
│   ├── src/
│   │   ├── main.rs         # App entry point (starts Tauri)
│   │   ├── lib.rs          # Plugin setup (logging)
│   │   ├── ledger.rs       # Rust commands: read ledger, post entries, create accounts
│   │   ├── database.rs     # Opens/manages the SQLite connection
│   │   ├── expenses.rs, sales.rs, purchases.rs, payments.rs, etc.
│   │   └── contacts.rs, inventory.rs, reports.rs
│   ├── migrations/         # SQL files that create database tables (001, 002, ...)
│   ├── Cargo.toml          # Rust dependency manifest (like package.json for Rust)
│   ├── Cargo.lock          # Locked Rust dependency versions
│   ├── tauri.conf.json     # Tauri config: app name, dev URL, window size, etc.
│   └── target/             # **BUILD OUTPUT (5+ GB) — NEVER commit this**
├── package.json            # Node.js dependency manifest (like Cargo.toml for JS)
├── package-lock.json       # Locked Node.js dependency versions
├── vite.config.ts          # Vite config (port 1420, React plugin)
├── tsconfig.*.json         # TypeScript configuration
├── eslint.config.js        # Linting rules
├── .gitignore              # Files git should ignore (node_modules, target/, etc.)
├── index.html              # The HTML page Tauri loads
└── PROJECT_GUIDE.md        # This file
```

---

## 4. The Two Most Important Files for Beginners

### `package.json` — the JavaScript dependencies

This file lists all npm packages the frontend needs. Two entries matter most for Tauri:

```json
"@tauri-apps/api": "~2.12.3",   // Frontend bridge: lets TypeScript call Rust
"@tauri-apps/cli": "^2.12.3",   // Tauri command-line tool (dev only)
```

- `^2.12.3` means "any 2.x.x version >= 2.12.3" — too loose, can install 2.13.0 which mismatches Rust
- `~2.12.3` means "any 2.12.x version >= 2.12.3" — stays in the 2.12 family, matches Rust 2.12.x

**Never** use the `tauri` npm package (version 0.x) — that's Tauri v1, a completely different system. We removed it.

### `tauri.conf.json` — the Tauri app configuration

```json
"devUrl": "http://localhost:1420",
"frontendDist": "../dist"
```

- `devUrl`: Where the Vite dev server runs (port 1420)
- `frontendDist`: Where the built frontend goes for production

**Important:** The Vite port (`vite.config.ts` `port: 1420`) must match `tauri.conf.json` `devUrl` (`1420`). If they differ, the desktop window shows a blank screen.

---

## 5. What We Fixed (and why)

Here's the history of fixes applied to this project:

| # | Problem | Fix | Why it mattered |
|---|---------|-----|-----------------|
| 1 | `@tauri-apps/api` declared in `package.json` but not installed in `node_modules/` | Ran `npm install` | Without it, `import { invoke } from "@tauri-apps/api/core"` crashes |
| 2 | `tauri@^0.15.0` (Tauri v1 npm package) listed as a dependency | Removed it | Tauri v1 and v2 are incompatible. Using both breaks the dev command |
| 3 | `@tauri-apps/api` version `2.13.0` installed, but Rust `tauri` is `2.12.4` | Pinned to `~2.12.3` → resolves to `2.12.5` | Frontend and backend Tauri versions must match (same major.minor) |
| 4 | 68 npm vulnerabilities (2 low, 31 moderate, 29 high, 6 critical) | `npm audit fix` | Security: fixed all known vulnerable packages |
| 5 | `src-tauri/target/` (5.5 GB build output) not ignored by git | Added `target/` and `src-tauri/target/` to `.gitignore` | Build artifacts are huge and regenerated — never commit them |

### Branch story (what happened)

- `main` originally had only the Vite starter template (a counter app) — not the real accounting code
- `feature/hisabiya-updates` had the **real app** (ledger, sales, purchases, inventory, Rust backend, database migrations)
- The real code was never committed to `main`, so when you switched branches it seemed to disappear
- We merged `feature/hisabiya-updates` into `main`, so now `main` has the complete app

---

## 6. Git & Branching (for your two-person team)

You're on a team of two. Here's how to avoid stepping on each other:

### The branches that exist

| Branch | Purpose |
|--------|---------|
| `main` | **Stable, deployable code.** Only merge finished, tested work here. |
| `feature/hisabiya-updates` | The feature branch where the real app was developed. |
| `not_main` | A temporary branch we used during debugging. Not needed going forward. |

### Recommended workflow for two people

1. **Person A** (you): Create a branch for your task, e.g. `feature/ledger-fixes`
2. **Person B** (teammate): Create a branch for their task, e.g. `feature/sales-invoices`
3. Each person works on their own branch, commits, and pushes
4. When a feature is done, open a pull request and merge into `main`
5. **Never push directly to `main`** — always go through a branch + pull request

### Basic commands you'll use daily

```bash
# See what branch you're on
git branch --show-current

# See uncommitted changes
git status

# Create a new branch for your work
git checkout -b feature/your-task-name

# Save your work
git add .
git commit -m "Description of what you did"

# Send your branch to GitHub
git push origin feature/your-task-name

# Get your teammate's latest changes
git pull origin main

# Switch to main
git checkout main
```

### Rule: Don't commit `node_modules/` or `target/`

These are already in `.gitignore`. If you see them in `git status`, something is wrong — check `.gitignore`.

---

## 7. How to Run the App

### First time setup
```bash
cd /home/qlixh/Documents/github/HISABIYA
npm install
```

### Start the app in development mode
```bash
npm run tauri dev
```

What you'll see:
1. Vite starts a web server on `http://localhost:1420/`
2. Rust compiles the backend (`cargo run`)
3. A desktop window opens with the HISABIYA app

### Other useful commands

```bash
npm run dev          # Start only the web frontend (no desktop window)
npm run build        # Build for production (frontend + Rust)
npm run lint         # Check code for style errors
npm audit            # Check for security vulnerabilities
npm audit fix        # Auto-fix security vulnerabilities
```

---

## 8. Your Learning Plan (don't rush!)

This is a big project. **Do not try to understand or finish it all today.** Work with me daily, one small piece at a time.

### Week 1: Understand the structure (read-only)
- [ ] Read this `PROJECT_GUIDE.md` once
- [ ] Run `npm run tauri dev` and click through every menu item
- [ ] Read `README.md` (the project brief)
- [ ] Look at `src/ledger/Ledger.tsx` and `src-tauri/src/ledger.rs` side by side — see how the frontend call matches the Rust function
- [ ] Look at one SQL migration file in `src-tauri/migrations/` to see how database tables are defined

### Week 2: Make small, safe changes
- [ ] Change a label or button text in `src/ledger/Ledger.tsx` and see it update
- [ ] Change a color in `src/index.css`
- [ ] Add a new command to the `commands` array in `src/App.tsx`
- [ ] Run `npm run lint` after each change

### Week 3: Understand data flow
- [ ] Trace one transaction: form → `invoke()` → Rust command → SQLite → back to React
- [ ] Read `src/ledger/format.ts` to see how money is stored as integers (paisa, not decimals)
- [ ] Look at `src-tauri/src/database.rs` to see how SQLite connects

### Week 4+: Add features
- [ ] Work with your teammate: pick one page each (e.g., you do Sales, teammate does Purchases)
- [ ] Create feature branches, submit pull requests, review each other's code

---

## 9. Working With Your Teammate

- **Communicate before touching the same file.** If both of you edit `src/App.tsx`, you'll get merge conflicts.
- **Use branches.** Never work directly on `main`.
- **Pull before you start.** `git pull origin main` each morning to get your teammate's latest work.
- **Commit often, with clear messages.** `git commit -m "Add sales invoice form"` is better than `git commit -m "fix"`.
- **Review pull requests.** Before merging into `main`, look at each other's code.

---

## 10. Common Errors You'll See (and what they mean)

| Error | Meaning | Fix |
|-------|---------|-----|
| `Failed to resolve import "@tauri-apps/api/core"` | `@tauri-apps/api` not installed | `npm install` |
| `Version mismatched Tauri packages` | Frontend `@tauri-apps/api` version doesn't match Rust `tauri` version | Pin to `~2.12.x` in `package.json` |
| Blank white window | Vite port doesn't match `tauri.conf.json` `devUrl` | Check both are `1420` |
| `target/` is 5+ GB | Normal — Rust debug build output | Leave it alone, it's gitignored |
| `npm audit` reports vulnerabilities | Some packages have known security issues | `npm audit fix` |

---

## 11. Glossary

- **Debit / Credit:** The two sides of every accounting transaction. Debits increase assets/expenses; credits increase liabilities/equity/income.
- **Journal entry:** A record of a transaction with a debit account, credit account, amount, and date.
- **Chart of accounts:** The list of all accounts (Cash, Sales, Rent Expense, etc.) used by a business.
- **Tauri command:** A Rust function that the frontend can call via `invoke()`.
- **SQLite:** A database stored in a single file on disk (no separate server needed).
- **NFRS:** Nepal Financial Reporting Standards — the accounting rules used in Nepal.
- **Migrations:** SQL files that create or modify database tables in a versioned order.
- **Dev server:** The local web server (Vite) that serves the frontend while you're developing.
- **Build artifact:** Files created when compiling code (`target/`, `dist/`). Not source code — don't commit them.

---

## 12. Next Steps (for your first session with me)

1. **Run the app:** `npm run tauri dev` — make sure it opens on your machine
2. **Click around:** Try every menu item on `feature/hisabiya-updates` (now merged into `main`)
3. **Pick one small thing:** A label, a color, or a button text to change
4. **Create your first branch:** `git checkout -b feature/your-first-change`
5. **Commit and push** when you're done

When you're ready for the next session, just ask and we'll pick up from here. Good luck — you're building a real accounting system, one step at a time!

## SQLite schema 18

See the [database operations guide](docs/architecture/accounting/operations.md) and [physical ER diagram](docs/architecture/accounting/schema.md).
