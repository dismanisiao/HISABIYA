import { tabs } from "./tabs";
import { Notes } from "./Notes";
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { localDate } from "../ledger/format";
import {
  groups,
  candidates,
  costs,
  format,
  lineOf,
  mappings,
  operating,
  report,
  type Period,
  type Review,
  type Snapshot,
} from "./model";
import { Equity, Statement } from "./Statements";
import "./nfrs.css";

const groupsLong = { ...groups.fixed, ...groups.long },
  groupsShort = { ...groups.current, ...groups.due };
const today = localDate();
const year = Number(today.slice(0, 4));
function dates(p: Period, set: (p: Period) => void, label: string) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <input
        aria-label={label + " start"}
        type="date"
        value={p.start}
        onChange={(e) => set({ ...p, start: e.target.value })}
      />{" "}
      –{" "}
      <input
        aria-label={label + " end"}
        type="date"
        value={p.end}
        onChange={(e) => set({ ...p, end: e.target.value })}
      />
    </fieldset>
  );
}
function breakdown(fields: string[]) {
  if (
    fields.length !== 3 ||
    !fields.every((v) => /^-?\d+(\.\d{1,2})?$/.test(v))
  )
    return;
  const [change, purchases, wages] = fields.map((v) => {
    const [whole, fraction = ""] = v.split(".");
    return BigInt(whole + fraction.padEnd(2, "0"));
  });
  return { change, purchases, wages };
}
export default function Nfrs({ initialTab = 0 }: { initialTab?: number }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    invoke<Snapshot>("nfrs_snapshot")
      .then((s) => {
        if (active) setSnapshot(s);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [version]);
  function reload() {
    setSnapshot(undefined);
    setError("");
    refresh((v) => v + 1);
  }
  return (
    <section className="nfrs">
      {snapshot ? (
        <Viewer initialTab={initialTab} snapshot={snapshot} reload={reload} />
      ) : error ? (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      ) : (
        <p>Reading journal entries…</p>
      )}
    </section>
  );
}
function Viewer({
  initialTab,
  snapshot: s,
  reload,
}: {
  initialTab: number;
  snapshot: Snapshot;
  reload: () => void;
}) {
  const [period, setPeriod] = useState({ start: year + "-01-01", end: today });
  const [prior, setPrior] = useState({
    start: year - 1 + "-01-01",
    end: year - 1 + "-12-31",
  });
  const [compare, setCompare] = useState(false);
  const [target, setTarget] = useState<number>();
  const [tab, setTab] = useState(initialTab);
  const [nature, setNature] = useState(false);
  const [thousands, setThousands] = useState(false);
  const [review, setReview] = useState<Review>({
    lines: {},
    nature: {},
    close: [],
  });
  const [ordinary, setOrdinary] = useState<string[]>([]);
  const [detail, setDetail] = useState(false);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const possible = useMemo(() => candidates(s), [s]);
  const periods = useMemo(
    () => (compare ? [period, prior] : [period]),
    [compare, period, prior],
  );
  const invalid =
    periods.some((p) => !p.start || !p.end || p.start > p.end) ||
    (compare && prior.end >= period.start);
  const reports = useMemo(
    () =>
      periods.map((p) => {
        const support = detail
          ? breakdown(fields[p.start + p.end] ?? [])
          : undefined;
        const r = report(s, p, review, support);
        if (detail && !support)
          r.natureProblems.push(
            "Enter all three supporting figures in NPR, including any zeros.",
          );
        return r;
      }),
    [periods, s, review, detail, fields],
  );
  const showNature = nature && tab === 0;
  const relevant = possible.filter((ps) =>
    periods.some((p) => ps[0][2] >= p.start && ps[0][2] <= p.end),
  );
  const pending = relevant.filter(
    (ps) => !ordinary.includes(ps[0][1]) && !review.close.includes(ps[0][1]),
  );
  const issues = reports.flatMap((r, i) =>
    i && !r.available
      ? ["Comparison unavailable · no ledger history through " + r.period.end]
      : [
          ...r.problems,
          ...(showNature || tab === 3 ? r.natureProblems : []),
        ].map((msg) => r.period.start + " – " + r.period.end + " · " + msg),
  );
  return (
    <>
      <header>
        <h1>NFRS statements</h1>
        <button onClick={reload} title="Reload ledger and reset preview inputs">
          Refresh & reset
        </button>
        <button disabled={invalid || tab === 3} onClick={() => window.print()}>
          Print
        </button>
      </header>
      <div className="tools">
        {dates(period, setPeriod, "Reporting period")}
        <label>
          <input
            type="checkbox"
            checked={compare}
            onChange={() => setCompare(!compare)}
          />{" "}
          Compare
        </label>
        {compare && dates(prior, setPrior, "Earlier period")}
        <select
          aria-label="Display units"
          value={+thousands}
          onChange={(e) => setThousands(e.target.value === "1")}
        >
          <option value="0">NPR</option>
          <option value="1">NPR (’000)</option>
        </select>
      </div>
      <nav>
        {tabs.map((label, i) => (
          <button
            key={label}
            aria-pressed={tab === i}
            onClick={() => {
              setTarget(undefined);
              setTab(i);
            }}
          >
            {label}
          </button>
        ))}
        {tab === 0 && (
          <select
            aria-label="Expense presentation"
            value={+nature}
            onChange={(e) => setNature(e.target.value === "1")}
          >
            <option value="0">By function</option>
            <option value="1">By nature</option>
          </select>
        )}
      </nav>
      {invalid ? (
        <p role="alert">
          Choose valid date ranges with the comparison ending before the current
          period.
        </p>
      ) : (
        <>
          <article>
            <div className="caption">
              <strong>{s.business}</strong>
              <h2>
                {
                  [
                    "Profit or Loss Statement · by " +
                      (nature ? "nature" : "function"),
                    "Statement of Changes in Equity",
                    "Statement of Financial Position",
                    "Reporting inputs",
                    "Notes to Financial Statements",
                  ][tab]
                }
              </h2>
              {tab === 2
                ? "As at " + period.end
                : "For the period " + period.start + " – " + period.end}{" "}
              · NPR{thousands ? " (’000)" : ""} · NFRS-oriented draft
              {(detail ||
                review.close.length > 0 ||
                Object.keys(review.lines).length > 0 ||
                Object.keys(review.nature).length > 0) &&
                " · Preview inputs applied"}
            </div>
            {issues.length > 0 && (
              <div className="warning" role="status">
                <b>Incomplete · review inputs</b>
                {issues.map((msg, i) => (
                  <div key={i}>{msg}</div>
                ))}
              </div>
            )}
            {pending.length > 0 && (
              <p className="warning">
                Review {pending.length} possible closing entries. Currently
                included as ordinary activity.
              </p>
            )}
            {!reports[0].available && (
              <p>No journal history through this date.</p>
            )}
            {tab === 4 ? (
              <Notes
                business={s.business}
                reports={reports}
                thousands={thousands}
                target={target}
              />
            ) : tab === 3 ? (
              <div className="review">
                <p>
                  Preview only. Leaving NFRS or refreshing clears these choices.
                  No entries or saved mappings change.
                </p>
                {relevant.map((ps) => {
                  const [, id, date, memo] = ps[0];
                  return (
                    <label key={id}>
                      #{id} · {date} · {memo}
                      <select
                        value={
                          review.close.includes(id)
                            ? "close"
                            : ordinary.includes(id)
                              ? "ordinary"
                              : ""
                        }
                        onChange={(e) => {
                          const value = e.target.value;
                          setOrdinary([
                            ...ordinary.filter((x) => x !== id),
                            ...(value === "ordinary" ? [id] : []),
                          ]);
                          setReview({
                            ...review,
                            close: [
                              ...review.close.filter((x) => x !== id),
                              ...(value === "close" ? [id] : []),
                            ],
                          });
                        }}
                      >
                        <option value="">Review classification</option>
                        <option value="ordinary">Ordinary activity</option>
                        <option value="close">Technical close</option>
                      </select>
                    </label>
                  );
                })}
                <label>
                  <input
                    type="checkbox"
                    checked={detail}
                    onChange={() => setDetail(!detail)}
                  />{" "}
                  Break down recorded cost of sales by nature
                </label>
                {detail &&
                  periods.map((p) => {
                    const key = p.start + p.end;
                    return (
                      <fieldset key={key}>
                        <legend>
                          {p.start} – {p.end} · NPR
                        </legend>
                        {[
                          "Closing less opening stock",
                          "Net purchases + inward freight",
                          "Direct wages",
                        ].map((label, i) => (
                          <label key={label}>
                            {label}{" "}
                            <input
                              inputMode="decimal"
                              value={fields[key]?.[i] ?? ""}
                              onChange={(e) => {
                                const values = [
                                  ...(fields[key] ?? ["", "", ""]),
                                ];
                                values[i] = e.target.value;
                                setFields({ ...fields, [key]: values });
                              }}
                            />
                          </label>
                        ))}
                      </fieldset>
                    );
                  })}
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Current amount</th>
                      <th>Statement line</th>
                      <th>Expense by nature</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports[0].accounts.map(({ a, value, nature }) => {
                      const [id, code, name, kind] = a;
                      const line = lineOf(a, review);
                      return (
                        <tr key={id}>
                          <td>
                            {code} · {name}
                          </td>
                          <td>{format(value, thousands)}</td>
                          <td>
                            <select
                              aria-label={name + " line"}
                              value={line}
                              onChange={(e) =>
                                setReview({
                                  ...review,
                                  lines: {
                                    ...review.lines,
                                    [id]: e.target.value,
                                  },
                                })
                              }
                            >
                              <option value="">Unmapped</option>
                              {Object.entries(mappings[kind]).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {Object.hasOwn(groupsLong, k)
                                    ? "Non-current · "
                                    : Object.hasOwn(groupsShort, k)
                                      ? "Current · "
                                      : ""}
                                  {v}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            {operating.includes(line) &&
                              !(detail && line === "I02") && (
                                <select
                                  aria-label={name + " nature"}
                                  value={nature}
                                  onChange={(e) =>
                                    setReview({
                                      ...review,
                                      nature: {
                                        ...review.nature,
                                        [id]: e.target.value,
                                      },
                                    })
                                  }
                                >
                                  <option value="">
                                    Choose classification
                                  </option>
                                  {Object.entries(costs).map(([k, v]) => (
                                    <option key={k} value={k}>
                                      {v}
                                    </option>
                                  ))}
                                </select>
                              )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : tab === 1 ? (
              reports.map((r, i) =>
                i && !r.available ? null : (
                  <Equity key={i} r={r} thousands={thousands} />
                ),
              )
            ) : (
              <Statement
                openNote={(number) => {
                  setTarget(number);
                  setTab(4);
                }}
                reports={reports}
                position={tab === 2}
                nature={showNature}
                thousands={thousands}
                detail={detail}
              />
            )}
          </article>
        </>
      )}
    </>
  );
}
