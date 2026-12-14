export type Contact = {
  id: number | null;
  name: string;
  customer: boolean;
  supplier: boolean;
  phone: string;
  email: string;
  address: string;
  tax_number: string;
  credit_limit: string;
  terms: string;
  payable: string;
  receivable: string;
};
export type Role = "Customer" | "Supplier" | "Both";
export function roleOf(c: Contact): Role {
  return c.customer ? (c.supplier ? "Both" : "Customer") : "Supplier";
}
