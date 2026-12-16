import { useEffect, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { NavigationIcon } from "../workspace/Sidebar";
import { AccountFields } from "./Fields";
import { localDate } from "./format";
import { tabs, title, type BookPage, type Report } from "./statements";
import SmeStatements from "./SmeStatements";
import StatementTable from "./StatementTable";
import "./ledger.css";
import "./accounting.css";

function AccountEditor({
  cancel,
  saved,
}: {
  cancel: () => void;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await invoke(
        "create_account",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      saved();
    } catch (reason) {
      setError(String(reason));
      setBusy(false);
    }
  }
  return (
    <form data-editor="" onSubmit={save}>
      <h2 className="wide">New account</h2>
      <AccountFields />
      {error && (
        <p className="wide" role="alert">
          {error}
        </p>
      )}
      <div className="buttons wide">
        <button type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
        <button disabled={busy} className="primary">
          {busy ? "Saving…" : "Save account"}
        </button>
      </div>
    </form>
  );
}

function Results({
  page,
  start,
  end,
  search,
}: {
  page: BookPage;
  start: string;
  end: string;
  search: string;
}) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  // Changing dates remounts this component. Ignore responses to superseded reads.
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
    return <p>Open HISABIYA on your desktop to read the local ledger.</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!report) return <p>Loading balances…</p>;
  return (
    <>
      <div className="book-caption">
        <span>
          {start
            ? start + " to " + end
            : (page === "Income Statement"
                ? "All activity through "
                : "As of ") + end}{" "}
          · NPR
        </span>
        {page === "Reports" && report.debits === report.credits && (
          <strong role="status">Debits and credits match</strong>
        )}
        {page === "Balance Sheet" &&
          report.groups.asset.closing === report.liabilities_and_equity && (
            <strong role="status">Assets match liabilities and equity</strong>
          )}
        {page === "Accounts" && <span>{report.rows.length} accounts</span>}
      </div>
      <StatementTable key={page} page={page} search={search} report={report} />
    </>
  );
}

type Props = {
  page: BookPage;
  navigate: (page: BookPage | "Transactions") => void;
};
// Reset the new-account editor after confirming a tab change.
function BookHeader({
  page,
  navigate,
  refresh,
}: Props & { refresh: () => void }) {
  const [editing, setEditing] = useState(false);
  const accounts = page === "Accounts";
  return (
    <>
      <header>
        <h1>{title(page)}</h1>
        <div className="buttons">
          <button onClick={() => navigate("Transactions")}>Journal →</button>
          {accounts && !editing && isTauri() && (
            <button className="primary" onClick={() => setEditing(true)}>
              ＋ Add account
            </button>
          )}
        </div>
      </header>
      {accounts && editing && (
        <AccountEditor
          cancel={() => setEditing(false)}
          saved={() => {
            setEditing(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

export default function Accounting({ page, navigate }: Props) {
  // Preserve the applied reporting period and account search across the tabs.
  const [period, setPeriod] = useState(() => ({ start: "", end: localDate() }));
  const [search, setSearch] = useState("");

  const [revision, setRevision] = useState(0);
  const accounts = page === "Accounts";
  const sme = page === "NFRS";
  const [comparison, setComparison] = useState({
    priorStart: "",
    priorEnd: "",
  });
  const [compare, setCompare] = useState(false);
  const range = sme || page === "Reports" || page === "Income Statement";
  const start = range ? period.start : "";
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const end = String(data.get("end"));
    const from = range ? String(data.get("start")) : period.start;
    if (sme) {
      setComparison({
        priorStart: String(data.get("priorStart") ?? ""),
        priorEnd: String(data.get("priorEnd") ?? ""),
      });
    }
    setPeriod({ start: from > end ? "" : from, end });
    setRevision((n) => n + 1);
  }
  return (
    <div className="ledger book">
      <nav className="book-tabs" aria-label="Accounting views">
        {tabs.map((tab) => (
          <button
            key={tab}
            aria-current={page === tab ? "page" : undefined}
            onClick={() => navigate(tab)}
          >
            <NavigationIcon
              name={
                tab === "Accounts"
                  ? "accounts"
                  : tab === "NFRS"
                    ? "nfrs"
                    : "reports"
              }
            />
            {title(tab)}
          </button>
        ))}
      </nav>
      <div className="book-content">
        <BookHeader
          key={page}
          page={page}
          navigate={navigate}
          refresh={() => {
            setSearch("");
            setRevision((n) => n + 1);
          }}
        />
        <form className="book-options" key={"options-" + page} onSubmit={apply}>
          {accounts && (
            <label className="account-search">
              Search accounts
              <input
                type="search"
                placeholder="Search name, type or code"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
          {range && (
            <label>
              From
              <input
                name="start"
                required={sme && compare}
                type="date"
                defaultValue={period.start}
                onChange={(event) => {
                  const end =
                    event.currentTarget.form?.elements.namedItem("end");
                  if (end instanceof HTMLInputElement)
                    end.min = event.currentTarget.value;
                }}
              />
            </label>
          )}
          <label>
            {range ? "Through" : "As of"}
            <input
              type="date"
              name="end"
              min={start}
              required
              defaultValue={period.end}
            />
          </label>
          {sme && (
            <label className="sme-compare">
              <input
                type="checkbox"
                checked={compare}
                onChange={(e) => setCompare(e.target.checked)}
              />
              Compare periods
            </label>
          )}
          {sme && compare && (
            <>
              <label>
                Prior from
                <input
                  type="date"
                  name="priorStart"
                  required
                  defaultValue={comparison.priorStart}
                />
              </label>
              <label>
                Prior through
                <input
                  type="date"
                  name="priorEnd"
                  required
                  defaultValue={comparison.priorEnd}
                />
              </label>
            </>
          )}
          <button>Apply</button>
        </form>
        {sme ? (
          <SmeStatements
            start={start}
            end={period.end}
            revision={revision}
            {...comparison}
          />
        ) : (
          <Results
            key={start + period.end + revision}
            page={page}
            start={start}
            end={period.end}
            search={search}
          />
        )}
      </div>
    </div>
  );
}
