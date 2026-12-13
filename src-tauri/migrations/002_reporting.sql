-- Ledger accounts belong to one business. Keep presentation choices out of the ledger.
CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    code TEXT NOT NULL CHECK (length(trim(code)) > 0),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    kind TEXT NOT NULL CHECK (kind IN ('asset','liability','equity','income','expense')),
    UNIQUE (business_id, code)
) STRICT;

-- Framework identifiers can include an edition. Each account has one primary
-- presentation line per framework. Cash flows need transaction-level rules later.
CREATE TABLE reporting_mappings (
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    framework TEXT NOT NULL CHECK (length(trim(framework)) > 0),
    statement TEXT NOT NULL CHECK (statement IN ('financial_position','profit_or_loss')),
    line_code TEXT NOT NULL CHECK (length(trim(line_code)) > 0),
    PRIMARY KEY (account_id, framework)
) STRICT;

PRAGMA user_version = 2;
