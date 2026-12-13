import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { localDate, money } from "./format";
import "./ledger.css";

type Row = {
  code: string;
  name: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
  history: [id: number, date: string, memo: string, value: string][];
};
type Report = { rows: Row[]; debits: string; credits: string };

// A signed amount becomes a debit or credit only for presentation.
function signed(value: string) {
  return value === "0"
    ? "0.00"
    : money(value) + (BigInt(value) > 0n ? " Dr" : " Cr");
}

function Account({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const closing = BigInt(row.closing);
  return (
    <>
      <tr>
        <td>
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "▾" : "▸"} {row.code} · {row.name}
          </button>
        </td>
        <td>{closing > 0n ? money(row.closing) : "—"}</td>
        <td>{closing < 0n ? money(row.closing) : "—"}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={3} className="detail">
            <div className="summary">
              <span>
                Opening <strong>{signed(row.opening)}</strong>
              </span>
              <span>
                Debits <strong>{money(row.debit)}</strong>
              </span>
              <span>
                Credits <strong>{money(row.credit)}</strong>
              </span>
              <span>
                Closing <strong>{signed(row.closing)}</strong>
              </span>
            </div>
            {row.history.length === 0 ? (
              <p>No postings in this period.</p>
            ) : (
              row.history.map(([id, date, memo, value]) => (
                <div className="movement" key={id}>
                  <span>
                    {date} · #{id}
                  </span>
                  <span>{memo}</span>
                  <strong>{signed(value)}</strong>
                </div>
              ))
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function Results({ start, end }: { start: string; end: string }) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  // Ignore outdated reads if the user applies another range before this one returns.
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Report>("trial_balance", { start, end })
        .then((result) => {
          if (active) setReport(result);
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    return () => {
      active = false;
    };
  }, [start, end]);
  if (!isTauri())
    return <p>Open HISABIYA on your desktop to read local accounts.</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!report) return <p>Loading balances…</p>;
  const balanced = report.debits === report.credits;
  return (
    <>
      <div className="tools">
        <span>
          {start || "All prior dates"} through {end} · NPR
        </span>
        <strong role={balanced ? "status" : "alert"}>
          {balanced ? "Debits and credits match" : "Out of balance"}
        </strong>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Debit (NPR)</th>
              <th>Credit (NPR)</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <Account key={row.code} row={row} />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Closing totals</th>
              <th>{money(report.debits)}</th>
              <th>{money(report.credits)}</th>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export default function TrialBalance({
  navigate,
}: {
  navigate: (page: "Home" | "Transactions") => void;
}) {
  const [period, setPeriod] = useState(() => ({ start: "", end: localDate() }));
  const [start, setStart] = useState("");
  return (
    <div className="content-page ledger trial">
      <nav>
        <button onClick={() => navigate("Home")}>← Workspace</button>
        <button onClick={() => navigate("Transactions")}>Transactions →</button>
      </nav>
      <header>
        <div>
          <h1>Trial balance</h1>
          <span>
            Expand an account to see its opening balance and period activity.
          </span>
        </div>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setPeriod({
            start: String(data.get("start")),
            end: String(data.get("end")),
          });
        }}
      >
        <label>
          From (optional)
          <input
            type="date"
            name="start"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            name="end"
            min={start}
            required
            defaultValue={period.end}
          />
        </label>
        <button className="primary">Apply dates</button>
      </form>
      <Results key={period.start + period.end} {...period} />
    </div>
  );
}
