import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { money } from "./format";

type Line = {
  statement: string;
  title: string;
  code: string;
  label: string;
  note: string | null;
  formula: string | null;
};
import { adjust, paisa, type Entries, type Period } from "./adjustments";
type Report = {
  business: string;
  lines: Line[];
  current: Period;
  prior: Period | null;
};
type Dates = {
  start: string;
  end: string;
  priorStart: string;
  priorEnd: string;
  revision: number;
};

function amount(raw: string) {
  return BigInt(raw) < 0n ? "(" + money(raw) + ")" : money(raw);
}

// These schedules require review outside the two-sided journal.
const review = new Set([
  "C02",
  "C03",
  "E02",
  "E05",
  "E07",
  "E08",
  "F03",
  "F04",
  "F10",
  "F15",
  "F16",
  "F19",
]);

function Label({ line, period }: { line: Line; period: Period }) {
  const sources = period.sources[line.code];
  const caption = (
    <>
      {line.label}
      {review.has(line.code) && <small> · Review</small>}
    </>
  );
  if (!line.formula && !sources) return caption;
  return (
    <details>
      <summary>{caption}</summary>
      {line.formula && (
        <small>
          {line.code} = {line.formula}
        </small>
      )}
      {sources?.map(([name, value]) => (
        <small key={name}>
          {name} · {amount(value)}
        </small>
      ))}
    </details>
  );
}

function Equity({
  lines,
  period,
  dates,
}: {
  lines: Line[];
  period: Period;
  dates: string;
}) {
  return (
    <>
      <h3>{dates}</h3>
      <div className="book-scroll">
        <table className="book-table">
          <thead>
            <tr>
              <th>Movement</th>
              <th>Capital</th>
              <th>Reserves</th>
              <th>Retained earnings</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr
                key={line.code}
                className={line.code === "E09" ? "book-group" : ""}
              >
                <td>
                  <Label line={line} period={period} />
                </td>
                {period.equity[line.code].map((value, i) => (
                  <td key={i}>{amount(value)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Schedule({
  report,
  selected,
  dates,
}: {
  report: Report;
  selected: string;
  dates: Dates;
}) {
  const { current, prior } = report;
  const lines = report.lines.filter((l) => l.statement === selected);
  const range = (from: string, to: string) =>
    selected === "financial_position" || !from
      ? "As of " + to
      : from + " – " + to;
  const now = range(dates.start, dates.end);
  const before = range(dates.priorStart, dates.priorEnd);
  if (selected === "changes_in_equity")
    return (
      <>
        <Equity lines={lines} period={current} dates={now} />
        {prior && <Equity lines={lines} period={prior} dates={before} />}
      </>
    );
  if (selected === "notes")
    return (
      <div className="sme-notes">
        {lines.map((note) => {
          const linked = report.lines.filter(
            (l) =>
              l.statement !== "notes" &&
              l.note?.split(", ").includes(note.note!),
          );
          return (
            <details key={note.code}>
              <summary>
                {note.note} · {note.label}
              </summary>
              <p>Disclosure pending review</p>
              {linked.map((l) => (
                <p key={l.code}>
                  {l.code} · {l.label} — {amount(current.values[l.code])}
                  {prior && " (prior " + amount(prior.values[l.code]) + ")"}
                </p>
              ))}
            </details>
          );
        })}
      </div>
    );
  return (
    <div className="book-scroll">
      <table className="book-table">
        <thead>
          <tr>
            <th>Particulars</th>
            <th>Note</th>
            <th>{now}</th>
            {prior && <th>{before}</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.code} className={l.formula ? "book-group" : ""}>
              <td>
                <small>{l.code}</small>
                <Label line={l} period={current} />
              </td>
              <td>{l.note}</td>
              <td>{amount(current.values[l.code])}</td>
              {prior && <td>{amount(prior.values[l.code])}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReadStatements({
  dates,
  selected,
  choose,
}: {
  dates: Dates;
  selected: string;
  choose: (key: string) => void;
}) {
  const { start, end, priorStart, priorEnd } = dates;
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const invalid = priorEnd && (priorStart > priorEnd || priorEnd >= start);
  useEffect(() => {
    if (!isTauri() || invalid) return;
    let active = true;
    invoke<Report>("sme_statements", { start, end, priorStart, priorEnd })
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [start, end, priorStart, priorEnd, invalid]);
  if (!isTauri())
    return <p>Open Hisabiya on desktop to read local statements.</p>;
  if (invalid)
    return (
      <p role="alert">
        Choose a valid comparison ending before the current period starts.
      </p>
    );
  if (error) return <p role="alert">{error}</p>;
  if (!report) return <p>Preparing statements…</p>;
  return <StatementView base={report} dates={dates} selected={selected} choose={choose} />;
}

const fields = {
  C02: "OCI never reclassified, net of tax",
  C03: "OCI potentially reclassified, net of tax",
  "E02.0": "Opening correction · capital",
  "E02.1": "Opening correction · reserves",
  "E02.2": "Opening correction · retained earnings",
  E07: "Dividends declared",
  capital: "Transfer from retained earnings to capital",
  reserves: "Transfer from retained earnings to reserves",
  F03: "Depreciation and amortisation add-back",
  F04: "Other noncash adjustments",
  F10: "Other net investing flows",
  F15: "Dividends paid",
  F16: "Other net financing flows",
  F19: "Exchange effect on cash",
};

export function StatementView({base, dates, selected, choose}: {
  base: Report; dates: Dates; selected: string; choose: (key:string)=>void;
}) {
  const [draft, setDraft] = useState<Record<string,Entries>>({current:{},prior:{}});
  const periods = base.prior ? ["current","prior"] : ["current"];
  const invalid = periods.some(p=>Object.entries(draft[p]).some(([k,v])=>
    paisa(v) === null || (["E07","F15"].includes(k) && v.startsWith("-"))));
  const report = {
    ...base,
    current: adjust(base.current,base.lines,draft.current),
    prior: base.prior && adjust(base.prior,base.lines,draft.prior),
  };
  const options = new Map(report.lines.map((l) => [l.statement, l.title]));
  return (
    <section className="sme-report">
      <header>
        <div>
          <h2>{report.business}</h2>
          <small>Draft · NFRS for SMEs 2017 · NPR</small>
        </div>
        <select
          aria-label="Financial statement"
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          {[...options].map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </header>
      <details className="draft-inputs">
        <summary>Statement adjustments · NPR {Object.values(draft).some(d=>Object.values(d).some(Boolean)) && " · Edited"}</summary>
        <p>Enter dividends as positive amounts and other changes with their sign. Blank fields use the ledger defaults. These changes only affect this view and reset when you leave or refresh the report.</p>
        {periods.map(p=><fieldset key={p}>
          <legend>{p==="current" ? "Current period" : "Prior period"}</legend>
          {Object.entries(fields).map(([k,label])=><label key={k}>{label}
            <input inputMode="decimal" placeholder="0.00" value={draft[p][k] || ""}
              onChange={e=>setDraft({...draft,[p]:{...draft[p],[k]:e.target.value}})} />
          </label>)}
          <button type="button" onClick={()=>setDraft({...draft,[p]:{}})}>Reset period</button>
        </fieldset>)}
      </details>
      {invalid ? <p role="alert">Use up to 15 digits and two decimal places. Dividends must be positive or zero. Totals are hidden until corrected.</p> : <>
      <p>Expand rows for formulas and balances. Review tax, impairment and disclosures separately.</p>
      {[report.current, report.prior].map(
        (period, i) =>
          period &&
          period.warnings.length > 0 && (
            <details open key={i} className="sme-warning">
              <summary>
                {i ? "Prior" : "Current"} period · {period.warnings.length}{" "}
                issues affecting totals
              </summary>
              <ul>
                {period.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          ),
      )}
      <Schedule report={report} selected={selected} dates={dates} />
      </>}
    </section>
  );
}

export default function SmeStatements(dates: Dates) {
  const [selected, choose] = useState("financial_position");
  return (
    <ReadStatements
      key={JSON.stringify(dates)}
      dates={dates}
      selected={selected}
      choose={choose}
    />
  );
}
