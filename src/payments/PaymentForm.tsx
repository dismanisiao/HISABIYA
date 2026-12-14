import { useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { money, localDate } from "../ledger/format";
import { preview } from "../trade/model";
import type { OpenDocument } from "./model";

type Props = {
  documents: OpenDocument[];
  selected: OpenDocument;
  cancel: () => void;
  saved: (id: number) => void;
};
function decimal(paisa: string) {
  return money(paisa).replaceAll(",", "");
}

export default function PaymentForm({
  documents,
  selected,
  cancel,
  saved,
}: Props) {
  const receipt = selected.direction === "receipt";
  const [amounts, setAmounts] = useState<Record<number, string>>({
    [selected.id]: decimal(selected.due),
  });
  const [date, setDate] = useState(localDate());
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  // One transfer can cover several invoices, but never mix contacts or directions.
  const eligible = documents.filter(
    (d) => d.contact === selected.contact && d.direction === selected.direction,
  );
  const chosen = eligible.filter((d) => amounts[d.id]);
  const total = chosen.reduce((sum, d) => sum + preview(amounts[d.id]), 0n);
  const due = eligible.reduce((sum, d) => sum + BigInt(d.due), 0n);
  const change = (id: number, value: string) =>
    setAmounts({ ...amounts, [id]: value });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (
      !chosen.length ||
      chosen.some(
        (d) =>
          preview(amounts[d.id]) <= 0n ||
          preview(amounts[d.id]) > BigInt(d.due),
      )
    )
      return setError(
        "Enter a positive amount up to the balance due. Leave other rows blank.",
      );
    if (chosen.some((d) => date < d.date))
      return setError("Choose a date on or after every selected document.");
    if (!review) {
      setReview(true);
      return;
    }
    setBusy(true);
    try {
      const id = await invoke<number>("post_payment", {
        payment: {
          request_id: requestId,
          direction: selected.direction,
          contact: selected.contact,
          date,
          method,
          reference,
          allocations: chosen.map((d) => ({
            document: d.id,
            amount: amounts[d.id],
          })),
        },
      });
      saved(id);
    } catch (reason) {
      setReview(false);
      setError(String(reason));
      setBusy(false);
    }
  }
  return (
    <form className="settlement" data-editor="" onSubmit={submit}>
      <h2 className="wide">
        {review ? "Review · " : ""}
        {receipt ? "Receive from" : "Pay"} {selected.name} · #{selected.contact}
      </h2>
      <label>
        Date
        <input
          type="date"
          required
          max={localDate()}
          value={date}
          disabled={review}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <label>
        {receipt ? "Deposit into" : "Pay from"}
        <select
          required
          disabled={review}
          value={method}
          onChange={(e) => setMethod(e.target.value)}
        >
          <option value="" disabled>
            Choose account
          </option>
          <option>Cash</option>
          <option>Bank</option>
        </select>
      </label>
      <label className="wide">
        Reference (optional)
        <input
          value={reference}
          disabled={review}
          maxLength={100}
          onChange={(e) => setReference(e.target.value)}
          placeholder="e.g. bank transfer number"
        />
      </label>
      {!review && (
        <small className="wide">
          Enter a full or partial amount for each document. Leave any others
          blank.
        </small>
      )}
      <div className="wide scroll">
        <table>
          <thead>
            <tr>
              <th>{receipt ? "Invoice" : "Bill"}</th>
              <th>Due (NPR)</th>
              <th>{receipt ? "Receiving" : "Paying"} (NPR)</th>
            </tr>
          </thead>
          <tbody>
            {(review ? chosen : eligible).map((d) => (
              <tr key={d.id}>
                <td>
                  {d.reference}
                  <small>{d.date}</small>
                </td>
                <td>{money(d.due)}</td>
                <td>
                  {review ? (
                    money(String(preview(amounts[d.id])))
                  ) : (
                    <div className="allocation">
                      <input
                        aria-label={"Amount for " + d.reference}
                        inputMode="decimal"
                        pattern="[0-9]{1,12}([.][0-9]{1,2})?"
                        value={amounts[d.id] ?? ""}
                        placeholder="0.00"
                        onChange={(e) => change(d.id, e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          change(
                            d.id,
                            amounts[d.id] === decimal(d.due)
                              ? ""
                              : decimal(d.due),
                          )
                        }
                      >
                        {amounts[d.id] === decimal(d.due) ? "Clear" : "Full"}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="wide payment-total">
        <span>
          Remaining for this contact ·{" "}
          {total > due ? "Check amounts" : "NPR " + money(String(due - total))}
        </span>
        <strong>Total NPR {money(String(total))}</strong>
      </div>
      {review && (
        <small className="wide">
          Confirming permanently posts this {receipt ? "receipt" : "payment"} to
          the journal.
        </small>
      )}
      {error && (
        <p className="wide" role="alert">
          {error}
        </p>
      )}
      <div className="wide buttons">
        <button
          type="button"
          disabled={busy}
          onClick={() => (review ? setReview(false) : cancel())}
        >
          {review ? "Edit" : "Cancel"}
        </button>
        <button className="primary" disabled={busy}>
          {busy
            ? "Posting…"
            : review
              ? "Confirm and post"
              : receipt
                ? "Review receipt"
                : "Review payment"}
        </button>
      </div>
    </form>
  );
}
