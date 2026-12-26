#!/usr/bin/env bash
set -eu
db=${1:-"$HOME/.local/share/com.tauri.dev/hisabiya.sqlite3"}
version=$(sqlite3 -readonly "$db" 'PRAGMA user_version;')
case "$version" in
  3|4|5|6|7|8|9|10|11) headers=journal_entries ;;
  12) headers=journal_headers ;;
  13|14|15) exec sqlite3 -readonly -header -box "$db" "SELECT date,voucher,reference,description,code,account,debit_npr,credit_npr FROM journal_register WHERE business_id=(SELECT id FROM current_business)" ;;
  *) echo "Unsupported schema $version" >&2; exit 1 ;;
esac
sqlite3 -readonly -header -box "$db" "
SELECT j.posted_on AS Date, j.id AS Entry, j.memo AS Description,
       a.code || ' ' || a.name AS Account,
       CASE WHEN l.movement>0 THEN printf('%d.%02d',l.movement/100,l.movement%100) ELSE '' END AS 'Debit NPR',
       CASE WHEN l.movement<0 THEN printf('%d.%02d',-l.movement/100,-l.movement%100) ELSE '' END AS 'Credit NPR'
FROM $headers j JOIN journal_lines l ON l.entry_id=j.id
JOIN accounts a ON a.id=l.account_id
WHERE j.business_id=(SELECT id FROM current_business)
ORDER BY j.posted_on DESC,j.id DESC,l.movement<0,a.code;"
