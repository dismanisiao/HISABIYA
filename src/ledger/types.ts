export type Snapshot = {
  name: string;
  accounts: [
    id: number,
    code: string,
    name: string,
    kind: string,
    balance: string,
  ][];
  choices: [number, "category" | "payment"][];
  entries: [
    id: number,
    date: string,
    memo: string,
    debit: string,
    credit: string,
    paisa: string,
    expense: number | null,
    voucher: string,
    reference: string | null,
  ][];
};
