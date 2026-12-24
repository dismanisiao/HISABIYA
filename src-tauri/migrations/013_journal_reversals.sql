-- Link a correcting transaction to the manual journal entry it reverses.
ALTER TABLE journal_entries ADD COLUMN reverses_entry_id INTEGER
    REFERENCES journal_entries(id);
CREATE UNIQUE INDEX journal_entry_reversal_once
    ON journal_entries(reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
PRAGMA user_version = 13;
