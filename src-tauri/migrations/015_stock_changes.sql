-- Ratios use exact integers. Products retain their original base unit.
CREATE TABLE units (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 24)
) STRICT;
CREATE TABLE product_units (
    product_id INTEGER NOT NULL REFERENCES products(id),
    unit_id INTEGER NOT NULL REFERENCES units(id),
    numerator INTEGER NOT NULL CHECK(numerator BETWEEN 1 AND 999999999),
    denominator INTEGER NOT NULL CHECK(denominator BETWEEN 1 AND 999999999),
    PRIMARY KEY(product_id,unit_id)
) STRICT;
INSERT INTO units(name) SELECT DISTINCT unit FROM products;
INSERT INTO product_units SELECT p.id,u.id,1,1 FROM products p JOIN units u ON u.name=p.unit;
CREATE TRIGGER product_base_unit AFTER INSERT ON products BEGIN
    INSERT INTO units(name) VALUES(NEW.unit) ON CONFLICT(name) DO NOTHING;
    INSERT INTO product_units SELECT NEW.id,id,1,1 FROM units WHERE name=NEW.unit;
END;
CREATE TRIGGER fixed_product_unit BEFORE UPDATE OF unit ON products WHEN NEW.unit<>OLD.unit
BEGIN SELECT RAISE(ABORT,'Base unit cannot change'); END;
CREATE TRIGGER fixed_unit_name BEFORE UPDATE ON units
BEGIN SELECT RAISE(ABORT,'Unit names cannot change'); END;
CREATE TRIGGER fixed_ratio BEFORE UPDATE ON product_units
BEGIN SELECT RAISE(ABORT,'Unit ratios cannot change'); END;
CREATE TRIGGER keep_base_unit BEFORE DELETE ON product_units
WHEN EXISTS(SELECT 1 FROM products p JOIN units u ON p.unit=u.name WHERE p.id=OLD.product_id AND u.id=OLD.unit_id)
BEGIN SELECT RAISE(ABORT,'Base unit is required'); END;

-- A sealed stock change uses the same id as its journal header. No original
-- document means a physical adjustment. A return has exactly one source.
CREATE TABLE stock_changes (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL,
    warehouse_id INTEGER NOT NULL,
    sale_id INTEGER,
    purchase_id INTEGER,
    reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 150),
    request_id TEXT NOT NULL CHECK(length(request_id)=36),
    goods INTEGER NOT NULL CHECK(goods BETWEEN 0 AND 99999999999999),
    vat INTEGER NOT NULL CHECK(vat BETWEEN 0 AND 99999999999999),
    CHECK(sale_id IS NULL OR purchase_id IS NULL),
    CHECK((sale_id IS NULL AND purchase_id IS NULL AND goods=0 AND vat=0)
          OR ((sale_id IS NOT NULL OR purchase_id IS NOT NULL) AND goods+vat>0)),
    UNIQUE(business_id,request_id),
    UNIQUE(business_id,id),
    FOREIGN KEY(business_id,id) REFERENCES journal_headers(business_id,id),
    FOREIGN KEY(business_id,warehouse_id) REFERENCES warehouses(business_id,id),
    FOREIGN KEY(business_id,sale_id) REFERENCES sales(business_id,id),
    FOREIGN KEY(business_id,purchase_id) REFERENCES purchases(business_id,id)
) STRICT;
CREATE INDEX returns_by_sale ON stock_changes(sale_id);
CREATE INDEX returns_by_purchase ON stock_changes(purchase_id);
CREATE TABLE stock_change_items (
    business_id INTEGER NOT NULL,
    change_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    unit_id INTEGER NOT NULL,
    entered_quantity INTEGER NOT NULL CHECK(entered_quantity BETWEEN -999999999 AND 999999999 AND entered_quantity<>0),
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN -999999999 AND 999999999 AND quantity<>0),
    value_paisa INTEGER NOT NULL CHECK(value_paisa BETWEEN -99999999999999 AND 99999999999999),
    CHECK((quantity>0 AND value_paisa>=0) OR (quantity<0 AND value_paisa<=0)),
    PRIMARY KEY(change_id,product_id),
    FOREIGN KEY(product_id,unit_id) REFERENCES product_units(product_id,unit_id),
    FOREIGN KEY(business_id,product_id) REFERENCES products(business_id,id),
    FOREIGN KEY(business_id,change_id) REFERENCES stock_changes(business_id,id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE INDEX changes_by_product ON stock_change_items(product_id);
CREATE TRIGGER validate_change_item BEFORE INSERT ON stock_change_items BEGIN
    SELECT RAISE(ABORT,'Posted change is sealed') WHERE EXISTS(SELECT 1 FROM stock_changes WHERE id=NEW.change_id);
    SELECT RAISE(ABORT,'Invalid unit conversion') WHERE NOT EXISTS(
        SELECT 1 FROM product_units WHERE product_id=NEW.product_id AND unit_id=NEW.unit_id
        AND NEW.entered_quantity*numerator=NEW.quantity*denominator);
END;
CREATE TRIGGER immutable_change BEFORE UPDATE ON stock_changes BEGIN SELECT RAISE(ABORT,'Posted change'); END;
CREATE TRIGGER retain_change BEFORE DELETE ON stock_changes BEGIN SELECT RAISE(ABORT,'Posted change'); END;
CREATE TRIGGER immutable_change_item BEFORE UPDATE ON stock_change_items BEGIN SELECT RAISE(ABORT,'Posted line'); END;
CREATE TRIGGER retain_change_item BEFORE DELETE ON stock_change_items BEGIN SELECT RAISE(ABORT,'Posted line'); END;

-- Stock history now consistently uses journal header ids, including after a
-- manual posting causes legacy source ids and header ids to diverge.
DROP VIEW stock_movements;
CREATE VIEW stock_movements AS
SELECT m.business_id,m.product_id,m.warehouse_id,h.id AS entry_id,m.quantity,
       j.paisa AS value_paisa,'Opening' AS source
FROM inventory_movements m JOIN journal_entries j ON j.id=m.entry_id JOIN journal_headers h ON h.source_id=j.id
UNION ALL
SELECT i.business_id,i.product_id,p.warehouse_id,h.id,i.quantity,i.quantity*i.unit_paisa,'Purchase · '||p.reference
FROM purchase_items i JOIN purchases p ON p.id=i.purchase_id JOIN journal_headers h ON h.source_id=p.entry_id
UNION ALL
SELECT i.business_id,i.product_id,s.warehouse_id,h.id,-i.quantity,-i.cost,printf('Sale · INV-%06d',s.id)
FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN journal_headers h ON h.source_id=s.cost_entry
UNION ALL
SELECT i.business_id,i.product_id,c.warehouse_id,c.id,i.quantity,i.value_paisa,
    CASE WHEN c.sale_id IS NOT NULL THEN printf('Sales return · INV-%06d',c.sale_id)
         WHEN c.purchase_id IS NOT NULL THEN 'Purchase return · '||p.reference
         ELSE 'Adjustment · '||c.reason END
FROM stock_change_items i JOIN stock_changes c ON c.id=i.change_id LEFT JOIN purchases p ON p.id=c.purchase_id;

DROP VIEW sale_balances;
DROP VIEW purchase_balances;
CREATE VIEW sale_balances AS
SELECT s.*, CASE WHEN s.payment='Credit' THEN s.total
    -coalesce((SELECT sum(a.paisa) FROM payment_allocations a WHERE a.sale_id=s.id),0)
    -coalesce((SELECT sum(goods+vat) FROM stock_changes WHERE sale_id=s.id),0)
    ELSE 0 END AS due FROM sale_register s;
CREATE VIEW purchase_balances AS
SELECT p.*, CASE WHEN p.payment='Credit' THEN p.total
    -coalesce((SELECT sum(a.paisa) FROM payment_allocations a WHERE a.purchase_id=p.id),0)
    -coalesce((SELECT sum(goods+vat) FROM stock_changes WHERE purchase_id=p.id),0)
    ELSE 0 END AS due FROM purchase_register p;

CREATE TRIGGER validate_stock_change BEFORE INSERT ON stock_changes BEGIN
    SELECT RAISE(ABORT,'Missing stock lines') WHERE NOT EXISTS(
        SELECT 1 FROM stock_change_items WHERE change_id=NEW.id);
    SELECT RAISE(ABORT,'Stock and ledger differ') WHERE NOT EXISTS(
        SELECT 1 FROM journal_headers h
        WHERE h.id=NEW.id AND h.source_id IS NULL AND
        coalesce((SELECT sum(p.movement) FROM journal_postings p JOIN accounts a ON a.id=p.account_id
                  WHERE p.entry_id=h.id AND a.code='1200'),0)
        =(SELECT sum(value_paisa) FROM stock_change_items WHERE change_id=NEW.id));
    SELECT RAISE(ABORT,'Invalid return document or credit balance') WHERE
        (NEW.sale_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sale_balances s JOIN journal_headers h ON h.id=NEW.id
         WHERE s.id=NEW.sale_id AND s.warehouse_id=NEW.warehouse_id AND s.posted_on<=h.posted_on
         AND (s.payment<>'Credit' OR s.due>=NEW.goods+NEW.vat)))
        OR (NEW.purchase_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM purchase_balances p JOIN journal_headers h ON h.id=NEW.id
         WHERE p.id=NEW.purchase_id AND p.warehouse_id=NEW.warehouse_id AND p.posted_on<=h.posted_on
         AND (p.payment<>'Credit' OR p.due>=NEW.goods+NEW.vat)));
    SELECT RAISE(ABORT,'Invalid return quantity') WHERE EXISTS(
        SELECT 1 FROM stock_change_items i WHERE i.change_id=NEW.id AND (
        (NEW.sale_id IS NOT NULL AND (i.quantity<=0 OR i.quantity+coalesce((
            SELECT sum(x.quantity) FROM stock_change_items x JOIN stock_changes c ON c.id=x.change_id
            WHERE c.sale_id=NEW.sale_id AND x.product_id=i.product_id),0)>
            coalesce((SELECT quantity FROM sale_items WHERE sale_id=NEW.sale_id AND product_id=i.product_id),0)))
        OR (NEW.purchase_id IS NOT NULL AND (i.quantity>=0 OR -i.quantity+coalesce((
            SELECT sum(-x.quantity) FROM stock_change_items x JOIN stock_changes c ON c.id=x.change_id
            WHERE c.purchase_id=NEW.purchase_id AND x.product_id=i.product_id),0)>
            coalesce((SELECT quantity FROM purchase_items WHERE purchase_id=NEW.purchase_id AND product_id=i.product_id),0)))));
    SELECT RAISE(ABORT,'Insufficient stock or later stock movement') WHERE EXISTS(
        SELECT 1 FROM stock_change_items i JOIN journal_headers h ON h.id=i.change_id
        WHERE i.change_id=NEW.id AND (i.quantity+coalesce((SELECT sum(quantity) FROM stock_movements
            WHERE product_id=i.product_id AND warehouse_id=NEW.warehouse_id),0)<0 OR EXISTS(
            SELECT 1 FROM stock_movements m JOIN journal_headers j ON j.id=m.entry_id
            WHERE m.product_id=i.product_id AND m.warehouse_id=NEW.warehouse_id AND j.posted_on>h.posted_on)));
END;

-- One row per product. Values are signed changes in carrying value.
CREATE VIEW stock_change_register AS
SELECT h.posted_on AS date,h.voucher,
       CASE WHEN c.sale_id IS NOT NULL THEN 'Sales return'
            WHEN c.purchase_id IS NOT NULL THEN 'Purchase return'
            ELSE 'Adjustment' END AS kind,
       CASE WHEN s.id IS NOT NULL THEN printf('INV-%06d',s.id) ELSE p.reference END AS document,
       w.name AS warehouse,pr.sku,pr.name AS product,i.entered_quantity,u.name AS unit,
       i.quantity AS base_quantity,pr.unit AS base_unit,i.value_paisa,c.reason,c.business_id
FROM stock_changes c JOIN journal_headers h ON h.id=c.id
JOIN warehouses w ON w.id=c.warehouse_id
JOIN stock_change_items i ON i.change_id=c.id
JOIN products pr ON pr.id=i.product_id JOIN units u ON u.id=i.unit_id
LEFT JOIN sales s ON s.id=c.sale_id LEFT JOIN purchases p ON p.id=c.purchase_id
ORDER BY h.posted_on DESC,h.id DESC,pr.sku;
PRAGMA user_version = 15;
