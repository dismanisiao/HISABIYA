import { invoke, isTauri } from "@tauri-apps/api/core";
import { Fragment, useEffect, useState } from "react";
import { readDraft, spreadsheet, type Draft } from "./smeDraft";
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
  business_key: string;
  accounts: {
    code: string;
    name: string;
    mapped: string | null;
    choices: string[];
  }[];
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

const statements = [
  ["financial_position", "Balance sheet", "Total assets", "P10"],
  ["profit_or_loss", "Profit and loss", "Net profit / (loss)", "I13"],
  ["cash_flows", "Cash flow", "Closing cash", "F21"],
  ["changes_in_equity", "Changes in equity", "Closing equity", "E09"],
] as const;

const sections: Record<string, string> = {
  P01: "Non-current assets",
  P05: "Current assets",
  P11: "Equity",
  P15: "Non-current liabilities",
  P18: "Current liabilities",
  I01: "Sales and cost of sales",
  I04: "Operating income and expenses",
  I09: "Finance and tax",
  F01: "Operating activities",
  F08: "Investing activities",
  F12: "Financing activities",
  F18: "Cash and cash equivalents",
};

function Schedule({
  report,
  notes,
  priorNotes,
  editNote,
  selected,
  dates,
}: {
  report: Report;
  notes: Entries;
  priorNotes: Entries;
  editNote: (period: string, code: string, value: string) => void;
  selected: string;
  dates: Dates;
}) {
  const { current, prior } = report;
  const lines = report.lines.filter((l) => l.statement === selected);
  const range = (from: string, to: string) =>
    selected === "financial_position"
      ? "As of " + to
      : from
        ? from + " – " + to
        : "Through " + to;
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
              {["current", ...(prior ? ["prior"] : [])].map((period) => {
                const value =
                  (period === "current" ? notes : priorNotes)[note.code] ?? "";
                return (
                  <label key={period}>
                    {period === "current" ? now : before} ·{" "}
                    {value.trim() ? "Draft entered" : "Pending review"}
                    <textarea
                      aria-label={period + " · " + note.label}
                      rows={4}
                      placeholder="Enter disclosure or explain why it is not applicable"
                      value={value}
                      onChange={(e) =>
                        editNote(period, note.code, e.target.value)
                      }
                    />
                  </label>
                );
              })}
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
            <Fragment key={l.code}>
              {sections[l.code] && (
                <tr className="statement-section">
                  <th colSpan={prior ? 4 : 3}>{sections[l.code]}</th>
                </tr>
              )}
              <tr className={l.formula ? "book-group" : ""}>
                <td>
                  <small>{l.code}</small>
                  <Label line={l} period={current} />
                </td>
                <td>{l.note}</td>
                <td>{amount(current.values[l.code])}</td>
                {prior && <td>{amount(prior.values[l.code])}</td>}
              </tr>
            </Fragment>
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
  const [reload, refresh] = useState(0);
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
  }, [start, end, priorStart, priorEnd, invalid, reload]);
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
  return (
    <StatementView
      onMapped={() => {
        setReport(undefined);
        refresh((n) => n + 1);
      }}
      base={report}
      dates={dates}
      selected={selected}
      choose={choose}
    />
  );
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

function MappingEditor({
  base,
  onMapped,
}: {
  base: Report;
  onMapped: () => void;
}) {
  const [changes, setChanges] = useState<Entries>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(code: string) {
    setSaving(true);
    setError("");
    try {
      await invoke("map_sme_account", {
        businessKey: base.business_key,
        code,
        line: changes[code],
      });
      onMapped();
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  }
  const missing = base.accounts.filter((a) => !a.mapped).length;
  return (
    <details className="draft-inputs">
      <summary>
        Account mappings · {missing ? missing + " unassigned" : "All assigned"}
      </summary>
      <p>
        Each account links to one report line. Saving updates all periods for
        this business and reloads the report.
      </p>
      {error && <p role="alert">{error}</p>}
      {base.accounts.map((a) => (
        <div className="sme-map" key={a.code}>
          <label>
            {a.code} · {a.name}
            <select
              disabled={saving}
              value={changes[a.code] ?? a.mapped ?? ""}
              onChange={(e) => setChanges({ [a.code]: e.target.value })}
            >
              <option value="" disabled>
                Choose a line
              </option>
              {a.choices.map((code) => (
                <option key={code} value={code}>
                  {code} · {base.lines.find((l) => l.code === code)?.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={
              saving || !changes[a.code] || changes[a.code] === a.mapped
            }
            onClick={() => save(a.code)}
          >
            Save mapping
          </button>
        </div>
      ))}
    </details>
  );
}

export function StatementView({
  base,
  dates,
  selected,
  choose,
  onMapped,
}: {
  base: Report;
  dates: Dates;
  selected: string;
  choose: (key: string) => void;
  onMapped: () => void;
}) {
  const prefix = "hisabiya:sme2017:" + base.business_key + ":";
  const keys: Entries = {
    current: prefix + dates.start + ":" + dates.end,
    prior: base.prior ? prefix + dates.priorStart + ":" + dates.priorEnd : "",
  };
  const [loaded] = useState(() => {
    try {
      return { current: readDraft(keys.current), prior: readDraft(keys.prior) };
    } catch {
      return null;
    }
  });
  const [data, setData] = useState<Record<string, Draft> | null>(loaded);
  const [storageError, setStorageError] = useState(false);
  const [copied, setCopied] = useState("");
  if (!data)
    return (
      <p role="alert">
        Cannot read the saved draft. Check desktop storage before editing this
        period.
      </p>
    );
  function update(period: string, change: Partial<Draft>) {
    const next = { ...data![period], ...change };
    try {
      localStorage.setItem(keys[period], JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
      return;
    }
    setData({ ...data, [period]: next });
    setCopied("");
  }
  const draft: Record<string, Entries> = {
    current: data.current.entries,
    prior: data.prior.entries,
  };
  const periods = base.prior ? ["current", "prior"] : ["current"];
  const invalid = periods.some((p) =>
    Object.entries(draft[p]).some(
      ([k, v]) =>
        paisa(v) === null || (["E07", "F15"].includes(k) && v.startsWith("-")),
    ),
  );
  const report = {
    ...base,
    current: adjust(base.current, base.lines, draft.current),
    prior: base.prior && adjust(base.prior, base.lines, draft.prior),
  };
  const sheet = invalid
    ? ""
    : spreadsheet(
        report.business,
        report.lines,
        periods.map((p) => ({
          range:
            p === "current"
              ? (dates.start || "Beginning") + " through " + dates.end
              : dates.priorStart + " through " + dates.priorEnd,
          data: p === "current" ? report.current : report.prior!,
          notes: data[p].notes,
        })),
      );
  const disclosures = report.lines.filter((l) => l.statement === "notes");
  const options = new Map(report.lines.map((l) => [l.statement, l.title]));
  return (
    <section className="sme-report">
      <header>
        <div>
          <h2>{report.business}</h2>
          <small>Draft · NFRS for SMEs 2017 · NPR</small>
        </div>
        <small>
          {dates.start || "Beginning"} – {dates.end}
        </small>
      </header>
      <nav aria-label="Financial statements" className="statement-picker">
        {statements.map(([id, label, metric, code]) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => choose(id)}
          >
            <strong>{label}</strong>
            <small>{metric}</small>
            <span>{invalid ? "—" : amount(report.current.values[code])}</span>
            {report.prior && !invalid && (
              <small>Prior {amount(report.prior.values[code])}</small>
            )}
          </button>
        ))}
      </nav>
      <div className="statement-extras">
        {[...options]
          .filter(([id]) => !statements.some(([key]) => key === id))
          .map(([id, title]) => (
            <button
              type="button"
              key={id}
              aria-pressed={selected === id}
              onClick={() => choose(id)}
            >
              {title}
            </button>
          ))}
      </div>
      <p role="status">
        {storageError
          ? "Save failed. Your last edit was not applied."
          : "Adjustments and notes save on this device by business and period. Ledger balances stay unchanged."}
      </p>
      <p className="sme-progress">
        {periods.map((p) => (
          <span key={p}>
            {p === "current" ? "Current" : "Prior"} disclosures ·{" "}
            {disclosures.filter((l) => data[p].notes[l.code]?.trim()).length} of{" "}
            {disclosures.length} entered
          </span>
        ))}
      </p>
      <MappingEditor base={base} onMapped={onMapped} />
      <details className="draft-inputs">
        <summary>
          Statement adjustments · NPR{" "}
          {Object.values(draft).some((d) => Object.values(d).some(Boolean)) &&
            " · Edited"}
        </summary>
        <p>
          Enter dividends as positive amounts and other changes with their sign.
          Blank fields use the ledger defaults.
        </p>
        {periods.map((p) => (
          <fieldset key={p}>
            <legend>
              {p === "current" ? "Current period" : "Prior period"}
            </legend>
            {Object.entries(fields).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  value={draft[p][k] || ""}
                  onChange={(e) =>
                    update(p, { entries: { ...draft[p], [k]: e.target.value } })
                  }
                />
              </label>
            ))}
            <button type="button" onClick={() => update(p, { entries: {} })}>
              Reset adjustments
            </button>
          </fieldset>
        ))}
      </details>
      {invalid ? (
        <p role="alert">
          Use up to 15 digits and two decimal places. Dividends must be positive
          or zero. Totals are hidden until corrected.
        </p>
      ) : (
        <>
          <p>
            Expand rows for formulas and balances. Review tax, impairment and
            disclosures separately.
          </p>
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
          <details className="sme-export">
            <summary>Export all statements · Spreadsheet</summary>
            <p>
              Copy the tab-separated data into a spreadsheet. Includes
              disclosures, adjustments and review warnings.
            </p>
            <textarea
              readOnly
              rows={4}
              aria-label="Spreadsheet data"
              value={sheet}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sheet);
                  setCopied("Copied");
                } catch {
                  setCopied("Select the data above and press Ctrl+C.");
                }
              }}
            >
              Copy all statements
            </button>{" "}
            <span role="status">{copied}</span>
          </details>
          <h3 className="statement-title">{options.get(selected)}</h3>
          <Schedule
            notes={data.current.notes}
            priorNotes={data.prior.notes}
            editNote={(period, code, value) =>
              update(period, {
                notes: { ...data[period].notes, [code]: value },
              })
            }
            report={report}
            selected={selected}
            dates={dates}
          />
        </>
      )}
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
