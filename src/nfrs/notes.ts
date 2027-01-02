import { mappings, type Report } from "./model.ts";

// SME 2017 detail lines. A reviewed classification follows its new line.
const references: Record<string, number> = {
  P01: 4,
  P02: 5,
  P03: 6,
  P05: 7,
  P06: 8,
  P07: 9,
  P08: 10,
  P11: 11,
  premium: 11,
  P12: 11,
  P13: 11,
  P15: 12,
  P19: 12,
  P16: 13,
  P18: 14,
  P20: 15,
  P21: 16,
  I01: 17,
  I02: 18,
  I04: 19,
  I05: 20,
  I06: 21,
  I07: 22,
  I09: 23,
  I10: 23,
  I12: 15,
};

export function noteNumbers(lines: string[]) {
  return [
    ...new Set(lines.map((line) => references[line]).filter(Boolean)),
  ].sort((a, b) => a - b);
}

export function schedules(reports: Report[]) {
  const accounts = reports[0].accounts;
  const numbers = noteNumbers(["P11", ...accounts.map((a) => a.line)]);
  const labels = {
    ...mappings.asset,
    ...mappings.liability,
    ...mappings.income,
    ...mappings.expense,
  } as Record<string, string>;
  return numbers.map((number) => {
    // Closing equity includes earnings that have not been posted to capital.
    if (number === 11)
      return {
        number,
        sections: [
          {
            title: "Equity",
            rows: Object.values(mappings.equity).map((label, i) => ({
              label,
              values: reports.map((r) => r.balances[i]),
            })),
            totals: reports.map((r) => r.equity),
          },
        ],
      };
    // Separate flows from closing balances, especially tax expense and tax due.
    const sections = Object.keys(references)
      .filter(
        (line) =>
          references[line] === number && accounts.some((a) => a.line === line),
      )
      .map((line) => ({
        title: labels[line],
        rows: accounts.flatMap(({ a, line: key }, i) =>
          key === line
            ? [
                {
                  label: a[1] + " · " + a[2],
                  values: reports.map((r) => r.accounts[i].value),
                },
              ]
            : [],
        ),
        totals: reports.map((r) => r.get(line)),
      }));
    return { number, sections };
  });
}
