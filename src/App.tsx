import { ActionBar } from "./workspace/ActionBar";
import Nfrs from "./nfrs/Nfrs";
import Payments from "./payments/Payments";
import type { Target } from "./payments/model";
import Sales from "./sales/Sales";
import type { Page } from "./workspace/pages";
import Purchases from "./purchases/Purchases";
import Contacts from "./contacts/Contacts";
import Inventory from "./inventory/Inventory";
import { Dashboard } from "./workspace/Dashboard";
import { CommandPalette } from "./workspace/CommandPalette";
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
  const history = useRef<{ page: Page; reportTab: number; customersOnly: boolean }[]>([]);
  const [destination, setDestination] = useState<{ page: Page; back: boolean }>({ page: "Home", back: false });
  const [reportTab, setReportTab] = useState(0);
  const [customersOnly, setCustomersOnly] = useState(false);
  const [page, setPage] = useState<Page>("Home");
  const [paymentTarget, setPaymentTarget] = useState<Target>({direction:"receipt"});
  const [salesView, setSalesView] = useState<"new" | "credit" | "all">("all");
  const [newBill, setNewBill] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [businessNameMessage, setBusinessNameMessage] = useState("");
  const [workspaceName, setWorkspaceName] = useState(() => isTauri() ? "Loading workspace…" : "Desktop app required");
  const [workspacePath, setWorkspacePath] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceGeneration, setWorkspaceGeneration] = useState(0);

  useEffect(() => {
    if (!isTauri()) return;
    invoke<{ name: string; path: string }>("workspace_info")
      .then(info => { setWorkspaceName(info.name); setWorkspacePath(info.path); })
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
        const info = await invoke<{ name: string; path: string }>("open_workspace_file", { path: selected });
        setWorkspaceName(info.name);
        setWorkspacePath(info.path);
      } else {
        selected = await save({ defaultPath: action === "new" ? "My Business.hisabiya" : workspaceName, filters: [{ name: "HISABIYA workspace", extensions: ["hisabiya"] }] });
        if (!selected) return;
        const info = await invoke<{ name: string; path: string }>(action === "new" ? "create_workspace_file" : "save_workspace_as", { path: selected });
        setWorkspaceName(info.name);
        setWorkspacePath(info.path);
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
    if (!query) return commands.slice(0, 8);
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

      if (ctrlOrCmd && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPrompt("");
        setCommandOpen(true);
      }
      if (event.key === "Escape") setCommandOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Protect data-entry forms when switching modules.
  function navigate(next: Page, back = false) {
    if (page === next) return;
    const editor = main.current?.querySelector("form[data-editor]");
    if (editor) {
      // A disabled submit button can also mean an incomplete journal.
      const busy = editor.getAttribute("aria-busy");
      if (busy === "true" || (busy === null && editor.querySelector("button[type=submit]:disabled, button:not([type]):disabled"))) return;
      setDestination({ page: next, back });
      discard.current?.showModal();
      return;
    }
    switchPage(next, back);
  }

  function switchPage(next: Page, back = false) {
    const previous = back ? history.current.pop() : undefined;
    if (next === "Home") history.current = [];
    else if (!back) history.current.push({ page, reportTab, customersOnly });
    setAddingProduct(false);
    setNewBill(false);
    setPaymentTarget({direction:"receipt"});
    setSalesView("all");
    setReportTab(previous?.reportTab ?? 0);
    setCustomersOnly(previous?.customersOnly ?? false);
    setPage(next);
    setCommandOpen(false);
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
    setCommandOpen(false);
  }

  function renderHome() {
    return (
      <Dashboard
        businessName={businessName}
        workspacePath={workspacePath}
        onNavigate={(next, tab = 0) => {
          navigate(next);
          setReportTab(tab);
          setCustomersOnly(next === "Contacts");
        }}
      />
    );
  }

  function renderPage() {
    if (page === "Home") return renderHome();
    if (page === "NFRS") return <Nfrs initialTab={reportTab} />;
    if (page === "Payments") return <Payments initial={paymentTarget} />;
    if (page === "Sales") return <Sales receive={id => settle({direction:"receipt",id})} initial={salesView} navigate={navigate} />;
    if (page === "Purchases") return <Purchases pay={id => settle({direction:"payment",id})} navigate={navigate} newBill={newBill} />;
    if (page === "Contacts") return <Contacts customersOnly={customersOnly} />;
    if (page === "Inventory") return <Inventory add={addingProduct} />;
    if (isBookPage(page)) return <Accounting page={page} />;
    if (page === "Transactions") return <Ledger />;
    if (page === "About") return <About />;

    return (
      <div className="content-page">
        <h1>{page}</h1>
        <p className="page-description">Manage your local workspace preferences.</p>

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
        <main id="main" ref={main} className="app-main" key={`${isBookPage(page) ? "book" : page}-${workspaceGeneration}-${workspacePath}`} aria-label={page}>
          {page !== "Home" && (
            <button className="page-back" aria-label="Go back" title="Go back"
              onClick={() => navigate(history.current.at(-1)?.page ?? "Home", true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 12H4m7-7-7 7 7 7" />
              </svg>
            </button>
          )}
          {renderPage()}
        </main>
        <dialog ref={discard} className="discard-dialog" aria-labelledby="discard-title">
          <h2 id="discard-title">Leave {page}?</h2>
          <p>Unsaved changes in this form will be lost.</p>
          <div>
            <button autoFocus onClick={() => discard.current?.close()}>Keep editing</button>
            <button onClick={() => {
              discard.current?.close();
              switchPage(destination.page, destination.back);
            }}>Discard and leave</button>
          </div>
        </dialog>
      </div>
      <ActionBar onHome={page === "Home" ? undefined : () => navigate("Home")} onSearch={value => { setPrompt(value); setCommandOpen(true); }} />
      <CommandPalette
        open={commandOpen}
        query={prompt}
        matches={matches}
        onQuery={setPrompt}
        onClose={() => setCommandOpen(false)}
        onSelect={command => executeCommand(command)}
      />
    </>
  );
}

export default App;
