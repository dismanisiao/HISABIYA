-- Product identity is separate from stock. SKU uniqueness is local to a business.
CREATE TABLE products (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    sku TEXT NOT NULL COLLATE NOCASE CHECK(length(trim(sku)) BETWEEN 1 AND 40),
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
    category TEXT NOT NULL,
    unit TEXT NOT NULL CHECK(length(trim(unit)) BETWEEN 1 AND 24),
    reorder_level INTEGER NOT NULL CHECK(reorder_level >= 0),
    UNIQUE(business_id,sku),
    UNIQUE(business_id,id)
) STRICT;

-- Start with a single store but keep the location on each movement.
CREATE TABLE warehouses (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    name TEXT NOT NULL,
    UNIQUE(business_id,name),
    UNIQUE(business_id,id)
) STRICT;
INSERT INTO warehouses(business_id,name) SELECT id,'Main Store' FROM current_business;

-- The journal holds the date and monetary value of each owner contribution.
CREATE UNIQUE INDEX journal_owner ON journal_entries(business_id,id);
CREATE TABLE inventory_movements (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    warehouse_id INTEGER NOT NULL,
    entry_id INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind='opening'),
    quantity INTEGER NOT NULL CHECK(quantity>0),
    FOREIGN KEY(business_id,product_id) REFERENCES products(business_id,id),
    FOREIGN KEY(business_id,warehouse_id) REFERENCES warehouses(business_id,id),
    FOREIGN KEY(business_id,entry_id) REFERENCES journal_entries(business_id,id),
    UNIQUE(entry_id)
) STRICT;
CREATE UNIQUE INDEX single_opening ON inventory_movements(product_id,warehouse_id) WHERE kind='opening';
CREATE TRIGGER audit_opening AFTER INSERT ON inventory_movements
BEGIN
    INSERT INTO audit_events(event,entry_id) VALUES ('inventory.opening',NEW.entry_id);
END;
PRAGMA user_version = 5;
