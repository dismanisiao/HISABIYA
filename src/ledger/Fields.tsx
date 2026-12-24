import { localDate } from "./format";
import type { Snapshot } from "./types";
import { useState } from "react";

// Keep manual journals available without exposing accounting terminology on expenses.
export function EntryFields({
  data,
  expense,
}: {
  data: Snapshot;
  expense: boolean;
}) {
  if (!expense) return <ManualJournalFields data={data} />;
  const fields = expense
    ? [
        ["category", "Expense category"],
        ["payment", "Paid from"],
      ]
    : [];
  const roles = new Map(data.choices);
  const today = localDate();
  return (
    <>
      <label>
        Date
        <input required type="date" name="date" defaultValue={today} />
      </label>
      <label>
        Amount (NPR)
        <input
          required
          name="amount"
          inputMode="decimal"
          placeholder="0.00"
          pattern="[0-9]{1,12}([.][0-9]{1,2})?"
        />
      </label>
      {fields.map(([field, label]) => (
        <label key={field}>
          {label}
          <select required name={field} defaultValue="">
            <option value="" disabled>
              Choose account
            </option>
            {data.accounts
              .filter(([id]) => !expense || roles.get(id) === field)
              .map(([id, code, name]) => (
                <option key={id} value={id}>
                  {code} · {name}
                </option>
              ))}
          </select>
        </label>
      ))}
      <label className="wide">
        Description
        <input
          required
          name="memo"
          maxLength={200}
          placeholder={
            expense ? "e.g. Office rent for April" : "What was this entry for?"
          }
        />
      </label>
      <small className="wide">
        {expense
          ? "For bills already paid by cash or bank. Posting is permanent."
          : "Posted entries are permanent. Check both accounts before posting."}
      </small>
    </>
  );
}

function ManualJournalFields({ data }: { data: Snapshot }) {
  const [lines, setLines] = useState([0, 1]);
  const today = localDate();
  return (
    <>
      <label>Date<input required type="date" name="date" defaultValue={today} /></label>
      <label className="wide">Description<input required name="memo" maxLength={200} placeholder="What is this transaction for?" /></label>
      <div className="wide journal-lines">
        <div className="journal-lines-heading"><strong>Transaction lines</strong><span>Enter each account once; total debits must equal total credits.</span></div>
        {lines.map((line, index) => (
          <fieldset data-journal-line key={line}>
            <legend>Line {index + 1}</legend>
            <label>Account<select required name="account" defaultValue=""><option value="" disabled>Choose account</option>{data.accounts.map(([id, code, name]) => <option key={id} value={id}>{code} · {name}</option>)}</select></label>
            <label>Debit (NPR)<input name="debit" defaultValue="0" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,2})?" /></label>
            <label>Credit (NPR)<input name="credit" defaultValue="0" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,2})?" /></label>
            {lines.length > 2 && <button type="button" onClick={() => setLines(current => current.filter(item => item !== line))}>Remove line</button>}
          </fieldset>
        ))}
        <button type="button" disabled={lines.length >= 100} onClick={() => setLines(current => [...current, Math.max(...current) + 1])}>Add line</button>
      </div>
      <small className="wide">Posting is permanent. HISABIYA checks the totals again before saving.</small>
    </>
  );
}

export function AccountFields() {
  return (
    <>
      <label>
        Account code
        <input required name="code" maxLength={20} placeholder="e.g. 5300" />
      </label>
      <label>
        Type
        <select name="kind">
          {["asset", "liability", "equity", "income", "expense"].map((kind) => (
            <option key={kind} value={kind}>
              {kind[0].toUpperCase() + kind.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label className="wide">
        Account name
        <input
          required
          name="name"
          maxLength={100}
          placeholder="e.g. Office supplies"
        />
      </label>
    </>
  );
}
