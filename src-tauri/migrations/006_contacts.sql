-- A trading partner can buy from us and supply us under one identity.
CREATE TABLE contacts (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    tax_number TEXT COLLATE NOCASE,
    customer INTEGER NOT NULL CHECK(customer IN (0,1)),
    supplier INTEGER NOT NULL CHECK(supplier IN (0,1)),
    credit_paisa INTEGER CHECK(credit_paisa BETWEEN 0 AND 99999999999999),
    terms TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK(customer OR supplier),
    CHECK(customer OR credit_paisa IS NULL),
    CHECK(supplier OR terms=''),
    -- Unknown tax numbers are NULL so unrelated contacts can both omit them.
    UNIQUE(business_id,tax_number),
    UNIQUE(business_id,id)
) STRICT;
CREATE INDEX contacts_by_name ON contacts(business_id,name COLLATE NOCASE);
PRAGMA user_version = 6;
