import { useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { localDate, money } from "../ledger/format";

// Preview the gross contribution with exact paisa. Rust validates and posts it.
function preview(quantity: string, cost: string) {
  if (!/^\d{1,9}$/.test(quantity) || !/^\d{1,12}([.]\d{1,2})?$/.test(cost))
    return "—";
  const [whole, fraction = ""] = cost.split(".");
  return money(
    String(BigInt(quantity) * BigInt(whole + fraction.padEnd(2, "0"))),
  );
}

export default function ProductForm({
  cancel,
  saved,
  busy,
  setBusy,
}: {
  cancel: () => void;
  saved: (sku: string) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [opening, setOpening] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const { sku, name, category, unit, reorder, date } = Object.fromEntries(
      new FormData(event.currentTarget),
    );
    setBusy(true);
    setError("");
    try {
      await invoke("create_product", {
        product: {
          sku,
          name,
          category,
          unit,
          reorder: Number(reorder),
          opening: opening ? { date, quantity: Number(quantity), cost } : null,
        },
      });
      saved(String(sku).trim());
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-editor="" onSubmit={submit}>
      <h2 className="wide">New product</h2>
      <label>
        Product name
        <input
          name="name"
          required
          autoFocus
          maxLength={100}
          placeholder="e.g. Black tea"
        />
      </label>
      <label>
        SKU
        <input name="sku" required maxLength={40} placeholder="e.g. TEA-250" />
      </label>
      <label>
        Category (optional)
        <input name="category" maxLength={60} placeholder="e.g. Groceries" />
      </label>
      <label>
        Base unit
        <input
          name="unit"
          required
          maxLength={24}
          defaultValue="Piece"
          list="units"
        />
      </label>
      <datalist id="units">
        {["Piece", "Box", "Bottle", "Packet", "Bag"].map((unit) => (
          <option key={unit}>{unit}</option>
        ))}
      </datalist>
      <label>
        Reorder level
        <input
          required
          name="reorder"
          type="number"
          min="0"
          max="999999999"
          defaultValue="0"
        />
      </label>
      <label className="wide contribution">
        <input
          type="checkbox"
          checked={opening}
          onChange={(e) => setOpening(e.target.checked)}
        />{" "}
        Include opening stock contributed by the owner
      </label>
      {opening && (
        <>
          <label>
            Quantity (whole units)
            <input
              required
              type="number"
              min="1"
              max="999999999"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <label>
            Unit cost (NPR)
            <input
              required
              inputMode="decimal"
              pattern="[0-9]{1,12}([.][0-9]{1,2})?"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="0.00"
            />
          </label>
          <label>
            Opening date
            <input
              name="date"
              required
              type="date"
              max={localDate()}
              defaultValue={localDate()}
            />
          </label>
          <div className="preview">
            Opening value <strong>NPR {preview(quantity, cost)}</strong>
          </div>
          <small className="wide">
            Saving permanently debits Inventory and credits Owner capital. Use
            this only for goods contributed by the owner.
          </small>
        </>
      )}
      {error && (
        <p role="alert" className="wide">
          {error}
        </p>
      )}
      <div className="buttons wide">
        <button type="button" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          {busy
            ? "Saving…"
            : opening
              ? "Save and post opening"
              : "Save product"}
        </button>
      </div>
    </form>
  );
}
