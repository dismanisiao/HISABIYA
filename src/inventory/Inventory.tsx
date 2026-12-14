import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { money } from "../ledger/format";
import ProductForm from "./ProductForm";
import "../ledger/ledger.css";
import "./inventory.css";

type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  reorder: number;
  quantity: number;
  value: string;
  average: string | null;
  history: [
    date: string,
    journal: number,
    store: string,
    quantity: number,
    value: string,
    source: string,
  ][];
};

// Refresh when the workspace mounts after leaving the register.
export function StockValue() {
  const [value, setValue] = useState("—");
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<string>("stock_value")
        .then((raw) => {
          if (active) setValue("NPR " + money(raw));
        })
        .catch(() => {
          if (active) setValue("Unavailable");
        });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <strong className="stock-total">{value}</strong>
      <p>Current stock value</p>
    </>
  );
}

function RegisterRow({ item }: { item: Product }) {
  const [expanded, setExpanded] = useState(false);
  const low = item.quantity <= item.reorder;
  return (
    <>
      <tr className={expanded ? "selected" : ""}>
        <td>
          <button
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "▾" : "▸"} {item.sku}
          </button>
        </td>
        <td>
          {item.name}
          <small>{item.category}</small>
        </td>
        <td className={low ? "low" : ""}>
          {item.quantity} {item.unit}
          <small>{low ? "Reorder" : "In stock"}</small>
        </td>
        <td>{item.reorder}</td>
        <td>
          {money(item.value)}
          {item.average && (
            <small>
              Avg. {money(item.average)} / {item.unit}
            </small>
          )}
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={5} className="history">
            <strong>Stock movements · {item.name}</strong>
            {!item.history.length ? (
              <p>No movements recorded.</p>
            ) : (
              item.history.map(([date, journal, store, qty, value, source]) => (
                <div key={journal}>
                  <span>
                    {date} · Journal #{journal}
                  </span>
                  <span>
                    {source} · {store}
                  </span>
                  <b>
                    {qty > 0 ? "+" : ""}
                    {qty} {item.unit}
                  </b>
                  <b>
                    {value.startsWith("-") ? "−" : ""}NPR {money(value)}
                  </b>
                </div>
              ))
            )}
          </td>
        </tr>
      )}
    </>
  );
}

export default function Inventory({
  navigate,
  add,
}: {
  navigate: (page: "Home" | "Transactions") => void;
  add: boolean;
}) {
  const [items, setItems] = useState<Product[]>();
  const [filter, setFilter] = useState("");
  const [low, setLow] = useState(false);
  const [editing, setEditing] = useState(add);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  // Invalidate stale reads when a product is saved or the screen is closed.
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Product[]>("products")
        .then((rows) => {
          if (active) setItems(rows);
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    return () => {
      active = false;
    };
  }, [revision]);
  function refresh() {
    setError("");
    setItems(undefined);
    setRevision((n) => n + 1);
  }
  function saved(sku: string) {
    setEditing(false);
    setFilter("");
    setLow(false);
    setMessage(sku + " saved.");
    refresh();
  }
  const query = filter.trim().toLowerCase();
  const visible = items?.filter(
    (item) =>
      (!low || item.quantity <= item.reorder) &&
      [item.name, item.sku, item.category].some((field) =>
        field.toLowerCase().includes(query),
      ),
  );
  const total =
    visible?.reduce((sum, item) => sum + BigInt(item.value), 0n) ?? 0n;
  return (
    <div className="content-page ledger stock">
      <nav>
        <button disabled={busy} onClick={() => navigate("Home")}>
          ← Workspace
        </button>
        <button disabled={busy} onClick={() => navigate("Transactions")}>
          Transactions →
        </button>
      </nav>
      <header>
        <div>
          <h1>Inventory</h1>
          <span>Main Store · Select a SKU to see stock movements</span>
        </div>
        {items && !editing && (
          <button
            className="primary"
            onClick={() => {
              setEditing(true);
              setMessage("");
            }}
          >
            ＋ Add product
          </button>
        )}
      </header>
      {message && <p role="status">{message}</p>}
      {!isTauri() ? (
        <p>Open HISABIYA on your desktop to access stock records.</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </p>
      ) : !items ? (
        <p>Loading inventory…</p>
      ) : editing ? (
        <ProductForm
          cancel={() => setEditing(false)}
          saved={saved}
          busy={busy}
          setBusy={setBusy}
        />
      ) : (
        <>
          <div className="tools">
            <input
              type="search"
              placeholder="Search SKU, product or category"
              aria-label="Search inventory"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <button aria-pressed={low} onClick={() => setLow(!low)}>
              Needs reorder (
              {items.filter((p) => p.quantity <= p.reorder).length})
            </button>
          </div>
          {!visible?.length ? (
            <div className="empty">
              {items.length
                ? "No products match these filters."
                : "Add your first product to start tracking stock."}
            </div>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>On hand</th>
                    <th>Reorder at</th>
                    <th>Value (NPR)</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <RegisterRow key={item.id} item={item} />
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={4}>
                      {visible.length} of {items.length} products · Visible
                      stock value
                    </th>
                    <th>{money(total.toString())}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
