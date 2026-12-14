export type Direction = "receipt" | "payment";
export type Target = { direction: Direction; id?: number };
export type OpenDocument = Target & {
  id: number;
  contact: number;
  name: string;
  date: string;
  reference: string;
  total: string;
  due: string;
};
export type Posted = {
  id: number;
  direction: Direction;
  name: string;
  date: string;
  reference: string;
  method: string;
  amount: string;
  journal: number;
  lines: [string, string][];
};
export type Register = { documents: OpenDocument[]; history: Posted[] };

// Preserve cash/bank labels for immediate sales. Credit terms never change the original amount.
export function paymentStatus(item: {
  payment: string;
  due: string;
  total: string;
}) {
  if (item.payment !== "Credit") return "Paid · " + item.payment;
  if (item.due === "0") return "Paid";
  return item.due === item.total ? "Unpaid" : "Part paid";
}
