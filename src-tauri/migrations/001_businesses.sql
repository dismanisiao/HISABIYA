-- The Rust migration runner owns the transaction and enables foreign keys.
PRAGMA foreign_keys = ON;

-- Keep each business independent, with NPR as the default reporting currency.
CREATE TABLE businesses (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name, char(9, 10, 13, 32))) > 0),
    currency TEXT NOT NULL DEFAULT 'NPR' CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- Store inclusive Gregorian dates for comparison. The display label can use
-- the Nepali fiscal year, with boundaries supplied during business setup.
CREATE TABLE fiscal_years (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
    label TEXT NOT NULL CHECK (length(trim(label, char(9, 10, 13, 32))) > 0),
    start_date TEXT NOT NULL CHECK (length(start_date) = 10 AND date(start_date, '+0 days') IS start_date),
    end_date TEXT NOT NULL CHECK (length(end_date) = 10 AND date(end_date, '+0 days') IS end_date),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (start_date < end_date),
    UNIQUE (business_id, label)
) STRICT;

-- A posting date must belong to at most one fiscal year per business.
CREATE TRIGGER fiscal_years_check_insert
BEFORE INSERT ON fiscal_years
WHEN EXISTS (
    SELECT 1 FROM fiscal_years
    WHERE business_id = NEW.business_id
      AND start_date <= NEW.end_date AND end_date >= NEW.start_date
)
BEGIN
    SELECT RAISE(ABORT, 'Fiscal years overlap for this business');
END;

-- Recheck edits and transfers between businesses, excluding the row being edited.
CREATE TRIGGER fiscal_years_check_update
BEFORE UPDATE OF business_id, start_date, end_date ON fiscal_years
WHEN EXISTS (
    SELECT 1 FROM fiscal_years
    WHERE business_id = NEW.business_id AND id <> OLD.id
      AND start_date <= NEW.end_date AND end_date >= NEW.start_date
)
BEGIN
    SELECT RAISE(ABORT, 'Fiscal years overlap for this business');
END;

PRAGMA user_version = 1;
