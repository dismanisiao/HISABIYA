-- Only the starter Cash and Bank accounts are eligible payment sources.
-- Keep cost of goods sold reserved for inventory transactions.
CREATE VIEW expense_choices AS
SELECT id, CASE WHEN kind='asset' THEN 'payment' ELSE 'category' END AS role
FROM accounts WHERE business_id=(SELECT id FROM current_business) AND (
    (kind='asset' AND ((code='1000' AND name='Cash') OR (code='1010' AND name='Bank')))
    OR (kind='expense' AND code<>'5000')
);

-- The linked permanent journal entry holds the amount, date, memo and accounts.
CREATE TABLE expenses (
    id INTEGER PRIMARY KEY,
    entry_id INTEGER NOT NULL UNIQUE REFERENCES journal_entries(id)
) STRICT;

-- Create the local audit event in the same transaction as its source document.
CREATE TABLE audit_events (
    id INTEGER PRIMARY KEY,
    event TEXT NOT NULL,
    entry_id INTEGER NOT NULL REFERENCES journal_entries(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TRIGGER audit_expense AFTER INSERT ON expenses
BEGIN
    INSERT INTO audit_events(event,entry_id) VALUES ('expense.posted',NEW.entry_id);
END;
PRAGMA user_version = 4;
