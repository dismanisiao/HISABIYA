export type Period = {
  values: Record<string, string>;
  equity: Record<string, string[]>;
  sources: Record<string, [string, string][]>;
  warnings: string[];
};
export type Entries = Record<string, string>;

export function paisa(input: string) {
  if (!input) return 0n;
  if (!/^-?\d{1,15}(\.\d{0,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.replace("-", "").split(".");
  return BigInt(whole + fraction.padEnd(2, "0")) * (input.startsWith("-") ? -1n : 1n);
}

export function adjust(base: Period, lines: {code:string; formula:string|null}[], entries: Entries): Period {
  const values = {...base.values};
  const equity = {...base.equity};
  const read = (key: string) => paisa(entries[key] || "") ?? 0n;
  const n = (key: string) => BigInt(values[key]);
  for (const key of ["C02","C03","F03","F04","F10","F15","F16","F19"]) {
    if (entries[key]) values[key] = String(read(key));
  }
  // Use the same ordered row expressions as the desktop template.
  for (const {code, formula} of lines) {
    if (!formula || !/^[CF]/.test(code)) continue;
    let total = 0n, sign = 1n;
    for (const token of formula.split(/\s+/)) {
      if (token === "+") sign = 1n;
      else if (token === "−") sign = -1n;
      else total += sign * n(token);
    }
    values[code] = String(total);
  }
  function row(key:string, parts:bigint[]) {
    values[key] = String(parts.reduce((a,b)=>a+b,0n));
    equity[key] = [...parts.map(String), values[key]];
  }
  const indices = [0,1,2];
  row("E02", indices.map(i=>read("E02."+i)));
  row("E03", indices.map(i=>BigInt(equity.E01[i])+BigInt(equity.E02[i])));
  row("E05", [0n,n("C02")+n("C03"),0n]);
  row("E07", [0n,0n,read("E07")]);
  row("E08", [read("capital"),read("reserves"),-read("capital")-read("reserves")]);
  row("E09", indices.map(i=>["E03","E04","E05","E06","E07","E08"].reduce(
    (sum,k)=>sum+(k==="E07"? -1n:1n)*BigInt(equity[k][i]),0n)));
  const warnings = new Set(base.warnings);
  function reconcile(ok:boolean, message:string) {
    if (ok) warnings.delete(message);
    else warnings.add(message);
  }
  reconcile(["P11","P12","P13"].every((k,i)=>values[k]===equity.E09[i]),"Equity components do not reconcile");
  reconcile(values.F21===values.P08,"Cash flows do not reconcile to cash and bank balances");
  return { ...base, values, equity, warnings:[...warnings] };
}
