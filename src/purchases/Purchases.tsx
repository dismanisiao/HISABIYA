import { paymentStatus } from "../payments/model";
import { useState, useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Contact } from "../contacts/model";
import { money } from "../ledger/format";
import TradeForm from "../trade/TradeForm";
import type { Product } from "../trade/model";
import type { Receipt } from "./model";
import "../ledger/ledger.css";
import "./purchases.css";

function ReceiptRow({
  bill,
  pay,
}: {
  bill: Receipt;
  pay: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr>
        <td>{bill.date}</td>
        <td>
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "▾" : "▸"} {bill.reference}
          </button>
        </td>
        <td>{bill.supplier}</td>
        <td>
          {paymentStatus(bill)}
          {bill.due !== "0" && <small>Due {money(bill.due)}</small>}
        </td>
        <td>{money(bill.total)}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} className="receipt">
            <strong>Purchase #{bill.id} · Main Store</strong>
            {bill.lines.map(([product, unit, qty, cost]) => (
              <div key={product}>
                <span>{product}</span>
                <span>
                  {qty} {unit} × {money(cost)}
                </span>
                <strong>{money(String(BigInt(qty) * BigInt(cost)))}</strong>
              </div>
            ))}
            <div>
              <span>Recoverable VAT</span>
              <strong>{money(bill.vat)}</strong>
            </div>
            {bill.payment === "Credit" && (
              <div>
                <strong>Balance due · NPR {money(bill.due)}</strong>
                {bill.due !== "0" && (
                  <button className="pay" onClick={() => pay(bill.id)}>
                    Pay supplier
                  </button>
                )}
              </div>
            )}
            {bill.notes && <p>{bill.notes}</p>}
          </td>
        </tr>
      )}
    </>
  );
}

type Directory = {
  products: Product[];
  suppliers: Contact[];
  bills: Receipt[];
};
type Props = {
  navigate: (page: "Home" | "Inventory" | "Contacts" | "Transactions") => void;
  newBill: boolean;
  pay: (id: number) => void;
};

export default function Purchases({ navigate, newBill, pay }: Props) {
  const [data, setData] = useState<Directory>();
  const [editing, setEditing] = useState(newBill);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  // Do not offer a bill form until the supplier and product lists are available.
  useEffect(() => {
    let active = true;
    if (isTauri())
      Promise.all([
        invoke<Product[]>("products"),
        invoke<Contact[]>("list_contacts"),
        invoke<Receipt[]>("purchase_history"),
      ])
        .then(([products, contacts, bills]) => {
          if (active)
            setData({
              products,
              suppliers: contacts.filter((c) => c.supplier),
              bills,
            });
        })
        .catch((reason) => {
          if (active) setError(String(reason));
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
    setMessage("Purchase #" + id + " posted.");
    setEditing(false);
    setQuery("");
    reload();
  }
  const ready = data && data.suppliers.length > 0 && data.products.length > 0;
  const visible = data?.bills.filter((b) =>
    [
      b.supplier,
      b.reference,
      b.date,
      b.payment,
      b.notes,
      ...b.lines.map((l) => l[0]),
    ].some((field) => field.toLowerCase().includes(query.trim().toLowerCase())),
  );
  return (
    <div className="content-page ledger purchases">
      <nav>
        <button disabled={busy} onClick={() => navigate("Transactions")}>
          ← Transactions
        </button>
        <button disabled={busy} onClick={() => navigate("Home")}>
          Workspace
        </button>
      </nav>
      <header>
        <div>
          <h1>Purchases</h1>
          <span>Main Store · Supplier bills · NPR</span>
        </div>
        {ready && !editing && (
          <button
            className="primary"
            onClick={() => {
              setEditing(true);
              setMessage("");
            }}
          >
            ＋ New purchase
          </button>
        )}
      </header>
      {message && <p role="status">{message}</p>}
      {!isTauri() ? (
        <p>Open HISABIYA on your desktop to record purchases.</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      ) : !data ? (
        <p>Loading purchases…</p>
      ) : !ready ? (
        <div className="empty">
          Add a supplier and a product before recording a purchase.
          <div className="tools">
            {!data.suppliers.length && (
              <button onClick={() => navigate("Contacts")}>
                Open Contacts
              </button>
            )}
            {!data.products.length && (
              <button onClick={() => navigate("Inventory")}>
                Open Inventory
              </button>
            )}
          </div>
        </div>
      ) : editing ? (
        <TradeForm
          mode="purchase"
          products={data.products}
          contacts={data.suppliers}
          busy={busy}
          setBusy={setBusy}
          cancel={() => setEditing(false)}
          saved={saved}
        />
      ) : (
        <>
          <div className="tools">
            <input
              aria-label="Search purchases"
              type="search"
              placeholder="Search bill, supplier or product"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span>
              {visible?.length} bills · Select a reference for details
            </span>
          </div>
          {!visible?.length ? (
            <div className="empty">
              {query
                ? "No matching bills."
                : "No purchases yet. Choose New purchase to enter a supplier bill."}
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Reference</th>
                    <th>Supplier</th>
                    <th>Payment</th>
                    <th>Total (NPR)</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((bill) => (
                    <ReceiptRow pay={pay} key={bill.id} bill={bill} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
