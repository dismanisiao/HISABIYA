export type Kind = "asset" | "liability" | "equity" | "income" | "expense";
export type Account = [
  id: string,
  code: string,
  name: string,
  kind: Kind,
  line: string | null,
  note: string | null,
];
export type Posting = [
  account: string,
  entry: string,
  date: string,
  memo: string,
  paisa: string,
];
export type Snapshot = {
  business: string;
  accounts: Account[];
  postings: Posting[];
};
export type Period = { start: string; end: string };
export type Review = {
  lines: Record<string, string>;
  nature: Record<string, string>;
  close: string[];
};
export const groups = {
  fixed: {
    P01: "Property, plant and equipment",
    P02: "Intangible assets",
    bio: "Biological assets",
    property: "Investment property",
    associates: "Investments in associates",
    investments: "Other investments",
    deferred: "Deferred tax assets",
    longDue: "Other receivables",
    P03: "Other non-current assets",
  },
  current: {
    short: "Investments",
    P05: "Inventories",
    living: "Biological assets",
    taxDue: "Income tax receivable",
    P06: "Trade and other receivables",
    P07: "Other current assets",
    sale: "Assets held for sale",
    P08: "Cash and cash equivalents",
  },
  long: {
    P15: "Loans and borrowings",
    benefits: "Employee benefits",
    grants: "Deferred government grants or revenue",
    derivatives: "Derivative financial liabilities",
    provisions: "Provisions",
    taxLater: "Deferred tax liabilities",
    P16: "Other non-current liabilities",
  },
  due: {
    P19: "Loans and borrowings",
    P18: "Trade and other payables",
    P20: "Income tax liability",
    wages: "Employee benefits",
    provision: "Provisions",
    related: "Liabilities linked to assets held for sale",
    P21: "Other current liabilities",
  },
};
export const mappings = {
  asset: { ...groups.fixed, ...groups.current },
  liability: { ...groups.long, ...groups.due },
  equity: {
    P11: "Share capital",
    premium: "Share premium / discount",
    P12: "Reserves",
    P13: "Accumulated profit or loss",
  },
  income: {
    I01: "Revenue from operations",
    I04: "Other income",
    I09: "Finance income",
    discontinued: "Discontinued operations",
  },
  expense: {
    I02: "Cost of sales",
    I05: "Distribution expenses",
    I06: "Administrative expenses",
    I07: "Other operating expenses",
    I10: "Finance costs",
    I12: "Income tax expense",
    discontinued: "Discontinued operations",
  },
};
export const costs = {
  materials: "Merchandise consumed",
  staff: "Staff costs and expenses",
  depreciation: "Depreciation and amortisation",
  other: "Other operating expenses",
};
export const operating = ["I02", "I05", "I06", "I07"];
export const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);
export function format(value: bigint, thousands = false) {
  const abs = value < 0n ? -value : value;
  const cents = thousands ? (abs + 500n) / 1000n : abs;
  const fraction = String(cents % 100n).padStart(2, "0");
  const text =
    (cents / 100n).toLocaleString("en-IN") +
    (thousands && fraction === "00" ? "" : "." + fraction);
  return value < 0n ? "(" + text + ")" : text;
}
export function lineOf(a: Account, review: Review) {
  const line = review.lines[a[0]] ?? a[4] ?? "";
  return Object.hasOwn(mappings[a[3]], line) ? line : "";
}
function groupBy(postings: Posting[], index: 0 | 1) {
  const result: Record<string, Posting[]> = {};
  for (const p of postings) (result[p[index]] ??= []).push(p);
  return result;
}
// Only pure income/expense and equity transfers can be reviewed as closes.
// A memo alone is never reliable evidence that a journal clears earnings.
export function candidates(s: Snapshot) {
  const kinds = new Map(s.accounts.map((a) => [a[0], a[3]]));
  return Object.values(groupBy(s.postings, 1)).filter(
    (ps) =>
      ps.every((p) =>
        ["income", "expense", "equity"].includes(kinds.get(p[0])!),
      ) &&
      ps.some((p) => kinds.get(p[0]) === "equity") &&
      ps.some((p) => kinds.get(p[0]) !== "equity"),
  );
}
export type Breakdown = { change: bigint; purchases: bigint; wages: bigint };
export function report(
  s: Snapshot,
  period: Period,
  review: Review,
  detail?: Breakdown,
) {
  const { start, end } = period;
  const closing = new Set(review.close);
  const history = groupBy(
    s.postings.filter((p) => p[2] <= end),
    0,
  );
  const problems: string[] = [],
    natureProblems: string[] = [];
  // Only detail lines are assignable. Summing direct postings (never rolled-up
  // parent balances) prevents circular totals and duplicate classifications.
  const totals: Record<string, bigint> = {};
  const get = (key: string) => totals[key] ?? 0n;
  const add = (key: string, v: bigint) => {
    totals[key] = get(key) + v;
  };
  const components = Object.keys(mappings.equity);
  const opening = [0n, 0n, 0n, 0n];
  const movements = new Map<string, bigint[]>();
  let ledgerEquity = 0n;
  const accounts = s.accounts.map((a) => {
    const [id, code, name, kind] = a;
    const line = lineOf(a, review);
    const profit = kind === "income" || kind === "expense";
    const sign = kind === "asset" || kind === "expense" ? 1n : -1n;
    const entries = history[id] ?? [];
    let before = 0n,
      activity = 0n,
      ending = 0n;
    for (const [, entry, date, memo, raw] of entries) {
      const amount = BigInt(raw) * sign;
      ending += amount;
      // Prior transfers are already in opening balances. Skip both legs of
      // current technical closes so this period's profit flows to equity once.
      if (date < start) before += amount;
      else if (!closing.has(entry)) {
        activity += amount;
        if (kind === "equity" && line) {
          const label = date + " · #" + entry + " " + memo;
          const row = movements.get(label) ?? [0n, 0n, 0n, 0n];
          row[components.indexOf(line)] += amount;
          movements.set(label, row);
        }
      }
    }
    if (profit || kind === "equity")
      ledgerEquity += kind === "expense" ? -ending : ending;
    if (profit) opening[3] += kind === "expense" ? -before : before;
    if (kind === "equity" && line) opening[components.indexOf(line)] += before;
    const value = profit ? activity : ending;
    const nature =
      review.nature[id] ??
      (["5100", "5200"].includes(code) &&
      line === "I06" &&
      ["Rent", "Utilities"].includes(name)
        ? "other"
        : "");
    const label = code + " " + name + " · NPR " + format(value);
    if (!line && (value || (kind === "equity" && (before || activity))))
      problems.push(label + " · missing " + kind + " classification");
    if (line)
      add(line, line === "discontinued" && kind === "expense" ? -value : value);
    // Supporting detail replaces the COGS total only in the nature view.
    if (operating.includes(line) && value && !(line === "I02" && detail)) {
      if (Object.hasOwn(costs, nature)) add(nature, value);
      else natureProblems.push(label + " · classify by nature");
    }
    return {
      a,
      line,
      nature,
      value,
      entries: profit
        ? entries.filter((p) => p[2] >= start && !closing.has(p[1]))
        : entries,
    };
  });
  if (detail) {
    add("change", detail.change);
    add("materials", detail.purchases);
    add("staff", detail.wages);
    const variance =
      detail.purchases + detail.wages - detail.change - get("I02");
    if (variance)
      natureProblems.push(
        "Cost of sales breakdown differs by " + variance + " paisa",
      );
  }
  // Both presentations explain the same operating result. A missing nature
  // breakdown must never replace the posted profit used by the equity schedule.
  const gross = get("I01") - get("I02");
  const op = gross + get("I04") - get("I05") - get("I06") - get("I07");
  const byNature =
    get("I01") + get("I04") + get("change") - sum(Object.keys(costs).map(get));
  if (op !== byNature)
    natureProblems.push(
      "Operating profit difference (nature less function) · " +
        (byNature - op) +
        " paisa",
    );
  const pretax = op + get("I09") - get("I10");
  const continuing = pretax - get("I12");
  const net = continuing + get("discontinued");
  const rows: [string, bigint[]][] = [
    ["Opening balance", opening],
    ["Net income", [0n, 0n, 0n, net]],
    ...movements,
  ];
  const balances = components.map((_, i) => sum(rows.map(([, v]) => v[i])));
  const equity = sum(balances);
  if (equity !== ledgerEquity)
    problems.push(
      "Equity differs from the ledger by " + (equity - ledgerEquity) + " paisa",
    );
  const subtotal = (group: object) => sum(Object.keys(group).map(get));
  const fixed = subtotal(groups.fixed),
    current = subtotal(groups.current),
    long = subtotal(groups.long),
    due = subtotal(groups.due);
  const assets = fixed + current,
    liabilities = long + due;
  // Derive equity independently so an omitted balance cannot disappear into it.
  const difference = assets - equity - liabilities;
  if (difference)
    problems.push(
      "Assets less equity and liabilities · " + difference + " paisa",
    );
  return {
    period,
    accounts,
    get,
    problems,
    natureProblems,
    gross,
    op,
    byNature,
    pretax,
    continuing,
    net,
    rows,
    balances,
    equity,
    fixed,
    current,
    long,
    due,
    assets,
    liabilities,
    difference,
    available: s.postings.some((p) => p[2] <= end),
  };
}
export type Report = ReturnType<typeof report>;
