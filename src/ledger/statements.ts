import { money } from "./format";

export const tabs = [
  "Accounts",
  "Balance Sheet",
  "Reports",
  "Income Statement",
  "NFRS",
] as const;
export type BookPage = (typeof tabs)[number];
export function isBookPage(page: string): page is BookPage {
  return tabs.some((tab) => tab === page);
}
export function title(page: BookPage) {
  if (page === "NFRS") return "NFRS for SMEs";
  return page === "Reports" ? "Trial Balance" : page;
}

export const kinds = {
  asset: "Assets",
  liability: "Liabilities",
  income: "Income",
  expense: "Expenses",
  equity: "Equity",
};
export type Kind = keyof typeof kinds;
export type Row = {
  code: string;
  name: string;
  kind: Kind;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
  normal_balance: string;
  activity: string;
  history: [id: number, date: string, memo: string, value: string][];
};
export type Report = {
  rows: Row[];
  debits: string;
  credits: string;
  groups: Record<
    Kind,
    { closing: string; activity: string; debit: string; credit: string }
  >;
  profit: string;
  unclosed_earnings: string;
  equity: string;
  liabilities_and_equity: string;
};

// Account histories use debit-positive figures, statements use the normal side.
export function signed(value: string) {
  return (
    money(value) + (value === "0" ? "" : BigInt(value) > 0n ? " Dr" : " Cr")
  );
}
