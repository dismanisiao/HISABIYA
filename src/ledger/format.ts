// Keep signed balances exact through formatting. Debits are positive.
export function money(raw: string) {
  const n = BigInt(raw);
  const amount = n < 0n ? -n : n;
  return (
    (amount / 100n).toLocaleString("en-IN") +
    "." +
    String(amount % 100n).padStart(2, "0")
  );
}

// Use the calendar date in the desktop user's time zone.
export function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
