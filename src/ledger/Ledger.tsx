import { EntryFields } from "./Fields";
import type { Snapshot } from "./types";
import { money } from "./format";
import { useEffect, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import "./ledger.css";

type Editor = "expense" | "manual";
const labels = {
  expense: "Record expense",
  manual: "Manual entry",
};

export default function Ledger({
  navigate,
}: {
  navigate: (
    page: "Accounts" | "Home" | "Reports" | "Purchases" | "Sales" | "Payments",
  ) => void;
}) {
  const [data, setData] = useState<Snapshot>();
  const [editing, setEditing] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  const actions: Editor[] = ["manual", "expense"];
  function openForm(editor: Editor) {
    setEditing(editor);
    setError("");
    setMessage("");
  }

  // Ignore late responses after leaving a screen.
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Snapshot>("ledger")
        .then((value) => {
          if (active) setData(value);
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !editing) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let confirmation = "Journal entry posted.";
      if (editing === "expense") {
        // Submit business fields only. Rust determines how to post the payment.
        const id = await invoke<number>("record_expense", {
          expense: {
            ...values,
            category: Number(values.category),
            payment: Number(values.payment),
          },
        });
        confirmation = "Expense #" + id + " recorded.";
      } else
        await invoke("post_entry", {
          ...values,
          debit: Number(values.debit),
          credit: Number(values.credit),
        });
      // Close the form before refreshing so a failed read never suggests reposting.
      setEditing(null);
      setFilter("");
      setMessage(confirmation);
      setData(undefined);
      setData(await invoke<Snapshot>("ledger"));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const matches = (row: (number | string | null)[]) =>
    row.join(" ").toLowerCase().includes(filter.trim().toLowerCase());
  // Filter once so the record count and displayed rows always agree.
  const rows = data?.entries.filter((row) =>
    matches([...row, row[6] === null ? "" : "Expense #" + row[6]]),
  );

  return (
    <div className="content-page ledger">
      <nav>
        <button disabled={busy} onClick={() => navigate("Home")}>
          ← Workspace
        </button>
        <button disabled={busy} onClick={() => navigate("Reports")}>
          Trial balance
        </button>
        <button disabled={busy} onClick={() => navigate("Accounts")}>
          Accounts →
        </button>
      </nav>
      <header>
        <div>
          <h1>Transactions</h1>
          <span>{data?.name} · Journal · NPR</span>
        </div>
        {data && !editing && (
          <div className="buttons">
            <button onClick={() => navigate("Sales")}>Sales</button>
            <button onClick={() => navigate("Purchases")}>Purchases</button>
            <button onClick={() => navigate("Payments")}>Payments</button>
            {actions.map((editor) => (
              <button
                key={editor}
                className={editor === "manual" ? "" : "primary"}
                onClick={() => openForm(editor)}
              >
                {labels[editor]}
              </button>
            ))}
          </div>
        )}
      </header>
      {!isTauri() ? (
        <p>Open HISABIYA in the desktop app to access the local ledger.</p>
      ) : (
        !data && !error && <p>Loading ledger…</p>
      )}
      {message && <p role="status">{message}</p>}
      {editing && data && (
        <form data-editor="" onSubmit={save}>
          <h2 className="wide">{labels[editing]}</h2>
          <EntryFields data={data} expense={editing === "expense"} />
          <div className="wide buttons">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setError("");
              }}
            >
              Cancel
            </button>
            <button disabled={busy} className="primary">
              {busy
                ? "Saving…"
                : editing === "expense"
                  ? "Post expense"
                  : "Post entry"}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="tools">
            <input
              type="search"
              aria-label="Search ledger"
              placeholder="Search date, description or account"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <span>{rows?.length} entries</span>
          </div>
          {!rows?.length ? (
            <div className="empty">
              {filter
                ? "No matching records."
                : "No entries yet. Record a paid expense or add a manual entry."}
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Date",
                      "Description",
                      "Debit",
                      "Credit",
                      "Amount (NPR)",
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(
                    ([id, date, memo, debit, credit, amount, expense]) => (
                      <tr key={id}>
                        <td>{date}</td>
                        <td>
                          {memo}
                          {expense !== null && (
                            <small className="expense-ref">
                              Expense #{expense}
                            </small>
                          )}
                        </td>
                        <td>{debit}</td>
                        <td>{credit}</td>
                        <td>{money(amount)}</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
