-- The inventory journal stores the goods subtotal and date. Optional recoverable
-- VAT has its own entry so it never inflates the stock valuation.
CREATE TABLE purchases (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    supplier_id INTEGER NOT NULL,
    reference TEXT NOT NULL COLLATE NOCASE CHECK(length(trim(reference)) BETWEEN 1 AND 60),
    payment TEXT NOT NULL CHECK(payment IN ('Cash','Bank','Credit')),
    notes TEXT NOT NULL,
    entry_id INTEGER NOT NULL UNIQUE,
    vat_entry INTEGER UNIQUE,
    warehouse_id INTEGER NOT NULL,
    FOREIGN KEY(business_id,warehouse_id) REFERENCES warehouses(business_id,id),
    FOREIGN KEY(business_id,supplier_id) REFERENCES contacts(business_id,id),
    FOREIGN KEY(business_id,entry_id) REFERENCES journal_entries(business_id,id),
    FOREIGN KEY(business_id,vat_entry) REFERENCES journal_entries(business_id,id),
    UNIQUE(business_id,supplier_id,reference),
    UNIQUE(business_id,id)
) STRICT;

-- Each line is also the receipt movement, so quantities have one source of truth.
CREATE TABLE purchase_items (
    business_id INTEGER NOT NULL,
    purchase_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999999999),
    unit_paisa INTEGER NOT NULL CHECK(unit_paisa>0),
    FOREIGN KEY(business_id,purchase_id) REFERENCES purchases(business_id,id),
    FOREIGN KEY(business_id,product_id) REFERENCES products(business_id,id),
    PRIMARY KEY(purchase_id,product_id)
) STRICT;

CREATE VIEW stock_movements AS
SELECT m.business_id,m.product_id,m.warehouse_id,m.entry_id,m.quantity,
       j.paisa AS value_paisa,'Opening' AS source
FROM inventory_movements m JOIN journal_entries j ON j.id=m.entry_id
UNION ALL
SELECT i.business_id,i.product_id,p.warehouse_id,p.entry_id,i.quantity,
       i.quantity*i.unit_paisa,'Purchase · '||p.reference
FROM purchase_items i JOIN purchases p ON p.id=i.purchase_id;

CREATE VIEW purchase_register AS
SELECT p.*,j.posted_on,j.paisa AS goods,coalesce(v.paisa,0) AS vat,
       j.paisa+coalesce(v.paisa,0) AS total
FROM purchases p JOIN journal_entries j ON j.id=p.entry_id
LEFT JOIN journal_entries v ON v.id=p.vat_entry;

-- A linked supplier must retain its role for future settlement.
CREATE TRIGGER keep_purchase_supplier BEFORE UPDATE OF supplier ON contacts
WHEN NEW.supplier=0 AND EXISTS(SELECT 1 FROM purchases WHERE supplier_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Supplier has purchases'); END;
PRAGMA user_version = 7;
