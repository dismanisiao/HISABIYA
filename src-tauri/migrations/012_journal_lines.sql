-- Existing documents retain their two-account source records and foreign keys.
-- All reporting uses the same permanent headers and signed postings.
CREATE TABLE journal_headers (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    posted_on TEXT NOT NULL CHECK(length(posted_on)=10 AND date(posted_on,'+0 days') IS posted_on),
    memo TEXT NOT NULL CHECK(length(trim(memo)) BETWEEN 1 AND 200),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    source_id INTEGER UNIQUE,
    UNIQUE(business_id,id),
    FOREIGN KEY(business_id,source_id) REFERENCES journal_entries(business_id,id)
) STRICT;

CREATE TABLE journal_postings (
    business_id INTEGER NOT NULL,
    entry_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    movement INTEGER NOT NULL CHECK(movement <> 0 AND movement BETWEEN -99999999999999 AND 99999999999999),
    PRIMARY KEY(entry_id,account_id),
    FOREIGN KEY(business_id,account_id) REFERENCES accounts(business_id,id),
    FOREIGN KEY(business_id,entry_id) REFERENCES journal_headers(business_id,id)
        DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE INDEX postings_by_account ON journal_postings(account_id,entry_id);
CREATE INDEX headers_by_date ON journal_headers(business_id,posted_on,id);

-- Preserve existing identifiers, timestamps and exact paisa.
INSERT INTO journal_postings
SELECT j.business_id,l.entry_id,l.account_id,l.movement
FROM journal_lines l JOIN journal_entries j ON j.id=l.entry_id;
INSERT INTO journal_headers(id,business_id,posted_on,memo,created_at,source_id)
SELECT id,business_id,posted_on,memo,created_at,id FROM journal_entries;

-- Lines go first. Inserting the header seals the entry. Deferred references
-- prevent committing any orphan lines if posting fails.
CREATE TRIGGER check_journal_balance BEFORE INSERT ON journal_headers
BEGIN
    SELECT RAISE(ABORT,'Journal must balance') WHERE NOT EXISTS (
        SELECT 1 FROM journal_postings WHERE entry_id=NEW.id AND business_id=NEW.business_id
        GROUP BY entry_id HAVING sum(movement)=0 AND count(*)>=2
    );
END;
CREATE TRIGGER sealed_postings BEFORE INSERT ON journal_postings
WHEN EXISTS (SELECT 1 FROM journal_headers WHERE id=NEW.entry_id)
BEGIN SELECT RAISE(ABORT,'Journal already posted'); END;
CREATE TRIGGER immutable_posting BEFORE UPDATE ON journal_postings
BEGIN SELECT RAISE(ABORT,'Posted lines cannot be edited'); END;
CREATE TRIGGER retain_posting BEFORE DELETE ON journal_postings
BEGIN SELECT RAISE(ABORT,'Posted lines cannot be deleted'); END;
CREATE TRIGGER immutable_header BEFORE UPDATE ON journal_headers
BEGIN SELECT RAISE(ABORT,'Posted journals cannot be edited'); END;
CREATE TRIGGER retain_header BEFORE DELETE ON journal_headers
BEGIN SELECT RAISE(ABORT,'Posted journals cannot be deleted'); END;

-- SQLite serializes writers. The next header id is independent of source ids.
CREATE TRIGGER post_document AFTER INSERT ON journal_entries
BEGIN
    INSERT INTO journal_postings VALUES
        (NEW.business_id,(SELECT coalesce(max(id),0)+1 FROM journal_headers),NEW.debit_id,NEW.paisa),
        (NEW.business_id,(SELECT coalesce(max(id),0)+1 FROM journal_headers),NEW.credit_id,-NEW.paisa);
    INSERT INTO journal_headers(id,business_id,posted_on,memo,created_at,source_id)
    SELECT coalesce(max(id),0)+1,NEW.business_id,NEW.posted_on,NEW.memo,NEW.created_at,NEW.id FROM journal_headers;
END;

DROP VIEW reporting_daily;
DROP VIEW journal_lines;
CREATE VIEW journal_lines AS SELECT entry_id,account_id,movement FROM journal_postings;
CREATE VIEW reporting_daily AS
WITH movements AS (
    SELECT j.business_id, j.posted_on,
           SUM(CASE WHEN a.kind='asset' THEN l.movement ELSE 0 END) AS assets,
           SUM(CASE WHEN a.kind='liability' THEN -l.movement ELSE 0 END) AS liabilities,
           SUM(CASE WHEN a.kind='equity' THEN -l.movement ELSE 0 END) AS equity,
           SUM(CASE WHEN a.kind='income' THEN -l.movement ELSE 0 END) AS income,
           SUM(CASE WHEN a.kind='expense' THEN l.movement ELSE 0 END) AS expenses
    FROM journal_headers j
    JOIN journal_lines l ON l.entry_id=j.id
    JOIN accounts a ON a.id=l.account_id AND a.business_id=j.business_id
    GROUP BY j.business_id, j.posted_on
)
SELECT *, assets - liabilities AS net_assets, income - expenses AS profit_loss
FROM movements;
PRAGMA user_version = 12;
