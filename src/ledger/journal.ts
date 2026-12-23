export type Line = {
  id: number;
  account: string;
  side: "debit" | "credit";
  amount: string;
};

export function initialLines(): Line[] {
  return [
    { id: 1, account: "", side: "debit", amount: "" },
    { id: 2, account: "", side: "credit", amount: "" },
  ];
}

function paisa(value: string) {
  if (!/^[0-9]{1,12}([.][0-9]{1,2})?$/.test(value)) return 0n;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(2, "0"));
}

export function summarize(lines: Line[]) {
  const totals = { debit: 0n, credit: 0n };
  for (const line of lines) totals[line.side] += paisa(line.amount);
  const difference = totals.debit - totals.credit;
  const complete = lines.every(line => line.account && paisa(line.amount) > 0n);
  return { totals, difference, complete };
}
