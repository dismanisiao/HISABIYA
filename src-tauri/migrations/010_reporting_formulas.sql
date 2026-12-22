-- Descriptive reference only. Never evaluate formula text as SQL.
CREATE TABLE reporting_formulas (
    code TEXT PRIMARY KEY,
    reference TEXT NOT NULL,
    formula TEXT NOT NULL,
    implementation TEXT NOT NULL CHECK (implementation IN ('ledger','sales','reference'))
) STRICT;

INSERT INTO reporting_formulas VALUES
 ('net_assets','Accounting identity','Assets - liabilities','ledger'),
 ('profit_loss','Ledger subtotal','Income - expenses','ledger'),
 ('gross_profit','Retail subtotal','Net sales - cost of goods sold','reference'),
 ('issue_cost','NAS 2 | moving weighted average','Stock cost before issue × units issued / available units','sales'),
 ('nrv','NAS 2','Estimated ordinary selling price - completion costs - costs necessary to sell','reference'),
 ('inventory_measurement','NAS 2','Lower of cost and net realisable value','reference'),
 ('write_down','NAS 2','Maximum of zero and (current carrying amount - NRV)','reference'),
 ('depreciable_amount','NAS 16','Cost or substituted amount - residual value','reference'),
 ('straight_line','NAS 16 | constant estimates','Depreciable amount / useful life in periods','reference'),
 ('cash_reconciliation','NAS 7','Opening cash and equivalents + net operating + net investing + net financing flows + exchange rate effect','reference');

-- One row per active day and business. Sum from inception for position,
-- or over the requested period for performance. All amounts in paisa.
CREATE VIEW reporting_daily AS
WITH movements AS (
    SELECT j.business_id, j.posted_on,
           SUM(CASE WHEN a.kind='asset' THEN l.movement ELSE 0 END) AS assets,
           SUM(CASE WHEN a.kind='liability' THEN -l.movement ELSE 0 END) AS liabilities,
           SUM(CASE WHEN a.kind='equity' THEN -l.movement ELSE 0 END) AS equity,
           SUM(CASE WHEN a.kind='income' THEN -l.movement ELSE 0 END) AS income,
           SUM(CASE WHEN a.kind='expense' THEN l.movement ELSE 0 END) AS expenses
    FROM journal_entries j
    JOIN journal_lines l ON l.entry_id=j.id
    JOIN accounts a ON a.id=l.account_id AND a.business_id=j.business_id
    GROUP BY j.business_id, j.posted_on
)
SELECT *, assets - liabilities AS net_assets, income - expenses AS profit_loss
FROM movements;

PRAGMA user_version = 10;
