export type Product = { id: number; name: string; sku: string; unit: string };
export type Receipt = {
  id: number;
  reference: string;
  date: string;
  supplier: string;
  payment: string;
  notes: string;
  total: string;
  vat: string;
  lines: [product: string, unit: string, qty: number, cost: string][];
};

// Calculate a display preview in integer paisa. Rust recomputes each posted line.
export function preview(raw: string) {
  if (!/^\d{1,12}([.]\d{1,2})?$/.test(raw)) return 0n;
  const [whole, part = ""] = raw.split(".");
  return BigInt(whole + part.padEnd(2, "0"));
}
