import test from "node:test";
import assert from "node:assert/strict";
import { report } from "../src/nfrs/model.ts";
import { schedules } from "../src/nfrs/notes.ts";

const data = {
  business: "Example",
  accounts: [
    ["1", "5100", "Rent", "expense", "I06", "21"],
    ["2", "5200", "Utilities", "expense", "I06", "21"],
    ["3", "1000", "Cash", "asset", "P08", "10"],
  ],
  postings: [
    ["1", "1", "2026-12-31", "Rent", "1000000"],
    ["2", "2", "2026-12-31", "Utilities", "300000"],
    ["3", "1", "2026-12-31", "Rent", "-1000000"],
    ["3", "2", "2026-12-31", "Utilities", "-300000"],
  ],
};
function run(year, lines = {}) {
  return report(
    data,
    { start: year + "-01-01", end: year + "-12-31" },
    { lines, nature: {}, close: [] },
  );
}
test("Note 21 groups costs and note 11 carries earnings without a closing journal", () => {
  const current = run(2026),
    prior = run(2025);
  assert.equal(prior.available, false);
  const notes = schedules([current, prior]);
  const admin = notes.find((n) => n.number === 21).sections[0];
  assert.deepEqual(
    admin.rows.map((row) => row.values[0]),
    [1000000n, 300000n],
  );
  assert.deepEqual(admin.totals, [1300000n, 0n]);
  assert.equal(
    notes.find((n) => n.number === 11).sections[0].totals[0],
    -1300000n,
  );
});
test("Temporary classifications move the note and reset without changing the ledger", () => {
  const notes = schedules([run(2026, { 2: "I05" })]);
  assert.deepEqual(
    notes
      .filter((n) => n.number >= 20)
      .map((n) => [n.number, n.sections[0].totals[0]]),
    [
      [20, 300000n],
      [21, 1000000n],
    ],
  );
  assert.equal(
    schedules([run(2026)]).some((n) => n.number === 20),
    false,
  );
});
