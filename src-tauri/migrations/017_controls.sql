-- Closing freezes the ledger through the chosen inclusive year end.
CREATE TABLE fiscal_closures (
    year_id INTEGER PRIMARY KEY REFERENCES fiscal_years(id),
    closed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TRIGGER close_finished_year BEFORE INSERT ON fiscal_closures
WHEN NOT EXISTS (SELECT 1 FROM fiscal_years WHERE id=NEW.year_id AND end_date<date('now','localtime'))
BEGIN SELECT RAISE(ABORT,'Only completed years can close'); END;
CREATE TRIGGER freeze_postings BEFORE INSERT ON journal_headers
WHEN EXISTS (SELECT 1 FROM fiscal_years f JOIN fiscal_closures c ON c.year_id=f.id
             WHERE f.business_id=NEW.business_id AND NEW.posted_on<=f.end_date)
BEGIN SELECT RAISE(ABORT,'Fiscal period closed'); END;
CREATE TRIGGER lock_year BEFORE UPDATE ON fiscal_years
WHEN EXISTS(SELECT 1 FROM fiscal_closures WHERE year_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Fiscal period closed'); END;
CREATE TRIGGER preserve_close BEFORE UPDATE ON fiscal_closures
BEGIN SELECT RAISE(ABORT,'Closure is permanent'); END;
CREATE TRIGGER retain_close BEFORE DELETE ON fiscal_closures
BEGIN SELECT RAISE(ABORT,'Closure is permanent'); END;

-- Signed paisa. Carry cumulative profit once as a synthetic equity row.
CREATE VIEW opening_balances AS
SELECT f.business_id,f.id AS year_id,
       CASE WHEN a.kind NOT IN ('income','expense') THEN a.id END AS account_id,
       coalesce(sum(p.movement),0) AS signed_paisa
FROM fiscal_years f JOIN accounts a ON a.business_id=f.business_id
LEFT JOIN journal_postings p ON p.account_id=a.id AND p.entry_id IN
 (SELECT id FROM journal_headers WHERE business_id=f.business_id AND posted_on<f.start_date)
GROUP BY f.id,CASE WHEN a.kind NOT IN ('income','expense') THEN a.id END;

CREATE VIEW vat_activity AS
SELECT h.business_id,h.posted_on,h.voucher,h.memo,
       CASE WHEN a.code='1300' THEN p.movement ELSE 0 END AS input_paisa,
       CASE WHEN a.code='2100' THEN -p.movement ELSE 0 END AS output_paisa
FROM journal_headers h JOIN journal_postings p ON p.entry_id=h.id
JOIN accounts a ON a.id=p.account_id WHERE a.code IN ('1300','2100');

CREATE VIEW posting_history AS
SELECT j.*,h.created_at AS recorded_at FROM journal_register j
JOIN journal_headers h ON h.id=j.entry_id;
CREATE INDEX purchases_by_product ON purchase_items(product_id,purchase_id);
CREATE INDEX postings_by_business_entry ON journal_postings(business_id,entry_id);
PRAGMA user_version=17;
