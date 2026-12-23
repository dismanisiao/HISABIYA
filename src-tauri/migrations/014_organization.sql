ALTER TABLE businesses ADD COLUMN pan_vat_no TEXT
    CHECK(pan_vat_no IS NULL OR length(trim(pan_vat_no)) BETWEEN 1 AND 40);
ALTER TABLE fiscal_years ADD COLUMN status TEXT NOT NULL DEFAULT 'open'
    CHECK(status IN ('open','closed'));

-- An unconfigured workspace can still post. A closed period is fixed until
-- explicitly reopened. All document and manual postings create a header.
CREATE TRIGGER closed_period BEFORE INSERT ON journal_headers
WHEN EXISTS (SELECT 1 FROM fiscal_years WHERE business_id=NEW.business_id
    AND status='closed' AND NEW.posted_on BETWEEN start_date AND end_date)
BEGIN SELECT RAISE(ABORT,'Fiscal year is closed'); END;
CREATE TRIGGER retain_closed_period BEFORE DELETE ON fiscal_years WHEN OLD.status='closed'
BEGIN SELECT RAISE(ABORT,'Reopen the fiscal year first'); END;
CREATE TRIGGER fixed_closed_period BEFORE UPDATE OF start_date,end_date,business_id ON fiscal_years
WHEN OLD.status='closed'
BEGIN SELECT RAISE(ABORT,'Reopen the fiscal year first'); END;

ALTER TABLE accounts ADD COLUMN parent_account_id INTEGER REFERENCES accounts(id);
ALTER TABLE accounts ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1));
CREATE INDEX accounts_parent ON accounts(parent_account_id);
-- A parent must belong to the same workspace and accounting class.
CREATE TRIGGER account_tree_insert AFTER INSERT ON accounts WHEN NEW.parent_account_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT,'Invalid parent account') WHERE NEW.parent_account_id=NEW.id OR NOT EXISTS
      (SELECT 1 FROM accounts WHERE id=NEW.parent_account_id AND business_id=NEW.business_id AND kind=NEW.kind);
END;
CREATE TRIGGER account_tree_update AFTER UPDATE OF parent_account_id,kind,business_id ON accounts
BEGIN
    SELECT RAISE(ABORT,'Invalid account group') WHERE
      (NEW.parent_account_id IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM accounts WHERE id=NEW.parent_account_id AND business_id=NEW.business_id AND kind=NEW.kind))
      OR EXISTS (SELECT 1 FROM accounts WHERE parent_account_id=NEW.id
        AND (business_id<>NEW.business_id OR kind<>NEW.kind));
    SELECT RAISE(ABORT,'Account hierarchy cycle') WHERE EXISTS (
        WITH RECURSIVE ancestors(id) AS (
            SELECT NEW.parent_account_id UNION
            SELECT a.parent_account_id FROM accounts a JOIN ancestors x ON a.id=x.id
        ) SELECT 1 FROM ancestors WHERE id=NEW.id
    );
END;
CREATE TRIGGER active_posting_account BEFORE INSERT ON journal_postings
WHEN EXISTS (SELECT 1 FROM accounts WHERE id=NEW.account_id AND is_active=0)
BEGIN SELECT RAISE(ABORT,'Account is inactive'); END;

CREATE TABLE owners (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 150),
    UNIQUE(business_id,id)
) STRICT;

-- An attribution links one owner to one capital journal. Date, amount and
-- method are read from the posted journal, avoiding duplicate editable totals.
CREATE TABLE capital_contributions (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL,
    owner_id INTEGER NOT NULL,
    journal_entry_id INTEGER NOT NULL UNIQUE,
    FOREIGN KEY(business_id,owner_id) REFERENCES owners(business_id,id),
    FOREIGN KEY(business_id,journal_entry_id) REFERENCES journal_headers(business_id,id)
) STRICT;
CREATE TRIGGER check_capital BEFORE INSERT ON capital_contributions
BEGIN
    SELECT RAISE(ABORT,'Expected asset debits and equity credits') WHERE NOT EXISTS (
      SELECT 1 FROM journal_postings p JOIN accounts a ON a.id=p.account_id
      WHERE p.entry_id=NEW.journal_entry_id AND p.business_id=NEW.business_id
      GROUP BY p.entry_id HAVING min((p.movement>0 AND a.kind='asset') OR
                                    (p.movement<0 AND a.kind='equity'))=1
    );
END;
CREATE TRIGGER fixed_capital BEFORE UPDATE ON capital_contributions
BEGIN SELECT RAISE(ABORT,'Posted contributions cannot be edited'); END;
CREATE TRIGGER retain_capital BEFORE DELETE ON capital_contributions
BEGIN SELECT RAISE(ABORT,'Posted contributions cannot be removed'); END;
CREATE VIEW capital_register AS
SELECT c.id,c.business_id,c.owner_id,o.name AS owner,j.posted_on AS contribution_date,
       sum(p.movement) AS amount_paisa,group_concat(a.name,', ') AS method,
       c.journal_entry_id,j.voucher
FROM capital_contributions c JOIN owners o ON o.id=c.owner_id
JOIN journal_headers j ON j.id=c.journal_entry_id
JOIN journal_postings p ON p.entry_id=j.id AND p.movement>0
JOIN accounts a ON a.id=p.account_id GROUP BY c.id;

PRAGMA user_version = 14;
