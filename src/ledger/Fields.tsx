import { localDate } from "./format";
import type { Snapshot } from "./types";

export function ExpenseFields({ data }: { data: Snapshot }) {
  const fields = [
    ["category", "Expense category"],
    ["payment", "Paid from"],
  ];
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
              .filter(([id]) => roles.get(id) === field)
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
          placeholder="e.g. Office rent for April"
        />
      </label>
      <small className="wide">
        For bills already paid by cash or bank. Posting is permanent.
      </small>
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
