-- A permanent database-wide journal number, independent of invoice numbers.
ALTER TABLE journal_headers ADD COLUMN voucher TEXT
    GENERATED ALWAYS AS (printf('JV-%06d', id)) VIRTUAL;
ALTER TABLE journal_headers ADD COLUMN reference TEXT
    CHECK(reference IS NULL OR length(trim(reference)) BETWEEN 1 AND 60);

-- These views are for people browsing SQLite. Keep integer amounts available
-- alongside display strings so callers never need to sum formatted money.
CREATE VIEW journal_register AS
SELECT b.name AS business, j.posted_on AS date, j.voucher, j.reference,
       j.memo AS description, a.code, a.name AS account,
       CASE WHEN p.movement>0 THEN printf('%d.%02d',p.movement/100,p.movement%100) END AS debit_npr,
       CASE WHEN p.movement<0 THEN printf('%d.%02d',-p.movement/100,-p.movement%100) END AS credit_npr,
       p.movement AS signed_paisa, j.id AS entry_id, j.business_id
FROM journal_headers j
JOIN journal_postings p ON p.entry_id=j.id
JOIN accounts a ON a.id=p.account_id
JOIN businesses b ON b.id=j.business_id
ORDER BY j.posted_on DESC,j.id DESC,p.movement<0,a.code;

CREATE VIEW trial_balance AS
WITH balances AS (
    SELECT a.business_id, a.code, a.name, a.kind, coalesce(sum(p.movement),0) AS net
    FROM accounts a LEFT JOIN journal_postings p ON p.account_id=a.id
    GROUP BY a.id
)
SELECT b.name AS business, a.code, a.name AS account, a.kind,
       CASE WHEN net>0 THEN printf('%d.%02d',net/100,net%100) END AS debit_npr,
       CASE WHEN net<0 THEN printf('%d.%02d',-net/100,-net%100) END AS credit_npr,
       net AS signed_paisa, a.business_id
FROM balances a JOIN businesses b ON b.id=a.business_id
ORDER BY a.business_id,a.code;

PRAGMA user_version = 13;
