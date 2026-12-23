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

function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export default function Ledger() {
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
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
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
      } else {
        const lines = Array.from(form.querySelectorAll<HTMLElement>("[data-journal-line]")).map((row) => {
          const value = (name: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.value ?? "";
          return { account: Number(value("account")), debit: value("debit"), credit: value("credit") };
        });
        await invoke("post_split_entry", { date: values.date, memo: values.memo, lines });
      }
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

  async function reverseEntry(id: number) {
    if (!window.confirm(`Post a reversing transaction for journal entry #${id}? The original will remain unchanged.`)) return;
    const date = window.prompt("Reversal date (YYYY-MM-DD)", localToday());
    if (!date) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await invoke("reverse_manual_journal", { entryId: id, date });
      setData(await invoke<Snapshot>("ledger"));
      setMessage(`Journal entry #${id} reversed. The original was kept for the audit trail.`);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const matches = (row: (number | string | boolean | null)[]) =>
    row.join(" ").toLowerCase().includes(filter.trim().toLowerCase());
  // Filter once so the record count and displayed rows always agree.
  const rows = data?.entries.filter((row) =>
    matches([...row, row[6] === null ? "" : "Expense #" + row[6]]),
  );

  return (
    <div className="content-page ledger">
      <header>
        <div>
          <h1>Transactions</h1>
          <span>{data?.name} · Journal · NPR</span>
        </div>
        {data && !editing && (
          <div className="buttons">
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
                      "Correction",
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(
                    ([id, date, memo, debit, credit, amount, expense, reversalOf, manualJournal, reversed]) => (
                      <tr key={id}>
                        <td>{date}</td>
                        <td>
                          {memo}
                          {expense !== null && (
                            <small className="expense-ref">
                              Expense #{expense}
                            </small>
                          )}
                          {reversalOf !== null && <small className="expense-ref">Reversal of #{reversalOf}</small>}
                        </td>
                        <td>{debit}</td>
                        <td>{credit}</td>
                        <td>{money(amount)}</td>
                        <td>
                          {manualJournal && expense === null && reversalOf === null && !reversed && (
                            <button type="button" disabled={busy} onClick={() => void reverseEntry(id)}>Reverse</button>
                          )}
                          {reversed && <small>Reversed</small>}
                        </td>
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
