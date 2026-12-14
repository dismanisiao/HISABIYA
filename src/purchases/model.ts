export type Receipt = {
  id: number;
  reference: string;
  date: string;
  supplier: string;
  payment: string;
  notes: string;
  total: string;
  due: string;
  vat: string;
  lines: [product: string, unit: string, qty: number, cost: string][];
};
