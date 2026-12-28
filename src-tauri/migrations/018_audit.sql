-- Use the original inclusive period guard for every document type.
DROP TRIGGER close_finished_year;
DROP TRIGGER freeze_postings;
DROP TRIGGER lock_year;
DROP TRIGGER preserve_close;
DROP TRIGGER retain_close;
UPDATE fiscal_years SET status='closed' WHERE id IN (SELECT year_id FROM fiscal_closures);

CREATE TABLE book_events (
    id INTEGER PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    event TEXT NOT NULL,
    record_id INTEGER NOT NULL,
    detail TEXT NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
INSERT INTO book_events(business_id,event,record_id,detail,recorded_at)
SELECT f.business_id,'year.closed',f.id,f.start_date||' to '||f.end_date,c.closed_at
FROM fiscal_closures c JOIN fiscal_years f ON f.id=c.year_id;
DROP TABLE fiscal_closures;
CREATE INDEX events_by_business ON book_events(business_id,id);
CREATE TRIGGER audit_year AFTER UPDATE OF status ON fiscal_years WHEN NEW.status<>OLD.status
BEGIN
 INSERT INTO book_events(business_id,event,record_id,detail)
 VALUES(NEW.business_id,'year.'||NEW.status,NEW.id,NEW.start_date||' to '||NEW.end_date);
END;
CREATE TRIGGER audit_header AFTER INSERT ON journal_headers
BEGIN
 INSERT INTO book_events(business_id,event,record_id,detail)
 VALUES(NEW.business_id,'journal.posted',NEW.id,NEW.voucher||' · '||NEW.posted_on);
END;
CREATE TRIGGER audit_account AFTER INSERT ON accounts
BEGIN
 INSERT INTO book_events(business_id,event,record_id,detail)
 VALUES(NEW.business_id,'account.created',NEW.id,NEW.code);
END;
CREATE TRIGGER retain_book_event BEFORE DELETE ON book_events
BEGIN SELECT RAISE(ABORT,'Keep audit history'); END;
CREATE TRIGGER freeze_book_event BEFORE UPDATE ON book_events
BEGIN SELECT RAISE(ABORT,'Keep audit history'); END;
PRAGMA user_version=18;
