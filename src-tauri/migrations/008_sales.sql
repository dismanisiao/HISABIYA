-- Keep the customer name and address as invoiced even if the contact changes.
CREATE TABLE sales (
    id INTEGER PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    customer_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    address TEXT NOT NULL,
    tax_number TEXT NOT NULL,
    warehouse_id INTEGER NOT NULL,
    payment TEXT NOT NULL CHECK(payment IN ('Cash','Bank','Credit')),
    notes TEXT NOT NULL,
    discount INTEGER NOT NULL CHECK(discount>=0),
    revenue_entry INTEGER NOT NULL UNIQUE,
    vat_entry INTEGER UNIQUE,
    cost_entry INTEGER NOT NULL UNIQUE,
    FOREIGN KEY(business_id,customer_id) REFERENCES contacts(business_id,id),
    FOREIGN KEY(business_id,warehouse_id) REFERENCES warehouses(business_id,id),
    FOREIGN KEY(business_id,revenue_entry) REFERENCES journal_entries(business_id,id),
    FOREIGN KEY(business_id,vat_entry) REFERENCES journal_entries(business_id,id),
    FOREIGN KEY(business_id,cost_entry) REFERENCES journal_entries(business_id,id),
    UNIQUE(business_id,id)
) STRICT;
CREATE INDEX sales_by_customer ON sales(customer_id,payment);

-- Preserve the actual cost relieved at posting, independent of future prices.
CREATE TABLE sale_items (
    business_id INTEGER NOT NULL,
    sale_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999999999),
    price INTEGER NOT NULL CHECK(price>0),
    cost INTEGER NOT NULL CHECK(cost>=0),
    FOREIGN KEY(business_id,sale_id) REFERENCES sales(business_id,id),
    FOREIGN KEY(business_id,product_id) REFERENCES products(business_id,id),
    PRIMARY KEY(sale_id,product_id)
) STRICT;
CREATE INDEX sales_by_product ON sale_items(product_id);

CREATE VIEW sale_register AS
SELECT s.*,j.posted_on,j.paisa AS revenue,coalesce(v.paisa,0) AS vat,
       j.paisa+coalesce(v.paisa,0) AS total,c.paisa AS cost,j.paisa-c.paisa AS profit
FROM sales s JOIN journal_entries j ON j.id=s.revenue_entry
JOIN journal_entries c ON c.id=s.cost_entry
LEFT JOIN journal_entries v ON v.id=s.vat_entry;

-- Each sale line reduces both stock and carrying value in the existing register.
DROP VIEW stock_movements;
CREATE VIEW stock_movements AS
SELECT m.business_id,m.product_id,m.warehouse_id,m.entry_id,m.quantity,
       j.paisa AS value_paisa,'Opening' AS source
FROM inventory_movements m JOIN journal_entries j ON j.id=m.entry_id
UNION ALL
SELECT i.business_id,i.product_id,p.warehouse_id,p.entry_id,i.quantity,
       i.quantity*i.unit_paisa,'Purchase · '||p.reference
FROM purchase_items i JOIN purchases p ON p.id=i.purchase_id
UNION ALL
SELECT i.business_id,i.product_id,s.warehouse_id,s.cost_entry,-i.quantity,
       -i.cost,printf('Sale · INV-%06d',s.id)
FROM sale_items i JOIN sales s ON s.id=i.sale_id;

CREATE TRIGGER keep_sale_customer BEFORE UPDATE OF customer ON contacts
WHEN NEW.customer=0 AND EXISTS(SELECT 1 FROM sales WHERE customer_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Customer has sales'); END;
PRAGMA user_version = 8;
