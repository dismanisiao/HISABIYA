import { money } from "./format";
import type { Snapshot } from "./types";

import type { Line, summarize } from "./journal";

export function JournalLines({ accounts, lines, update, summary }: {
  accounts: Snapshot["accounts"];
  lines: Line[];
  update: (lines: Line[]) => void;
  summary: ReturnType<typeof summarize>;
}) {
  const { totals, difference, complete } = summary;
  const change = (id: number, patch: Partial<Line>) =>
    update(lines.map(line => line.id === id ? { ...line, ...patch } : line));

  return (
    <>
      {lines.map(({ id, account, side, amount }, index) => (
        <div className="wide journal-line" key={id}>
          <label>
            Account {index + 1}
            <select required value={account} onChange={e => change(id, { account: e.target.value })}>
              <option value="">Choose account</option>
              {accounts.map(([key, code, name]) => (
                <option key={key} value={key}
                  disabled={lines.some(line => line.id !== id && line.account === String(key))}>
                  {code} · {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Side
            <select value={side} onChange={e => change(id, { side: e.target.value as Line["side"] })}>
              <option value="debit">Debit</option>
              <option value="credit">Credit</option>
            </select>
          </label>
          <label>
            Amount (NPR)
            <input required inputMode="decimal" placeholder="0.00" value={amount}
              pattern="[0-9]{1,12}([.][0-9]{1,2})?"
              onChange={e => change(id, { amount: e.target.value })} />
          </label>
          <button type="button" aria-label={`Remove line ${index + 1}`}
            disabled={lines.length <= 2} onClick={() => update(lines.filter(line => line.id !== id))}>
            Remove
          </button>
        </div>
      ))}
      <div className="wide journal-summary">
        <button type="button" disabled={lines.length >= accounts.length}
          onClick={() => update([...lines, {
            id: lines[lines.length - 1].id + 1, account: "", amount: "",
            side: difference > 0n ? "credit" : "debit",
          }])}>
          + Add line
        </button>
        <output aria-live="polite">
          Debit {money(String(totals.debit))} · Credit {money(String(totals.credit))}
          {difference !== 0n
            ? ` · Add NPR ${money(String(difference))} to ${difference > 0n ? "credit" : "debit"}`
            : complete ? " · Balanced" : " · Enter a positive amount for each account"}
        </output>
      </div>
      <small className="wide">Use each account once. Check all lines before posting. Posted entries are permanent.</small>
    </>
  );
}
