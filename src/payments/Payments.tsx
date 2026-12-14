import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Target, Register, Posted } from "./model";
import PaymentForm from "./PaymentForm";
import { money } from "../ledger/format";
import "../ledger/ledger.css";
import "./payments.css";

function HistoryRow({ record: r }: { record: Posted }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr>
        <td>{r.date}</td>
        <td>
          <button
            className="reference"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "▾" : "▸"}{" "}
            {r.direction === "receipt" ? "Receipt" : "Payment"} #{r.id}
          </button>
        </td>
        <td>{r.name}</td>
        <td>{r.method}</td>
        <td>{money(r.amount)}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} className="allocation-history">
            <strong>Journal #{r.journal}</strong>
            {r.reference && <p>{r.reference}</p>}
            {r.lines.map(([ref, value]) => (
              <div key={ref}>
                {ref}
                <strong>NPR {money(value)}</strong>
              </div>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

const tabs = {
  receipt: "Customer receipts",
  payment: "Supplier payments",
  history: "History",
};
export default function Payments({ initial }: { initial: Target }) {
  const [tab, setTab] = useState<keyof typeof tabs>(initial.direction);
  const [selected, setSelected] = useState(initial.id);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Register>();
  // Reload balances after posting without keeping the previous confirmation active.
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Register>("payment_register")
        .then((r) => {
          if (active) setData(r);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    return () => {
      active = false;
    };
  }, [revision]);
  function reload() {
    setData(undefined);
    setError("");
    setRevision((n) => n + 1);
  }
  function saved(id: number) {
    setMessage(
      (tab === "receipt" ? "Receipt" : "Payment") + " #" + id + " posted.",
    );
    setQuery("");
    setSelected(undefined);
    setTab("history");
    reload();
  }
  const match = (...fields: string[]) =>
    fields.some((t) => t.toLowerCase().includes(query.trim().toLowerCase()));
  const chosen = data?.documents.find(
    (d) => d.direction === tab && d.id === selected,
  );
  const docs =
    data?.documents.filter(
      (d) => d.direction === tab && match(d.reference, d.name, d.date),
    ) ?? [];
  const history =
    data?.history.filter((r) =>
      match(
        r.name,
        r.date,
        r.reference,
        r.method,
        r.direction,
        "#" + r.id,
        ...r.lines.map(([ref]) => ref),
      ),
    ) ?? [];
  const receipt = tab === "receipt";
  return (
    <div className="content-page ledger payments">
      <header>
        <div>
          <h1>Payments</h1>
          <span>Customer receipts and supplier payments · NPR</span>
        </div>
      </header>
      {message && <p role="status">{message}</p>}
      {!isTauri() ? (
        <p>Open HISABIYA on your desktop to access payments.</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      ) : !data ? (
        <p>Loading balances…</p>
      ) : chosen ? (
        <PaymentForm
          selected={chosen}
          documents={data.documents}
          cancel={() => setSelected(undefined)}
          saved={saved}
        />
      ) : (
        <>
          <div className="payment-tabs">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  setTab(t);
                  setQuery("");
                  setMessage("");
                  setSelected(undefined);
                }}
              >
                {tabs[t]}
              </button>
            ))}
          </div>
          <div className="tools">
            <input
              type="search"
              placeholder="Search contact, date or reference"
              aria-label="Search payments"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {tab === "history" ? (
              <span>{history.length} records</span>
            ) : (
              <strong>
                Shown due · NPR{" "}
                {money(String(docs.reduce((t, d) => t + BigInt(d.due), 0n)))}
              </strong>
            )}
          </div>
          {tab === "history" ? (
            history.length ? (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Reference</th>
                      <th>Contact</th>
                      <th>Account</th>
                      <th>Amount (NPR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((r) => (
                      <HistoryRow key={r.id} record={r} />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty">
                {query
                  ? "No matches."
                  : "Posted payments and receipts will appear here."}
              </div>
            )
          ) : docs.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{receipt ? "Customer" : "Supplier"}</th>
                    <th>{receipt ? "Invoice" : "Bill"}</th>
                    <th>Total</th>
                    <th>Due</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td>
                        {d.name}
                        <small>#{d.contact}</small>
                      </td>
                      <td>
                        {d.reference}
                        <small>{d.date}</small>
                      </td>
                      <td>{money(d.total)}</td>
                      <td>
                        <strong>{money(d.due)}</strong>
                      </td>
                      <td>
                        <button onClick={() => setSelected(d.id)}>
                          {receipt ? "Receive" : "Pay"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              {query
                ? "No matches."
                : receipt
                  ? "No outstanding customer invoices."
                  : "No outstanding supplier bills."}
            </div>
          )}
        </>
      )}
    </div>
  );
}
