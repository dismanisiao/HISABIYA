import { paymentStatus } from "../payments/model";
import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { money } from "../ledger/format";
import type { Contact } from "../contacts/model";
import type { Product } from "../trade/model";
import TradeForm from "../trade/TradeForm";
import { type Invoice, numberOf } from "./model";
import InvoiceView from "./InvoiceView";
import "../ledger/ledger.css";
import "./sales.css";

type Props = {
  receive: (id: number) => void;
  initial: "new" | "all" | "credit";
  navigate: (
    page: "Transactions" | "Inventory" | "Contacts" | "Purchases",
  ) => void;
};
type Data = {
  hasSupplier: boolean;
  customers: Contact[];
  products: Product[];
  history: Invoice[];
};

export default function Sales({ initial, navigate, receive }: Props) {
  const [editing, setEditing] = useState(initial === "new");
  const [selected, setSelected] = useState<number>();
  const [data, setData] = useState<Data>();
  const [credit, setCredit] = useState(initial === "credit");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  // Load current quantities again after a confirmed sale. History stays accessible even at zero stock.
  useEffect(() => {
    let active = true;
    if (isTauri())
      Promise.all([
        invoke<Contact[]>("list_contacts"),
        invoke<Product[]>("products"),
        invoke<Invoice[]>("sales_history"),
      ])
        .then(([contacts, products, history]) => {
          if (active)
            setData({
              hasSupplier: contacts.some((c) => c.supplier),
              customers: contacts.filter((c) => c.customer),
              products,
              history,
            });
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    return () => {
      active = false;
    };
  }, [revision]);
  function refresh() {
    setData(undefined);
    setError("");
    setRevision((n) => n + 1);
  }
  function saved(id: number) {
    setEditing(false);
    setSelected(id);
    setQuery("");
    setCredit(false);
    refresh();
  }
  const inStock = data?.products.some((p) => p.quantity > 0);
  const current = data?.history.find((i) => i.id === selected);
  const filtered = data?.history.filter(
    (i) =>
      (!credit || i.due !== "0") &&
      [
        numberOf(i.id),
        i.customer,
        i.date,
        i.payment,
        ...i.lines.map((l) => l[0]),
      ].some((t) => t.toLowerCase().includes(query.trim().toLowerCase())),
  );
  return (
    <div className="content-page ledger sales">
      <header>
        <div>
          <h1>Sales</h1>
          <span>Main Store · Customer invoices · NPR</span>
        </div>
        {data && !editing && !current && (
          <button className="primary" onClick={() => setEditing(true)}>
            ＋ New invoice
          </button>
        )}
      </header>
      {!isTauri() ? (
        <p>Open HISABIYA on your desktop to record sales.</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </p>
      ) : !data ? (
        <p>Loading sales…</p>
      ) : current ? (
        <InvoiceView
          receive={receive}
          invoice={current}
          close={() => setSelected(undefined)}
        />
      ) : editing ? (
        !data.customers.length || !inStock ? (
          <div className="empty">
            {!data.customers.length && (
              <p>Add a contact with the Customer role to invoice a sale.</p>
            )}
            {!data.products.length ? (
              <p>
                Add a product with opening stock or record a purchase after
                adding it.
              </p>
            ) : (
              !inStock && (
                <p>
                  {data.customers.length > 0 && "Your customer list is ready. "}
                  {data.products.length === 1
                    ? "Your product has"
                    : "All " + data.products.length + " products have"}{" "}
                  zero available stock.
                  {data.hasSupplier
                    ? " Record a purchase bill to receive stock before selling."
                    : " Add a supplier in Customers & suppliers, then record the stock received in Purchase bills."}
                </p>
              )
            )}
            <div className="tools">
              {!data.customers.length && (
                <button onClick={() => navigate("Contacts")}>
                  Add a customer
                </button>
              )}
              {!data.products.length ? (
                <button onClick={() => navigate("Inventory")}>
                  Add a product
                </button>
              ) : (
                !inStock &&
                (data.hasSupplier ? (
                  <button onClick={() => navigate("Purchases")}>
                    Record a purchase
                  </button>
                ) : (
                  <button onClick={() => navigate("Contacts")}>
                    Add a supplier
                  </button>
                ))
              )}
              <button onClick={() => setEditing(false)}>
                Back to invoices
              </button>
            </div>
          </div>
        ) : (
          <TradeForm
            mode="sale"
            contacts={data.customers}
            products={data.products}
            busy={busy}
            setBusy={setBusy}
            cancel={() => setEditing(false)}
            saved={saved}
          />
        )
      ) : (
        <>
          <div className="tools">
            <input
              type="search"
              aria-label="Search sales"
              placeholder="Search invoice, customer or product"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button aria-pressed={credit} onClick={() => setCredit(!credit)}>
              Outstanding ({data.history.filter((i) => i.due !== "0").length})
            </button>
          </div>
          {!filtered?.length ? (
            <div className="empty">
              {query || credit
                ? "No invoices match these filters."
                : "Choose New invoice to record your first sale."}
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th>Total (NPR)</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((i) => (
                    <tr key={i.id}>
                      <td>{i.date}</td>
                      <td>
                        <button
                          className="invoice-link"
                          onClick={() => setSelected(i.id)}
                        >
                          {numberOf(i.id)}
                        </button>
                      </td>
                      <td>{i.customer}</td>
                      <td>
                        {paymentStatus(i)}
                        {i.due !== "0" && <small>Due {money(i.due)}</small>}
                      </td>
                      <td>{money(i.total)}</td>
                    </tr>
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
