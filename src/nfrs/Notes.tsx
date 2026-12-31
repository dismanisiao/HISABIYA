import { useEffect } from "react";
import { format, type Report } from "./model";
import { schedules } from "./notes";

export function Notes({
  reports,
  business,
  thousands,
  target,
}: {
  reports: Report[];
  business: string;
  thousands: boolean;
  target?: number;
}) {
  useEffect(() => {
    if (target) document.getElementById("note-" + target)?.focus();
  }, [target]);
  const notes = schedules(reports);
  const cells = (values: bigint[]) =>
    values.map((v, i) => (
      <td key={i}>
        {reports[i].available ? format(v, thousands) : "Unavailable"}
      </td>
    ));
  return (
    <div className="notes">
      <nav aria-label="Jump to note">
        {notes.map(({ number, sections }) => (
          <button
            key={number}
            title={sections.map((s) => s.title).join(" / ")}
            onClick={() => document.getElementById("note-" + number)?.focus()}
          >
            {number}
          </button>
        ))}
      </nav>
      <h3>1 · Reporting entity and period</h3>
      <p>
        {business}.{" "}
        {reports
          .map((r) => r.period.start + " – " + r.period.end)
          .join(" compared with ")}
        .
      </p>
      <h3>2 · Basis of preparation</h3>
      <p>
        These draft schedules use posted journal entries and current review
        choices. Balances are shown at period end. Income and expenses cover the
        selected period. Expenses are shown as positive costs. Amounts are in{" "}
        {thousands ? "thousands of NPR" : "NPR"}.
      </p>
      <h3>3 · Accounting policies and estimates</h3>
      <p>
        Business-specific policies, estimates and other disclosures require
        separate review. Only notes with supporting statement lines follow.
      </p>
      {notes.map(({ number, sections }) => (
        <section key={number}>
          <h3 id={"note-" + number} tabIndex={-1}>
            {number} · {sections.map((s) => s.title).join(" / ")}
          </h3>
          {sections.map(({ title, rows, totals }) => (
            <table key={title} aria-label={title}>
              <thead>
                <tr>
                  <th>{title}</th>
                  {reports.map(({ period }, i) => (
                    <th key={i}>
                      {i ? "Comparison" : "Current"} · {period.end}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, values }) => (
                  <tr key={label}>
                    <td>{label}</td>
                    {cells(values)}
                  </tr>
                ))}
                <tr className="total">
                  <td>Total</td>
                  {cells(totals)}
                </tr>
              </tbody>
            </table>
          ))}
        </section>
      ))}
    </div>
  );
}
