import { Sidebar, type Page } from "./workspace/Sidebar";
import Purchases from "./purchases/Purchases";
import Contacts from "./contacts/Contacts";
import Inventory, { StockValue } from "./inventory/Inventory";
import Accounting from "./ledger/Accounting";
import { isBookPage } from "./ledger/statements";
import Ledger from "./ledger/Ledger";

import { useMemo, useRef, useState } from "react";
import "./App.css";

const commands = [
  { title: "Create sales invoice", detail: "Start a customer invoice", category: "Sales", page: "Transactions" },
  { title: "View sales transactions", detail: "Browse your transactions", category: "Sales", page: "Transactions" },
  { title: "Check unpaid invoices", detail: "Review outstanding invoices", category: "Sales", page: "Transactions" },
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
  const [newBill, setNewBill] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [promptResult, setPromptResult] = useState("");
  const [businessName, setBusinessName] = useState("Kathmandu Mini Mart");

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

  // Protect data-entry forms when switching modules from either navigation area.
  function navigate(next: Page) {
    if (page === next) return;
    const editor = main.current?.querySelector("form[data-editor]");
    if (editor) {
      if (editor.querySelector("button[type=submit]:disabled, button:not([type]):disabled")) return;
      setDestination(next);
      discard.current?.showModal();
      return;
    }
    switchPage(next);
  }

  function switchPage(next: Page) {
    setAddingProduct(false);
    setNewBill(false);
    setPage(next);
    setSuggestionsOpen(false);
    setPromptResult("");
  }

  function executeCommand(command: (typeof commands)[number]) {
    navigate(command.page as Page);
    setAddingProduct(command.title === "Add new product");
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
    return (
      <div className="workspace-home">
        <header className="workspace-top">
          <div>
            <div className="eyebrow">YOUR WORKSPACE</div>
            <h1>Good evening, welcome to Hisabiya.</h1>
            <p>Your business, organized in one place.</p>
          </div>
        </header>

        <section className="composer-section">
          <div className="composer-label">✧ Ask Hisabiya</div>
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
              placeholder="Ask anything about your business..."
              rows={2}
            />

            <div className="composer-footer">
              <span>Your AI accounting workspace</span>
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
          <div className="prompt-chips">
            {["Record a sale", "Check inventory", "Monthly profit"].map((item) => (
              <button key={item} onClick={() => setPrompt(item)}>{item}</button>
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
                description: "Total revenue",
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
                description: "Customer balances",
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
                      <strong>—</strong>
                      <p>{item.description} · No records yet</p>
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
    if (page === "Purchases") return <Purchases navigate={navigate} newBill={newBill} />;
    if (page === "Contacts") return <Contacts back={() => navigate("Home")} />;
    if (page === "Inventory") return <Inventory add={addingProduct} navigate={navigate} />;
    if (isBookPage(page)) return <Accounting page={page} navigate={navigate} />;
    if (page === "Transactions") return <Ledger navigate={navigate} />;

    return (
      <div className="content-page">
        <button className="back-btn" onClick={() => navigate("Home")}>
          ← Back to workspace
        </button>
        <h1>{page === "NFRS" ? "NFRS Statements" : page}</h1>
        <p className="page-description">A clean workspace for your {page.toLowerCase()} data.</p>

        {page !== "Settings" && (
          <section className="page-empty">
            <strong>No {page.toLowerCase()} yet</strong>
            <p>This area is ready for the interface. Data entry will be added later.</p>
          </section>
        )}

        {page === "Settings" && (
          <div className="settings-form">
            <label>Business name</label>
            <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            <label>Currency</label>
            <input value="NPR — Nepalese Rupee" readOnly />
            <label>Application</label>
            <input value="HISABIYA Workspace" readOnly />
            <p>These settings are temporary and reset when the app reloads.</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} navigate={navigate} />
      <main ref={main} className="app-main" key={isBookPage(page) ? "book" : page} aria-label={page}>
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
  );
}

export default App;
