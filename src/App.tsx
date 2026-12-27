import Payments from "./payments/Payments";
import type { Target } from "./payments/model";
import { useSalesSummary } from "./sales/useSalesSummary";
import Sales from "./sales/Sales";
import { Sidebar, type Page } from "./workspace/Sidebar";
import Purchases from "./purchases/Purchases";
import Contacts from "./contacts/Contacts";
import Inventory, { StockValue } from "./inventory/Inventory";
import Accounting from "./ledger/Accounting";
import { isBookPage } from "./ledger/statements";
import Ledger from "./ledger/Ledger";
import About from "./about/About";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

import { useMemo, useRef, useState, useEffect } from "react";
import "./App.css";

const commands = [
  { title: "Receive customer payment", detail: "Collect against invoices", category: "Payments", page: "Payments" },
  { title: "Pay supplier", detail: "Settle purchase bills", category: "Payments", page: "Payments" },
  { title: "Create sales invoice", detail: "Start a customer invoice", category: "Sales", page: "Sales" },
  { title: "View sales transactions", detail: "Browse your transactions", category: "Sales", page: "Sales" },
  { title: "Check unpaid invoices", detail: "Review outstanding invoices", category: "Sales", page: "Sales" },
  { title: "Record purchase from supplier", detail: "Create a purchase bill", category: "Purchases", page: "Purchases" },
  { title: "Show chart of accounts", detail: "View ledger accounts", category: "Accounts", page: "Accounts" },
  { title: "Create journal entry", detail: "Record a debit and credit", category: "Accounts", page: "Transactions" },
  { title: "Check inventory stock", detail: "View available products", category: "Inventory", page: "Inventory" },
  { title: "Add new product", detail: "Create an inventory item", category: "Inventory", page: "Inventory" },
  { title: "Show balance sheet", detail: "Assets, liabilities and equity", category: "Reports", page: "Balance Sheet" },
  { title: "Show income statement", detail: "Revenue, expenses and profit", category: "Reports", page: "Income Statement" },
  { title: "Show trial balance", detail: "Open financial reports", category: "Reports", page: "Reports" },
  { title: "Show NFRS statements", detail: "Open Nepal reporting views", category: "NFRS", page: "NFRS" },
  { title: "View customers and suppliers", detail: "Open contact directory", category: "Contacts", page: "Contacts" },
];

function App() {
  const main = useRef<HTMLElement>(null);
  const discard = useRef<HTMLDialogElement>(null);
  const [destination, setDestination] = useState<Page>("Home");
  const [page, setPage] = useState<Page>("Home");
  const salesSummary = useSalesSummary(page === "Home");
  const [paymentTarget, setPaymentTarget] = useState<Target>({direction:"receipt"});
  const [salesView, setSalesView] = useState<"new" | "credit" | "all">("all");
  const [newBill, setNewBill] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [promptResult, setPromptResult] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessNameMessage, setBusinessNameMessage] = useState("");
  const [workspaceName, setWorkspaceName] = useState(() => isTauri() ? "Loading workspace…" : "Desktop app required");
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceGeneration, setWorkspaceGeneration] = useState(0);

  useEffect(() => {
    if (!isTauri()) return;
    invoke<{ name: string }>("workspace_info")
      .then(info => setWorkspaceName(info.name))
      .catch(error => setWorkspaceError(String(error)));
    invoke<string>("business_name")
      .then(name => setBusinessName(name))
      .catch(error => setBusinessNameMessage(String(error)));
  }, [workspaceGeneration]);

  async function saveBusinessName() {
    if (!isTauri()) return;
    setBusinessNameMessage("");
    try {
      const saved = await invoke<string>("save_business_name", { name: businessName });
      setBusinessName(saved);
      setBusinessNameMessage("Business name saved in this workspace file.");
    } catch (error) {
      setBusinessNameMessage(String(error));
    }
  }

  async function chooseWorkspace(action: "new" | "open" | "save") {
    if (!isTauri()) {
      setWorkspaceError("Workspace files are available in the desktop app.");
      return;
    }
    if (main.current?.querySelector("form[data-editor]")) {
      setWorkspaceError("Finish or cancel the open form before switching workspace files.");
      return;
    }
    setWorkspaceError("");
    try {
      let selected: string | null;
      if (action === "open") {
        selected = await open({ multiple: false, filters: [{ name: "HISABIYA workspace", extensions: ["hisabiya"] }] });
        if (!selected) return;
        const info = await invoke<{ name: string }>("open_workspace_file", { path: selected });
        setWorkspaceName(info.name);
      } else {
        selected = await save({ defaultPath: action === "new" ? "My Business.hisabiya" : workspaceName, filters: [{ name: "HISABIYA workspace", extensions: ["hisabiya"] }] });
        if (!selected) return;
        const info = await invoke<{ name: string }>(action === "new" ? "create_workspace_file" : "save_workspace_as", { path: selected });
        setWorkspaceName(info.name);
      }
      setBusinessName("");
      setWorkspaceGeneration(value => value + 1);
      switchPage("Home");
    } catch (error) {
      setWorkspaceError(String(error));
    }
  }
  const [theme, setTheme] = useState<"light" | "dark" | "system">(() => {
    try {
      const saved = localStorage.getItem("hisabiya-theme");
      return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
    } catch {
      return "system";
    }
  });

  // Apply theme to <html> data-theme attribute and persist to localStorage.
  useEffect(() => {
    const html = document.documentElement;
    let resolved: "light" | "dark";

    if (theme === "system") {
      resolved = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } else {
      resolved = theme;
    }

    if (resolved === "dark") {
      html.setAttribute("data-theme", "dark");
    } else {
      html.setAttribute("data-theme", "light");
    }

    try {
      localStorage.setItem("hisabiya-theme", theme);
    } catch {
      // localStorage may be disabled in some environments.
    }
  }, [theme]);

  const matches = useMemo(() => {
    const query = prompt.trim().toLowerCase();
    if (!query) return [];
    const words = query.split(/\s+/).filter(Boolean);
    return commands
      .map((item) => {
        const haystack = `${item.title} ${item.detail} ${item.category}`.toLowerCase();
        return {
          ...item,
          score: words.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0),
        };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  }, [prompt]);

  // Keyboard shortcuts: Ctrl+K / ⌘K opens command search, Esc closes dialogs/dropdowns.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const isMac = navigator.platform.includes("Mac");
      const ctrlOrCmd = isMac ? event.metaKey : event.ctrlKey;

      if (ctrlOrCmd && event.key === "k") {
        event.preventDefault();
        setSuggestionsOpen(true);
      }

      if (event.key === "Escape") {
        if (discard.current?.open) {
          discard.current.close();
        }
        if (suggestionsOpen) {
          setSuggestionsOpen(false);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [suggestionsOpen]);

  // Dialog focus management: return focus to sidebar active button when closed.
  useEffect(() => {
    const dialog = discard.current;
    if (!dialog) return;

    function onClose() {
      const active = document.activeElement;
      if (dialog?.contains(active)) {
        const sidebarButton = document.querySelector<HTMLButtonElement>(
          ".workspace-sidebar button[aria-current='page']"
        );
        sidebarButton?.focus();
      }
    }

    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, []);

  // Protect data-entry forms when switching modules from either navigation area.
  function navigate(next: Page) {
    if (page === next) return;
    const editor = main.current?.querySelector("form[data-editor]");
    if (editor) {
      // A disabled submit button can also mean an incomplete journal.
      const busy = editor.getAttribute("aria-busy");
      if (busy === "true" || (busy === null && editor.querySelector("button[type=submit]:disabled, button:not([type]):disabled"))) return;
      setDestination(next);
      discard.current?.showModal();
      return;
    }
    switchPage(next);
  }

  function switchPage(next: Page) {
    setAddingProduct(false);
    setNewBill(false);
    setPaymentTarget({direction:"receipt"});
    setSalesView("all");
    setPage(next);
    setSuggestionsOpen(false);
    setPromptResult("");
  }

  // Jump directly to the selected outstanding invoice or bill.
  function settle(target: Target) {
    navigate("Payments");
    setPaymentTarget(target);
  }

  function executeCommand(command: (typeof commands)[number]) {
    navigate(command.page as Page);
    if (command.title === "Pay supplier") setPaymentTarget({direction:"payment"});
    setAddingProduct(command.title === "Add new product");
    if (command.page === "Sales") setSalesView(command.title === "Create sales invoice" ? "new" : command.title === "Check unpaid invoices" ? "credit" : "all");
    setNewBill(command.page === "Purchases");

    setPrompt("");
    setSuggestionsOpen(false);
  }

  function submitPrompt() {
    if (!prompt.trim()) return;
    const exact = commands.find(
      (item) => item.title.toLowerCase() === prompt.trim().toLowerCase()
    );
    if (exact) {
      executeCommand(exact);
      return;
    }
    setSuggestionsOpen(false);
    setPromptResult("Choose a suggested action to open a workspace area.");
  }

  function renderHome() {
    // Time-aware greeting based on the user's local time
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

    return (
      <div className="workspace-home">
        <header className="workspace-top">
          <div>
            <div className="eyebrow">YOUR WORKSPACE</div>
            <h1>{greeting}, welcome to Hisabiya.</h1>
            <p>Your business, organized in one place.</p>
          </div>
        </header>

        <section className="composer-section">
          <div className="composer-label">Find an action</div>
          <div className="chat-composer">
            <textarea
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                setSuggestionsOpen(true);
                setPromptResult("");
              }}
              onFocus={() => setSuggestionsOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSuggestionsOpen(false);
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (suggestionsOpen && matches.length > 0) {
                    executeCommand(matches[0]);
                  } else {
                    submitPrompt();
                  }
                }
              }}
              placeholder="Search actions, e.g. create sales invoice..."
              rows={2}
            />

            <div className="composer-footer">
              <span>Search for a task and choose a suggested action</span>
              <button className="send-btn" onClick={submitPrompt} aria-label="Submit command">
                ↑
              </button>
            </div>

            {suggestionsOpen && matches.length > 0 && (
              <div className="suggestions">
                <div className="suggestions-label">SUGGESTED ACTIONS</div>
                {matches.map((item) => (
                  <button key={item.title} onClick={() => executeCommand(item)}>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </span>
                    <span className="suggestion-tag">{item.category}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {promptResult && <div className="demo-notice">{promptResult}</div>}
          <div className="prompt-chips" aria-label="Quick actions">
            {[
              { label: "New sale", title: "Create sales invoice" },
              { label: "Inventory", title: "Check inventory stock" },
              { label: "Income statement", title: "Show income statement" },
            ].map(({ label, title }) => (
              <button
                className="prompt-chip"
                key={title}
                onClick={() => {
                  const command = commands.find((item) => item.title === title);
                  if (command) executeCommand(command);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Business Overview */}
        <section className="hisabiya-overview">
          <div className="hisabiya-overview-header">
            <div>
              <h2>Business overview</h2>
              <p>Your business at a glance</p>
            </div>

            <span className="hisabiya-period">
              This month
            </span>
          </div>

          <div className="hisabiya-overview-grid">
            {[
              {
                title: "Sales",
                icon: "↗",
                description: "This month · excluding VAT",
                amount: salesSummary?.[0] ?? "—",
              },
              {
                title: "Expenses",
                icon: "↘",
                description: "Business spending",
              },
              {
                title: "Inventory value",
                icon: "▣",
                description: "Current stock value",
              },
              {
                title: "Receivables",
                icon: "◎",
                description: "All outstanding credit sales",
                amount: salesSummary?.[1] ?? "—",
              },
            ].map((item) => (
              <div className="hisabiya-overview-card" key={item.title}>
                <div className="hisabiya-card-top">
                  <span>{item.title}</span>
                  <span className="hisabiya-card-icon">
                    {item.icon}
                  </span>
                </div>

                <div className="hisabiya-card-middle">
                  {item.title === "Inventory value" ? <StockValue /> : (
                    <>
                      <strong className="stock-total">{item.amount ?? "—"}</strong>
                      <p>{item.description}{item.amount ? "" : " · No records yet"}</p>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  function renderPage() {
    if (page === "Home") return renderHome();
    if (page === "Payments") return <Payments initial={paymentTarget} />;
    if (page === "Sales") return <Sales receive={id => settle({direction:"receipt",id})} initial={salesView} navigate={navigate} />;
    if (page === "Purchases") return <Purchases pay={id => settle({direction:"payment",id})} navigate={navigate} newBill={newBill} />;
    if (page === "Contacts") return <Contacts />;
    if (page === "Inventory") return <Inventory add={addingProduct} />;
    if (isBookPage(page)) return <Accounting page={page} />;
    if (page === "Transactions") return <Ledger />;
    if (page === "About") return <About back={() => navigate("Home")} />;

    return (
      <div className="content-page">
        <button className="back-btn" onClick={() => navigate("Home")}>
          ← Back to workspace
        </button>
        <h1>{page}</h1>
        <p className="page-description">{page === "NFRS" ? "Financial reporting for Nepalese businesses." : "Manage your local workspace preferences."}</p>

        {page === "NFRS" && (
          <section className="page-empty">
            <strong>NFRS reporting is not available in this build yet</strong>
            <p>The reporting work is in progress; the existing accounting screens remain available under Reports.</p>
          </section>
        )}

        {page === "Settings" && (
          <div className="settings-form">
            <label htmlFor="business-name">Business name</label>
            <div className="settings-business-name">
              <input id="business-name" value={businessName} maxLength={120} onChange={(e) => setBusinessName(e.target.value)} />
              <button type="button" onClick={() => void saveBusinessName()}>Save business name to this file</button>
              {businessNameMessage && <div className="workspace-file-error" role="status">{businessNameMessage}</div>}
            </div>
            <label htmlFor="currency">Currency</label>
            <input id="currency" value="NPR — Nepalese Rupee" readOnly />
            <label htmlFor="application">Application</label>
            <input id="application" value="HISABIYA Workspace" readOnly />
            <label htmlFor="theme">Theme</label>
            <select id="theme" value={theme} onChange={(e) => setTheme(e.target.value as "light" | "dark" | "system")}>
              <option value="system">System default</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
            <p>Theme preference is saved on this device. The business name is saved inside the open accounting file.</p>
            <section className="settings-workspace" aria-labelledby="workspace-files-heading">
              <h2 id="workspace-files-heading">Accounting file</h2>
              <p>Your books are stored in a local HISABIYA workspace file. Changes are saved automatically.</p>
              <div className="settings-workspace-current"><span>Current file</span><strong title={workspaceName}>{workspaceName}</strong></div>
              <div className="settings-workspace-actions">
                <button type="button" onClick={() => void chooseWorkspace("new")}>Create new file</button>
                <button type="button" onClick={() => void chooseWorkspace("open")}>Open file…</button>
                <button type="button" onClick={() => void chooseWorkspace("save")}>Save a copy as…</button>
              </div>
              {!isTauri() && <p>Open and create workspace files are available in the desktop app.</p>}
              {workspaceError && <div className="workspace-file-error" role="alert">{workspaceError}<button type="button" aria-label="Dismiss message" onClick={() => setWorkspaceError("")}>×</button></div>}
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <div className="app-shell">
        <Sidebar page={page} navigate={navigate} />
        <main id="main" ref={main} className="app-main" key={`${isBookPage(page) ? "book" : page}-${workspaceGeneration}`} aria-label={page}>
          {renderPage()}
        </main>
        <dialog ref={discard} className="discard-dialog" aria-labelledby="discard-title">
          <h2 id="discard-title">Leave {page}?</h2>
          <p>Unsaved changes in this form will be lost.</p>
          <div>
            <button autoFocus onClick={() => discard.current?.close()}>Keep editing</button>
            <button onClick={() => {
              discard.current?.close();
              switchPage(destination);
            }}>Discard and leave</button>
          </div>
        </dialog>
      </div>
    </>
  );
}

export default App;
