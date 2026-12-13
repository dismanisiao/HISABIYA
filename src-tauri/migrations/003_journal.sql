-- Use the existing workspace name on a fresh install. Never overwrite a business.
INSERT INTO businesses(name) SELECT 'Kathmandu Mini Mart' WHERE NOT EXISTS (SELECT 1 FROM businesses);
CREATE VIEW current_business AS SELECT id, name FROM businesses ORDER BY id LIMIT 1;

-- Install a starter chart only for an empty workspace.
WITH defaults(code,name,kind) AS (VALUES
 ('1000','Cash','asset'),('1010','Bank','asset'),('1100','Accounts receivable','asset'),
 ('1200','Inventory','asset'),('2000','Accounts payable','liability'),
 ('3000','Owner capital','equity'),('4000','Sales revenue','income'),
 ('5000','Cost of goods sold','expense'),('5100','Rent','expense'),('5200','Utilities','expense'))
INSERT INTO accounts(business_id,code,name,kind)
SELECT b.id,d.code,d.name,d.kind FROM current_business b CROSS JOIN defaults d
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE business_id=b.id);

-- Both sides must belong to the same business. A single amount makes each
-- manual entry balanced by construction and stores exact integer paisa.
CREATE UNIQUE INDEX account_owner ON accounts(business_id,id);
CREATE TABLE journal_entries (
 id INTEGER PRIMARY KEY,
 business_id INTEGER NOT NULL,
 posted_on TEXT NOT NULL CHECK(length(posted_on)=10 AND date(posted_on,'+0 days') IS posted_on),
 memo TEXT NOT NULL CHECK(length(trim(memo)) BETWEEN 1 AND 200),
 debit_id INTEGER NOT NULL,
 credit_id INTEGER NOT NULL CHECK(credit_id <> debit_id),
 paisa INTEGER NOT NULL CHECK(paisa BETWEEN 1 AND 99999999999999),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(business_id,debit_id) REFERENCES accounts(business_id,id),
 FOREIGN KEY(business_id,credit_id) REFERENCES accounts(business_id,id)
) STRICT;

-- Posted records are permanent. Corrections require a separate offsetting entry.
CREATE TRIGGER prevent_edit BEFORE UPDATE ON journal_entries
BEGIN SELECT RAISE(ABORT,'Posted entries cannot be edited'); END;
CREATE TRIGGER prevent_delete BEFORE DELETE ON journal_entries
BEGIN SELECT RAISE(ABORT,'Posted entries cannot be removed'); END;

-- Expose signed movements for balances without storing a second mutable total.
CREATE VIEW journal_lines AS
SELECT id AS entry_id, debit_id AS account_id, paisa AS movement FROM journal_entries
UNION ALL
SELECT id, credit_id, -paisa FROM journal_entries;
PRAGMA user_version = 3;
