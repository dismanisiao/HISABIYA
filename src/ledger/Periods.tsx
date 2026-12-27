import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { money, localDate } from "./format";
type Review = {
  events: [string, string, string][];
  years: [number, string, string, string, string | null][];
  openings: [number, string, string][];
  vat: [string, string, string, string][];
};
function signed(raw: string) {
  return (raw.startsWith("-") ? "−" : "") + money(raw);
}
export default function Periods() {
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Review>("review_books")
        .then((data) => {
          if (active) setReview(data);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    return () => {
      active = false;
    };
  }, [revision]);
  async function save(
    command: string,
    args: Record<string, unknown>,
    form: HTMLFormElement,
  ) {
    setPending(true);
    setError("");
    try {
      await invoke(command, args);
      form.reset();
      setRevision((v) => v + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  if (!isTauri()) return null;
  return (
    <section className="settings-form">
      <h2>Fiscal years</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          void save("add_year", Object.fromEntries(new FormData(f)), f);
        }}
      >
        <label>
          Year label
          <input required name="label" />
        </label>
        <label>
          First day
          <input required name="start" type="date" />
        </label>
        <label>
          Last day
          <input required name="end" type="date" />
        </label>
        <button disabled={pending}>Add year</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {review?.years.map(([year, label, start, end, closed]) => (
        <details key={year}>
          <summary>
            {label} · {start} to {end} {closed ? "· Closed" : ""}
          </summary>
          <h3>Opening balances in NPR</h3>
          {review.openings
            .filter(([id]) => id === year)
            .map(([, account, raw]) => (
              <p key={account}>
                {account} · {money(raw)} {raw.startsWith("-") ? "Cr" : "Dr"}
              </p>
            ))}
          {(closed || end < localDate()) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save(
                  "close_year",
                  { year, end, reopen: Boolean(closed) },
                  e.currentTarget,
                );
              }}
            >
              <p>
                {closed
                  ? "Reopening allows postings in this year again."
                  : "Back up first. Closing blocks postings in this year until reopened."}
              </p>
              <label>
                Type {end} to confirm
                <input required pattern={end} />
              </label>
              <button disabled={pending}>
                {closed ? "Reopen year" : "Close year"}
              </button>
            </form>
          )}
        </details>
      ))}
      <details>
        <summary>Recent activity · latest 100 events</summary>
        {review?.events.map(([date, event, detail], i) => (
          <p key={i}>
            {date} UTC · {event} · {detail}
          </p>
        ))}
      </details>
      <h2>VAT activity · NPR</h2>
      <table>
        <thead>
          <tr>
            <th>Month</th>
            <th>Input</th>
            <th>Output</th>
            <th>Net</th>
          </tr>
        </thead>
        <tbody>
          {review?.vat.map(([month, ...values]) => (
            <tr key={month}>
              <td>{month}</td>
              {values.map((v, i) => (
                <td key={i}>{signed(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {review && !review.vat.length && <p>No VAT postings recorded.</p>}
    </section>
  );
}
