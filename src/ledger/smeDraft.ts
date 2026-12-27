import type { Entries, Period } from "./adjustments";

export type Draft = { entries: Entries; notes: Entries };
export function readDraft(key: string): Draft {
  const empty = { entries: {}, notes: {} };
  if (!key) return empty;
  const raw = localStorage.getItem(key);
  if (!raw) return empty;
  const draft = JSON.parse(raw);
  for (const group of [draft.entries, draft.notes]) {
    if (
      !group ||
      typeof group !== "object" ||
      Array.isArray(group) ||
      Object.values(group).some((value) => typeof value !== "string")
    )
      throw Error("Invalid saved draft");
  }
  return draft;
}

function decimal(raw: string) {
  const n = BigInt(raw);
  const absolute = n < 0n ? -n : n;
  return (
    (n < 0n ? "-" : "") +
    absolute / 100n +
    "." +
    String(absolute % 100n).padStart(2, "0")
  );
}

export function spreadsheet(
  business: string,
  lines: {
    title: string;
    code: string;
    label: string;
    note: string | null;
    statement: string;
  }[],
  periods: { range: string; data: Period; notes: Entries }[],
) {
  // Keep free text in one cell and prevent spreadsheet formula interpretation.
  const text = (value: string) =>
    value.replace(/[\r\n\t]+/g, " ").replace(/^(?=\s*[=+@-])/, "'");
  const rows = [["Draft NFRS for SMEs 2017", text(business), "NPR"]];
  for (const { range, data, notes } of periods) {
    rows.push([], ["Reporting period", range]);
    for (const warning of data.warnings) rows.push(["Review", text(warning)]);
    rows.push([
      "Statement",
      "Code",
      "Particulars",
      "Note",
      "Amount",
      "Capital",
      "Reserves",
      "Retained earnings",
      "Disclosure",
    ]);
    for (const l of lines) {
      const isNote = l.statement === "notes";
      const equity = data.equity[l.code];
      rows.push([
        text(l.title),
        l.code,
        text(l.label),
        l.note ?? "",
        isNote ? "" : decimal(data.values[l.code]),
        ...(equity ? equity.slice(0, 3).map(decimal) : ["", "", ""]),
        isNote ? text(notes[l.code] || "Pending review") : "",
      ]);
    }
  }
  return rows.map((row) => row.join("\t")).join("\n");
}
