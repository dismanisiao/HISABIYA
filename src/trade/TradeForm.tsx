import "./trade.css";
import { useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { localDate, money } from "../ledger/format";
import type { Contact } from "../contacts/model";
import { preview, type Product } from "./model";

type Props = {
  products: Product[];
  mode: "sale" | "purchase";
  contacts: Contact[];
  busy: boolean;
  setBusy: (value: boolean) => void;
  saved: (id: number) => void;
  cancel: () => void;
};
const blank = { product: "", quantity: "1", cost: "" };
const pricePattern = "[0-9]{1,12}([.][0-9]{1,2})?";

export default function TradeForm({
  products,
  contacts,
  mode,
  busy,
  setBusy,
  saved,
  cancel,
}: Props) {
  const sale = mode === "sale";
  const [discount, setDiscount] = useState("");
  // A single form instance keeps the same ID if confirmation is retried.
  const [requestId] = useState(() => (sale ? crypto.randomUUID() : ""));
  const [items, setItems] = useState([blank]);
  const [vat, setVat] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [payment, setPayment] = useState("");
  const amounts = items.map(
    (i) =>
      preview(i.cost) * BigInt(/^\d{1,9}$/.test(i.quantity) ? i.quantity : "0"),
  );
  const subtotal = amounts.reduce((sum, n) => sum + n, 0n);
  const total = subtotal - preview(discount) + preview(vat);
  function update(index: number, field: keyof typeof blank, value: string) {
    setItems(
      items.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    );
  }

  // Freeze and submit the same payload the user has reviewed.
  const [draft, setDraft] = useState<Record<string, unknown>>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!review) {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      if (!sale && !String(values.reference).trim())
        return setError("Enter the supplier’s bill reference.");
      if (sale && preview(discount) >= subtotal)
        return setError("The discount must be below the subtotal.");
      if (
        sale &&
        items.some(
          (i) =>
            Number(i.quantity) >
            (products.find((p) => p.id === Number(i.product))?.quantity ?? 0),
        )
      )
        return setError("A quantity exceeds available stock.");
      if (amounts.some((n) => n <= 0n) || total > 99999999999999n)
        return setError("Check quantities, unit prices and the bill total.");
      if (new Set(items.map((i) => i.product)).size !== items.length)
        return setError("Combine duplicate products into one row.");
      setDraft({
        ...values,
        ...(sale
          ? {
              customer: Number(values.contact),
              discount: discount || "0",
              request_id: requestId,
            }
          : { supplier: Number(values.contact) }),
        payment,
        vat: vat || "0",
        items: items.map((i) => ({
          product: Number(i.product),
          quantity: Number(i.quantity),
          ...(sale ? { price: i.cost } : { cost: i.cost }),
        })),
      });
      setReview(true);
      return;
    }
    setBusy(true);
    try {
      const id = sale
        ? await invoke<number>("post_sale", { invoice: draft })
        : await invoke<number>("post_purchase", { bill: draft });
      saved(id);
    } catch (reason) {
      setReview(false);
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-editor="" className="bill" onSubmit={submit}>
      <fieldset disabled={review || busy} className="wide">
        <legend>
          {sale
            ? review
              ? "Review sales invoice"
              : "New sales invoice"
            : review
              ? "Review supplier bill"
              : "New purchase"}
        </legend>
        <div className="wide bill-section">
          <h3>Who and when</h3>
          <p>{sale ? "Choose the customer and invoice details." : "Choose the supplier and enter the bill details."}</p>
        </div>
        <label>
          {sale ? "Customer" : "Supplier"}
          <select name="contact" required defaultValue="">
            <option value="" disabled>
              Select {sale ? "customer" : "supplier"}
            </option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id!}>
                {c.name} · #{c.id}
              </option>
            ))}
          </select>
        </label>
        {sale ? (
          <label>
            Discount (NPR)
            <input
              inputMode="decimal"
              pattern={pricePattern}
              placeholder="0.00"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </label>
        ) : (
          <label>
            Bill reference
            <input required name="reference" maxLength={60} />
          </label>
        )}
        <label>
          {sale ? "Invoice" : "Purchase"} date
          <input
            required
            name="date"
            type="date"
            defaultValue={localDate()}
            max={localDate()}
          />
        </label>
        <div className="wide bill-section">
          <h3>Payment</h3>
          <p>Choose whether this is paid now or recorded as credit.</p>
        </div>
        <label className="wide">
          Payment
          <select
            required
            value={payment}
            onChange={(e) => setPayment(e.target.value)}
          >
            <option disabled value="">
              Choose payment
            </option>
            <option value="Cash">Paid · Cash</option>
            <option value="Bank">Paid · Bank</option>
            <option value="Credit">On credit · Pay later</option>
          </select>
        </label>
        <div className="wide bill-section">
          <h3>Items</h3>
          <p>Add each product once; quantity and unit price determine each line total.</p>
        </div>
        <div className="wide bill-items">
          {items.map((item, index) => (
            <div className="bill-line" key={index}>
              <label>
                Product · unit
                <select
                  required
                  value={item.product}
                  onChange={(e) => update(index, "product", e.target.value)}
                >
                  <option value="" disabled>
                    Select product
                  </option>
                  {products.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={sale && p.quantity <= 0}
                    >
                      {p.sku} · {p.name} ({p.unit})
                      {sale ? " · " + p.quantity + " available" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantity
                <input
                  required
                  type="number"
                  min="1"
                  max="999999999"
                  value={item.quantity}
                  onChange={(e) => update(index, "quantity", e.target.value)}
                />
              </label>
              <label>
                Unit {sale ? "price" : "cost"} (NPR)
                <input
                  required
                  inputMode="decimal"
                  pattern={pricePattern}
                  value={item.cost}
                  onChange={(e) => update(index, "cost", e.target.value)}
                />
              </label>
              <output>{money(String(amounts[index]))}</output>
              {!review && (
                <button
                  type="button"
                  disabled={items.length === 1}
                  aria-label={"Remove product " + (index + 1)}
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {!review && (
            <button
              type="button"
              disabled={items.length >= 100}
              onClick={() => setItems([...items, blank])}
            >
              ＋ Add line
            </button>
          )}
        </div>
        <div className="wide bill-section">
          <h3>Tax and notes</h3>
          <p>{sale ? "Enter VAT and any optional note for the invoice." : "Enter recoverable VAT and any optional note from the bill."}</p>
        </div>
        <label>
          {sale ? "Output VAT" : "Recoverable VAT"} (NPR)
          <input
            inputMode="decimal"
            pattern={pricePattern}
            placeholder="0.00"
            value={vat}
            onChange={(e) => setVat(e.target.value)}
          />
        </label>
        <label>
          Notes (optional)
          <input name="notes" maxLength={500} />
        </label>
        <small className="wide">
          {sale
            ? "Enter unit prices before VAT. The discount and VAT amounts apply once to the whole invoice."
            : "Exclude recoverable VAT from unit costs. Enter the recoverable amount from the bill only once."}
        </small>
      </fieldset>
        <div className="wide bill-section">
          <h3>Invoice total</h3>
          <p>Review the amounts before continuing.</p>
        </div>
        <div className="wide totals">
          <span>Goods {money(String(subtotal))}</span>
        {sale && <span>Discount −{money(String(preview(discount)))}</span>}
        <span>VAT {money(String(preview(vat)))}</span>
        <strong>Total NPR {total < 0n ? "—" : money(String(total))}</strong>
      </div>
      {review && (
        <p className="wide">
          {sale
            ? "Posting permanently deducts stock and " +
              (payment === "Credit"
                ? "increases customer receivables."
                : "records payment by " + payment + ".")
            : "Posting permanently adds stock and " +
              (payment === "Credit"
                ? "increases the supplier balance."
                : "reduces the " + payment + " balance.")}
        </p>
      )}
      {error && (
        <p className="wide" role="alert">
          {error}
        </p>
      )}
      <div className="buttons wide">
        <button
          type="button"
          disabled={busy}
          onClick={() => (review ? setReview(false) : cancel())}
        >
          {review ? (sale ? "Edit invoice" : "Edit bill") : "Cancel"}
        </button>
        <button className="primary" disabled={busy}>
          {busy
            ? "Posting…"
            : review
              ? "Confirm and post"
              : sale
                ? "Review invoice"
                : "Review purchase"}
        </button>
      </div>
    </form>
  );
}
