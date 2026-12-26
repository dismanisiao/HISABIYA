-- Historical schema 12 from feature/double-entry-journal.
-- Kept as a fixture because database-foundation also uses user_version 12
-- for a different schema; this is not a migration for the current branch.
ALTER TABLE journal_entries ADD COLUMN split_count INTEGER NOT NULL DEFAULT 0 CHECK(split_count >= 0);

CREATE TABLE journal_splits (
    entry_id INTEGER NOT NULL REFERENCES journal_entries(id),
    business_id INTEGER NOT NULL,
    line_number INTEGER NOT NULL CHECK(line_number > 0),
    account_id INTEGER NOT NULL,
    movement INTEGER NOT NULL CHECK(movement <> 0),
    PRIMARY KEY(entry_id,line_number),
    FOREIGN KEY(business_id,entry_id) REFERENCES journal_entries(business_id,id),
    FOREIGN KEY(business_id,account_id) REFERENCES accounts(business_id,id)
) STRICT;

CREATE TRIGGER prevent_split_edit BEFORE UPDATE ON journal_splits
BEGIN SELECT RAISE(ABORT,'Posted transaction lines cannot be edited'); END;
CREATE TRIGGER prevent_split_delete BEFORE DELETE ON journal_splits
BEGIN SELECT RAISE(ABORT,'Posted transaction lines cannot be removed'); END;

DROP VIEW journal_lines;
CREATE VIEW journal_lines AS
SELECT s.entry_id,s.account_id,s.movement FROM journal_splits s
UNION ALL
SELECT j.id,j.debit_id,j.paisa FROM journal_entries j
WHERE NOT EXISTS (SELECT 1 FROM journal_splits s WHERE s.entry_id=j.id)
UNION ALL
SELECT j.id,j.credit_id,-j.paisa FROM journal_entries j
WHERE NOT EXISTS (SELECT 1 FROM journal_splits s WHERE s.entry_id=j.id);

PRAGMA user_version = 12;
