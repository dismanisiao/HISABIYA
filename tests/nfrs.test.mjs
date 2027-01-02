import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { report, format, candidates } from "../src/nfrs/model.ts";

const period = { start: "2026-01-01", end: "2026-12-31" };
const prior = "2025-12-31";
const review = {
  lines: {},
  nature: { salary: "staff", rent: "other", insurance: "other", bad: "other" },
  close: [],
};
const support = { change: 6000000n, purchases: 45500000n, wages: 4500000n };
function fixture(rows) {
  const accounts = [],
    postings = [];
  for (const [
    id,
    kind,
    line,
    value,
    date = period.start,
    entry = date,
  ] of rows) {
    if (!accounts.some((a) => a[0] === id))
      accounts.push([id, id, id, kind, line, null]);
    if (value)
      postings.push([id, entry, date, "Example", String(value * 100000)]);
  }
  return { business: "Example", accounts, postings };
}
function worked(missing = 0) {
  return fixture([
    ["capital", "equity", "P11", -300, prior],
    ["earnings", "equity", "P13", -50, prior],
    ["cash", "asset", "P08", 350, prior],
    ["cash", "asset", "P08", -325],
    ["equipment", "asset", "P01", 300],
    ["goodwill", "asset", "P02", 40],
    ["stock", "asset", "P05", 210],
    ["due", "asset", "P06", 80],
    ["prepaid", "asset", "P07", 5],
    ["loan", "liability", "P15", -150],
    ["creditors", "liability", "P18", -80],
    ["wages", "liability", "wages", -5 + missing],
    ["interest", "liability", "P18", -5],
    ["tax", "liability", "P20", -10],
    ["sales", "income", "I01", -615],
    ["commission", "income", "I04", -20],
    ["cost", "expense", "I02", 440 - missing],
    ["salary", "expense", "I06", 60],
    ["rent", "expense", "I06", 30],
    ["insurance", "expense", "I06", 10],
    ["bad", "expense", "I07", 10],
    ["finance", "expense", "I10", 15],
    ["charge", "expense", "I12", 10],
  ]);
}
test("section 5 exact paisa and both presentations", () => {
  const s = worked();
  const original = structuredClone(s);
  const r = report(s, period, review, support);
  assert.deepEqual([...r.problems, ...r.natureProblems], []);
  const expected = JSON.parse(
    readFileSync(
      new URL("../docs/nfrs/HISABIYA-NFRS-Only.md", import.meta.url),
      "utf8",
    )
      .split("```json")[1]
      .split("```")[0],
  );
  const debit =
    r.assets +
    r.accounts
      .filter((a) => a.a[3] === "expense")
      .reduce((n, a) => n + a.value, 0n);
  assert.deepEqual(
    {
      unit: "paisa",
      trial_balance_each_side: Number(debit),
      gross_profit: Number(r.gross),
      operating_profit_by_function: Number(r.op),
      operating_profit_by_nature: Number(r.byNature),
      profit_before_tax: Number(r.pretax),
      net_income: Number(r.net),
      closing_retained_earnings: Number(r.balances[3]),
      total_equity: Number(r.equity),
      non_current_assets: Number(r.fixed),
      current_assets: Number(r.current),
      total_assets: Number(r.assets),
      non_current_liabilities: Number(r.long),
      current_liabilities: Number(r.due),
      total_liabilities: Number(r.liabilities),
      total_equity_and_liabilities: Number(r.equity + r.liabilities),
      difference: Number(r.difference),
    },
    expected,
  );
  assert.deepEqual(s, original);
});
test("missing nature detail leaves function usable", () => {
  const r = report(worked(), period, review);
  assert.equal(r.op, 8500000n);
  assert.match(r.natureProblems.join(" "), /cost/);
});
test("duplicate salary in direct wages is caught", () => {
  const r = report(worked(), period, review, {
    ...support,
    wages: support.wages + 6000000n,
  });
  assert.equal(r.op - r.byNature, 6000000n);
  assert.ok(r.natureProblems.length);
});
test("omitted wage accrual still balances", () => {
  const r = report(worked(5), period, review, { ...support, wages: 4000000n });
  assert.deepEqual(
    [r.net, r.equity, r.liabilities, r.difference],
    [6500000n, 41500000n, 24500000n, 0n],
  );
});
test("April includes a March bill and excludes May", () => {
  const r = report(
    fixture([
      ["bill", "liability", "P18", -60, "2026-03-31"],
      ["stock", "asset", "P05", 60, "2026-03-31"],
      ["stock", "asset", "P05", -12, "2026-04-01"],
      ["cost", "expense", "I02", 12, "2026-04-01"],
      ["sales", "income", "I01", -15, "2026-04-30"],
      ["cash", "asset", "P08", 15, "2026-04-30"],
      ["cash", "asset", "P08", 3, "2026-05-01"],
    ]),
    { start: "2026-04-01", end: "2026-04-30" },
    review,
  );
  assert.deepEqual([r.net, r.assets, r.difference], [300000n, 6300000n, 0n]);
});
test("technical close does not duplicate earnings", () => {
  const s = worked();
  for (const [id, , , kind] of s.accounts)
    if (["income", "expense"].includes(kind))
      s.postings.push([
        id,
        "close",
        period.end,
        "Transfer",
        String(-BigInt(s.postings.find((p) => p[0] === id)[4])),
      ]);
  s.postings.push(["earnings", "close", period.end, "Transfer", "-6000000"]);
  assert.equal(candidates(s).length, 1);
  const r = report(s, period, { ...review, close: ["close"] }, support);
  assert.deepEqual([r.net, r.equity, r.difference], [6000000n, 41000000n, 0n]);
  assert.deepEqual(r.problems, []);
});
test("loss, capital, distribution and reserve transfer", () => {
  const r = report(
    fixture([
      ["capital", "equity", "P11", -100, prior],
      ["capital", "equity", "P11", -10],
      ["loss", "expense", "I07", 20],
      ["draw", "equity", "P13", 5],
      ["retained", "equity", "P13", 7],
      ["reserve", "equity", "P12", -7],
      ["cash", "asset", "P08", 85],
    ]),
    period,
    review,
  );
  assert.equal(r.equity, 8500000n);
  assert.deepEqual(r.problems, []);
});
test("wrong account type cannot silently map to a subtotal", () => {
  const r = report(worked(), period, {
    ...review,
    lines: { cash: "I01", loan: "P17" },
  });
  assert.match(r.problems.join(" "), /cash/);
  assert.match(r.problems.join(" "), /loan/);
});
test("missing history, zero and display units", () => {
  assert.equal(
    report(worked(), { start: "2024-01-01", end: "2024-12-31" }, review)
      .available,
    false,
  );
  assert.equal(format(0n, true), "0");
  assert.equal(format(66000000n, true), "660");
  assert.equal(format(-123n), "(1.23)");
});
test("prior closing equity becomes opening equity even without a technical transfer", () => {
  const s = fixture([
    ["sales", "income", "I01", -40, prior],
    ["cash", "asset", "P08", 350, prior],
    ["capital", "equity", "P11", -310, prior],
    ["sales", "income", "I01", -60],
    ["cash", "asset", "P08", 60],
  ]);
  const first = report(s, { start: "2025-01-01", end: prior }, review);
  const next = report(s, period, review);
  assert.equal(first.equity, 35000000n);
  assert.equal(
    next.rows[0][1].reduce((a, b) => a + b),
    first.equity,
  );
  assert.equal(next.net, 6000000n);
  assert.equal(next.equity, 41000000n);
  assert.deepEqual(next.problems, []);
});
test("a supported zero stays available and a contra asset reduces its parent", () => {
  const s = fixture([
    ["equipment", "asset", "P01", 5],
    ["depreciation", "asset", "P01", -5],
  ]);
  const r = report(s, period, review);
  assert.equal(r.available, true);
  assert.equal(r.fixed, 0n);
  assert.equal(r.difference, 0n);
});
