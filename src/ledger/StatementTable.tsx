import { useState } from "react";
import { money } from "./format";
import {
  kinds,
  signed,
  type BookPage,
  type Kind,
  type Report,
  type Row,
} from "./statements";

function Amount({ value }: { value: string }) {
  return (
    <td className={value.startsWith("-") ? "negative" : undefined}>
      {value.startsWith("-") ? "−" : ""}
      {money(value)}
    </td>
  );
}

function Account({ row, page }: { row: Row; page: BookPage }) {
  const [open, setOpen] = useState(false);
  const trial = page === "Reports";
  const balance = BigInt(row.closing);
  return (
    <>
      <tr className={open ? "focused" : ""}>
        <td>
          <button
            className="account-link"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span>{row.code}</span>
            {row.name}
          </button>
        </td>
        {trial ? (
          <>
            <td>{balance > 0n ? money(row.closing) : "—"}</td>
            <td>{balance < 0n ? money(row.closing) : "—"}</td>
          </>
        ) : page === "Accounts" ? (
          <td>{signed(row.closing)}</td>
        ) : (
          <Amount
            value={
              page === "Income Statement" ? row.activity : row.normal_balance
            }
          />
        )}
      </tr>
      {open && (
        <tr>
          <td className="posting-detail" colSpan={trial ? 3 : 2}>
            <div>
              <span>Opening {signed(row.opening)}</span>
              <span>Debits {money(row.debit)}</span>
              <span>Credits {money(row.credit)}</span>
              <strong>Closing {signed(row.closing)}</strong>
            </div>
            {row.history.length === 0 ? (
              <p>No postings for these dates.</p>
            ) : (
              row.history.map(([id, date, memo, value]) => (
                <div key={id}>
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

function matches(row: Row, query: string) {
  return [row.code, row.name, kinds[row.kind], row.kind].some((t) =>
    t.toLowerCase().includes(query),
  );
}

function Group({
  kind,
  report,
  page,
  query,
}: {
  kind: Kind;
  report: Report;
  page: BookPage;
  query: string;
}) {
  const [closed, setClosed] = useState(false);
  const rows = report.rows.filter(
    (row) => row.kind === kind && matches(row, query),
  );
  if (!rows.length && query) return null;
  const totals = report.groups[kind];
  const title =
    page === "Income Statement" && kind === "income" ? "Revenue" : kinds[kind];
  const trial = page === "Reports";
  const combined = kind === "equity" && page === "Balance Sheet";
  return (
    <tbody>
      <tr className="book-group">
        <th scope="rowgroup">
          <button aria-expanded={!closed} onClick={() => setClosed(!closed)}>
            <span aria-hidden="true">{closed ? "▸" : "▾"}</span>
            {title}
          </button>
        </th>
        {trial ? (
          <>
            <td>{money(totals.debit)}</td>
            <td>{money(totals.credit)}</td>
          </>
        ) : query ? (
          <td>
            {rows.length} {rows.length === 1 ? "match" : "matches"}
          </td>
        ) : (
          <Amount
            value={
              combined
                ? report.equity
                : page === "Income Statement"
                  ? totals.activity
                  : totals.closing
            }
          />
        )}
      </tr>
      {!closed &&
        rows.map((row) => <Account key={row.code} row={row} page={page} />)}
      {!closed && combined && (
        <tr>
          <td className="earnings">Unclosed earnings through cutoff</td>
          <Amount value={report.unclosed_earnings} />
        </tr>
      )}
    </tbody>
  );
}

export default function StatementTable({
  page,
  report,
  search,
}: {
  page: BookPage;
  report: Report;
  search: string;
}) {
  const trial = page === "Reports";
  const income = page === "Income Statement";
  const sheet = page === "Balance Sheet";
  const query = page === "Accounts" ? search.trim().toLowerCase() : "";
  if (query && !report.rows.some((row) => matches(row, query)))
    return <p className="empty">No matching accounts.</p>;
  const groups: Kind[] = sheet
    ? ["asset", "liability", "equity"]
    : income
      ? ["income", "expense"]
      : ["asset", "liability", "income", "expense", "equity"];
  const mismatch = sheet
    ? report.groups.asset.closing !== report.liabilities_and_equity
    : report.debits !== report.credits;
  return (
    <>
      {mismatch && (
        <p role="alert">
          The totals do not balance. Review the journal before using this
          report.
        </p>
      )}
      <div className="book-scroll">
        <table className="book-table">
          <thead>
            <tr>
              <th scope="col">Account name</th>
              {trial ? (
                <>
                  <th>Debit</th>
                  <th>Credit</th>
                </>
              ) : (
                <th>{income ? "Period total" : "Balance"} (NPR)</th>
              )}
            </tr>
          </thead>
          {groups.map((kind) => (
            <Group key={kind} {...{ page, kind, report, query }} />
          ))}
          <tfoot>
            {trial && (
              <tr>
                <th>Closing totals</th>
                <Amount value={report.debits} />
                <Amount value={report.credits} />
              </tr>
            )}
            {sheet && (
              <tr>
                <th>Total liabilities and equity</th>
                <Amount value={report.liabilities_and_equity} />
              </tr>
            )}
            {income && (
              <tr>
                <th>
                  {BigInt(report.profit) < 0n ? "Net loss" : "Net profit"}
                </th>
                <Amount value={report.profit} />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
    </>
  );
}
