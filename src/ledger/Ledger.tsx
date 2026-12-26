import { initialLines, summarize } from "./journal";
import { JournalLines } from "./JournalLines";
import { ExpenseFields } from "./Fields";
import type { Snapshot } from "./types";
import { localDate, money } from "./format";
import { useEffect, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import "./ledger.css";

type Editor = "expense" | "manual";
const labels = {
  expense: "Record expense",
  manual: "Manual entry",
};

export default function Ledger() {
  const [data, setData] = useState<Snapshot>();
  const [editing, setEditing] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  const [lines, setLines] = useState(initialLines);
  const summary = summarize(lines);
  const invalid = editing === "manual" && (!summary.complete || summary.difference !== 0n);
  const actions: Editor[] = ["manual", "expense"];
  function openForm(editor: Editor) {
    setLines(initialLines());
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
    if (busy || !editing || invalid) return;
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
          lines: lines.map(({ account, amount, side }) => ({
            account: Number(account), amount, side,
          })),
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
        <form data-editor="" aria-busy={busy} onSubmit={save}>
          <h2 className="wide">{labels[editing]}</h2>
          {editing === "expense" ? <ExpenseFields data={data} /> : (
            <>
              <label>
                Date
                <input required type="date" name="date" defaultValue={localDate()} />
              </label>
              <label>
                Description
                <input required name="memo" maxLength={200} placeholder="What was this entry for?" />
              </label>
              <label className="wide">
                Reference (optional)
                <input name="reference" maxLength={60} placeholder="Receipt or document number" />
              </label>
              <JournalLines accounts={data.accounts} lines={lines} update={setLines} summary={summary} />
            </>
          )}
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
            <button type="submit" disabled={busy || invalid} className="btn--primary">
              {busy ? "Saving…" : editing === "expense" ? "Post expense" : "Post entry"}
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
              placeholder="Search voucher, reference, date or account"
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
                      "Voucher",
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
                    ([id, date, memo, debit, credit, amount, expense, voucher, reference]) => (
                      <tr key={id}>
                        <td>{date}</td>
                        <td>
                          {voucher}
                          {reference && <small className="expense-ref">Ref. {reference}</small>}
                        </td>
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
