export type Invoice = {
  id: number;
  business: string;
  date: string;
  customer: string;
  address: string;
  tax_number: string;
  payment: "Credit" | "Cash" | "Bank";
  notes: string;
  total: string;
  due: string;
  vat: string;
  discount: string;
  cost: string;
  profit: string;
  lines: [product: string, unit: string, quantity: number, price: string][];
};
export function numberOf(id: number) {
  return "INV-" + String(id).padStart(6, "0");
}
