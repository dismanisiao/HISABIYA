-- Each payment has one balanced journal. Direction keeps customer collections
-- distinct from supplier payments even when the contact fills both roles.
CREATE TABLE payments (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    contact_id INTEGER NOT NULL,
    direction TEXT NOT NULL CHECK(direction IN ('receipt','payment')),
    method TEXT NOT NULL CHECK(method IN ('Cash','Bank')),
    reference TEXT NOT NULL,
    request_id TEXT NOT NULL,
    entry_id INTEGER NOT NULL UNIQUE,
    UNIQUE(business_id,id),
    UNIQUE(business_id,request_id),
    FOREIGN KEY(business_id,contact_id) REFERENCES contacts(business_id,id),
    FOREIGN KEY(business_id,entry_id) REFERENCES journal_entries(business_id,id)
) STRICT;

-- A line settles one invoice or bill. Separate keys prevent ID collisions.
CREATE TABLE payment_allocations (
    business_id INTEGER NOT NULL,
    payment_id INTEGER NOT NULL,
    sale_id INTEGER,
    purchase_id INTEGER,
    paisa INTEGER NOT NULL CHECK(paisa>0),
    CHECK((sale_id IS NULL) <> (purchase_id IS NULL)),
    FOREIGN KEY(business_id,payment_id) REFERENCES payments(business_id,id),
    FOREIGN KEY(business_id,sale_id) REFERENCES sales(business_id,id),
    FOREIGN KEY(business_id,purchase_id) REFERENCES purchases(business_id,id),
    UNIQUE(sale_id,payment_id),
    UNIQUE(purchase_id,payment_id)
) STRICT;
CREATE INDEX allocations_by_payment ON payment_allocations(payment_id);

-- Derive balances from allocations. Preserve the original invoice totals,
-- payment terms and journal entries for reporting.
CREATE VIEW sale_balances AS
SELECT s.*, CASE WHEN s.payment='Credit' THEN s.total-coalesce(
    (SELECT sum(a.paisa) FROM payment_allocations a WHERE a.sale_id=s.id),0)
    ELSE 0 END AS due FROM sale_register s;
CREATE VIEW purchase_balances AS
SELECT p.*, CASE WHEN p.payment='Credit' THEN p.total-coalesce(
    (SELECT sum(a.paisa) FROM payment_allocations a WHERE a.purchase_id=p.id),0)
    ELSE 0 END AS due FROM purchase_register p;

CREATE VIEW payment_documents AS
SELECT business_id,customer_id AS contact_id,'receipt' AS direction,id AS document_id,
       printf('INV-%06d',id) AS reference,posted_on,total,due FROM sale_balances WHERE payment='Credit'
UNION ALL
SELECT business_id,supplier_id,'payment',id,reference,posted_on,total,due
FROM purchase_balances WHERE payment='Credit';

-- Guard the link even if another service writes an allocation later.
CREATE TRIGGER validate_allocation BEFORE INSERT ON payment_allocations
WHEN NOT EXISTS (
    SELECT 1 FROM payments p JOIN journal_entries j ON j.id=p.entry_id
    JOIN payment_documents d ON d.business_id=p.business_id AND d.contact_id=p.contact_id
         AND d.direction=p.direction
         AND d.document_id=CASE p.direction WHEN 'receipt' THEN NEW.sale_id ELSE NEW.purchase_id END
    WHERE p.id=NEW.payment_id AND d.posted_on<=j.posted_on AND d.due>=NEW.paisa
      AND NEW.paisa<=j.paisa-coalesce((SELECT sum(paisa) FROM payment_allocations WHERE payment_id=p.id),0)
)
BEGIN SELECT RAISE(ABORT,'Invalid payment allocation'); END;
PRAGMA user_version = 9;
