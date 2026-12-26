-- Some databases reached version 15 before starter mapping support was added.
-- Seed only known starter accounts. Preserve existing and custom assignments.
CREATE VIEW IF NOT EXISTS sme_starter_mappings AS
WITH defaults(code, name, kind, line_code) AS (VALUES
    ('1000','Cash','asset','P08'), ('1010','Bank','asset','P08'),
    ('1100','Accounts receivable','asset','P06'), ('1200','Inventory','asset','P05'),
    ('1300','Recoverable VAT','asset','P07'), ('2100','VAT payable','liability','P21'),
    ('2000','Accounts payable','liability','P18'), ('3000','Owner capital','equity','P11'),
    ('4000','Sales revenue','income','I01'), ('5000','Cost of goods sold','expense','I02'),
    ('5100','Rent','expense','I06'), ('5200','Utilities','expense','I06')
)
SELECT a.id AS account_id, l.framework, l.statement, l.line_code
FROM accounts a JOIN defaults d USING(code, name, kind)
JOIN report_lines l ON l.framework='NFRS_SME_2017' AND l.line_code=d.line_code;

INSERT INTO reporting_mappings(account_id, framework, statement, line_code)
SELECT account_id, framework, statement, line_code FROM sme_starter_mappings
WHERE true
ON CONFLICT(account_id, framework) DO NOTHING;

-- Sales and purchases provision VAT accounts on first use.
CREATE TRIGGER IF NOT EXISTS map_sme_starter_account AFTER INSERT ON accounts
BEGIN
    INSERT INTO reporting_mappings(account_id, framework, statement, line_code)
    SELECT account_id, framework, statement, line_code FROM sme_starter_mappings
    WHERE account_id = NEW.id
    ON CONFLICT(account_id, framework) DO NOTHING;
END;

PRAGMA user_version = 16;
