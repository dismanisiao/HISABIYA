import { noteNumbers } from "./notes";
import {
  operating,
  costs,
  format,
  groups,
  mappings,
  sum,
  type Report,
} from "./model";
type Line = {
  title: string;
  keys?: string[];
  amount?: (r: Report) => bigint;
  total?: boolean;
};
function lines(position: boolean, nature: boolean, detail: boolean): Line[] {
  const result: Line[] = [];
  function heading(title: string) {
    result.push({ title });
  }
  function total(title: string, amount: (r: Report) => bigint) {
    result.push({ title, amount, total: true });
  }
  function item(key: string, title: string, sign = 1n) {
    result.push({ title, keys: [key], amount: (r) => r.get(key) * sign });
  }
  function block(
    title: string,
    group: Record<string, string>,
    amount: (r: Report) => bigint,
  ) {
    heading(title);
    for (const [key, label] of Object.entries(group)) item(key, label);
    total("Total " + title.toLowerCase(), amount);
  }
  if (position) {
    heading("Assets");
    block("Non-current assets", groups.fixed, (r) => r.fixed);
    block("Current assets", groups.current, (r) => r.current);
    total("Total assets", (r) => r.assets);
    heading("Equity");
    result.push(
      { title: "Share capital", keys: ["P11"], amount: (r) => r.balances[0] },
      {
        title: "Reserves including accumulated earnings",
        keys: ["premium", "P12", "P13"],
        amount: (r) => r.equity - r.balances[0],
      },
    );
    total("Total equity", (r) => r.equity);
    heading("Liabilities");
    block("Non-current liabilities", groups.long, (r) => r.long);
    block("Current liabilities", groups.due, (r) => r.due);
    total("Total liabilities", (r) => r.liabilities);
    total("Total equity and liabilities", (r) => r.equity + r.liabilities);
    total("Balance difference", (r) => r.difference);
  } else {
    item("I01", "Revenue from operations");
    if (!nature) {
      item("I02", "Cost of sales", -1n);
      total("Gross profit", (r) => r.gross);
    }
    item("I04", "Other income");
    if (nature) {
      if (detail) item("change", "Change in merchandise inventory");
      for (const [key, label] of Object.entries(costs))
        item(
          key,
          key === "materials" && detail
            ? "Net purchases and inward freight"
            : label,
          -1n,
        );
    } else {
      for (const key of ["I05", "I06", "I07"] as const)
        item(key, mappings.expense[key], -1n);
    }
    total("Profit from operations", (r) => (nature ? r.byNature : r.op));
    item("I09", "Finance income");
    item("I10", "Finance costs", -1n);
    total("Profit before tax", (r) => r.pretax);
    item("I12", "Income tax expense", -1n);
    total("Profit from continuing operations", (r) => r.continuing);
    item("discontinued", "Discontinued operations, net of tax");
    total("Net income for the period", (r) => r.net);
    heading("Net income attributable to");
    result.push({ title: "Owners of the business", amount: (r) => r.net });
  }
  return result;
}
export function Statement({
  openNote,
  reports,
  position,
  nature,
  thousands,
  detail,
}: {
  openNote: (number: number) => void;
  reports: Report[];
  position: boolean;
  nature: boolean;
  thousands: boolean;
  detail: boolean;
}) {
  return (
    <table className="statement">
      <thead>
        <tr>
          <th>Particulars</th>
          <th>Notes</th>
          {reports.map(({ period: p }, i) => (
            <th key={i}>
              {i ? "Comparison" : "Current"}
              <br />
              {position ? p.end : p.start + " – " + p.end}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines(position, nature, detail).map(
          ({ title, amount, keys, total }, i) => {
            if (!amount)
              return (
                <tr key={i} className="group">
                  <th colSpan={2 + reports.length}>{title}</th>
                </tr>
              );
            const sources = reports.map((r) =>
              r.accounts.filter(
                (a) =>
                  keys?.includes(a.line) ||
                  (nature &&
                    operating.includes(a.line) &&
                    keys?.includes(a.nature) &&
                    !(detail && a.line === "I02")) ||
                  (nature &&
                    detail &&
                    a.line === "I02" &&
                    keys?.some((k) =>
                      ["staff", "change", "materials"].includes(k),
                    )),
              ),
            );
            if (
              keys?.some((k) => ["sale", "related", "I09"].includes(k)) &&
              !sources.some((a) => a.length)
            )
              return null;
            const notes = noteNumbers([
              ...sources[0].map((a) => a.line),
              ...(keys?.includes("P13") ? ["P13"] : []),
            ]);
            return (
              <tr key={i} className={total ? "total" : ""}>
                <td>
                  {sources.some((a) => a.length) ? (
                    <details>
                      <summary>{title}</summary>
                      {sources.map((accounts, j) => (
                        <div key={j}>
                          {accounts.map(({ a, entries, value }) => (
                            <details key={a[0]}>
                              <summary>
                                {reports[j].period.end} · {a[1]} {a[2]} ·{" "}
                                {format(value, thousands)}
                              </summary>
                              {entries.map(([, id, date, memo, raw]) => (
                                <div key={id}>
                                  {date} · #{id} {memo} ·{" "}
                                  {BigInt(raw) > 0n ? "Dr" : "Cr"}{" "}
                                  {format(
                                    BigInt(raw) > 0n
                                      ? BigInt(raw)
                                      : -BigInt(raw),
                                    thousands,
                                  )}
                                </div>
                              ))}
                            </details>
                          ))}
                        </div>
                      ))}
                    </details>
                  ) : (
                    title
                  )}
                </td>
                <td>
                  {notes.map((number) => (
                    <button
                      className="note-link"
                      key={number}
                      aria-label={`Open note ${number} for ${title}`}
                      onClick={() => openNote(number)}
                    >
                      {number}
                    </button>
                  ))}
                </td>
                {reports.map((r, j) => (
                  <td key={j}>
                    {!r.available
                      ? "Unavailable"
                      : nature && r.natureProblems.length && i > 1
                        ? "—"
                        : format(amount(r), thousands)}
                  </td>
                ))}
              </tr>
            );
          },
        )}
      </tbody>
    </table>
  );
}
export function Equity({ r, thousands }: { r: Report; thousands: boolean }) {
  return (
    <>
      <h3>
        {r.period.start} – {r.period.end}
      </h3>
      <table>
        <thead>
          <tr>
            <th>Particulars</th>
            {Object.values(mappings.equity).map((label) => (
              <th key={label}>{label}</th>
            ))}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map(([title, row]) => (
            <tr key={title}>
              <td>{title}</td>
              {[...row, sum(row)].map((v, i) => (
                <td key={i}>{format(v, thousands)}</td>
              ))}
            </tr>
          ))}
          <tr className="total">
            <td>Closing balance</td>
            {[...r.balances, r.equity].map((v, i) => (
              <td key={i}>{format(v, thousands)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </>
  );
}
