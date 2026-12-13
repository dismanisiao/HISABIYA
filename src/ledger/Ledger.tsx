import { EntryFields, AccountFields } from "./Fields";
import type { Snapshot } from "./types";
import { money } from "./format";
import { useEffect, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import "./ledger.css";

type Page = "Accounts" | "Transactions";
type Editor = "account" | "expense" | "manual";
const labels = {
  account: "Add account",
  expense: "Record expense",
  manual: "Manual entry",
};

export default function Ledger({
  page,
  navigate,
}: {
  page: Page;
  navigate: (page: Page | "Home" | "Reports" | "Purchases") => void;
}) {
  const accounts = page === "Accounts";
  const [data, setData] = useState<Snapshot>();
  const [editing, setEditing] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  const actions: Editor[] = accounts ? ["account"] : ["manual", "expense"];
  function openForm(editor: Editor) {
    setEditing(editor);
    setError("");
    setMessage("");
  }
  const other = accounts ? "Transactions" : "Accounts";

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
      if (editing === "account") {
        await invoke("create_account", values);
        confirmation = "Account created.";
      } else if (editing === "expense") {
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
  const accountRows = accounts ? data?.accounts.filter(matches) : [];
  const journalRows = accounts
    ? []
    : data?.entries.filter((row) =>
        matches([...row, row[6] === null ? "" : "Expense #" + row[6]]),
      );
  const rows = accounts ? accountRows : journalRows;
  return (
    <div className="content-page ledger">
      <nav>
        <button disabled={busy} onClick={() => navigate("Home")}>
          ← Workspace
        </button>
        <button disabled={busy} onClick={() => navigate("Reports")}>
          Trial balance
        </button>
        <button disabled={busy} onClick={() => navigate(other)}>
          {other} →
        </button>
      </nav>
      <header>
        <div>
          <h1>{page}</h1>
          <span>
            {data?.name} · {accounts ? "Chart of accounts" : "Journal"} · NPR
          </span>
        </div>
        {data && !editing && (
          <div className="buttons">
            {!accounts && (
              <button onClick={() => navigate("Purchases")}>Purchases</button>
            )}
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
        <form onSubmit={save}>
          <h2 className="wide">{labels[editing]}</h2>
          {accounts ? (
            <AccountFields />
          ) : (
            <EntryFields data={data} expense={editing === "expense"} />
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
            <button disabled={busy} className="primary">
              {busy
                ? "Saving…"
                : accounts
                  ? "Save account"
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
              placeholder={
                accounts
                  ? "Search code, name or type"
                  : "Search date, description or account"
              }
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <span>
              {rows?.length} {accounts ? "accounts" : "entries"}
            </span>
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
                    {(accounts
                      ? ["Code", "Account", "Type", "Balance (NPR)"]
                      : [
                          "Date",
                          "Description",
                          "Debit",
                          "Credit",
                          "Amount (NPR)",
                        ]
                    ).map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accounts
                    ? accountRows?.map(([id, code, name, kind, balance]) => (
                        <tr key={id}>
                          <td>{code}</td>
                          <td>{name}</td>
                          <td className="kind">{kind}</td>
                          <td>
                            {money(balance)}{" "}
                            {balance === "0"
                              ? ""
                              : BigInt(balance) > 0n
                                ? "Dr"
                                : "Cr"}
                          </td>
                        </tr>
                      ))
                    : journalRows?.map(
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
