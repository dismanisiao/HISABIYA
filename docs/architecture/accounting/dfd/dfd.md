# Hisabiya data flow diagrams

[Print all three figures (PDF)](Hisabiya-DFD.pdf)

## DFD 0 — System context

The business user supplies business records, transactions and report requests. Hisabiya returns vouchers, validation errors and financial reports.

![DFD 0 showing the business user and Hisabiya](figures/dfd-01.svg)

## DFD 1 — Business processes

The system maintains records, records trade documents, applies payments, posts journal entries and prepares reports. D2 appears twice so the payment process can read credit documents without a long crossing arrow. Both symbols refer to the same trade and stock records.

![DFD 1 showing five processes and four data stores](figures/dfd-02.svg)

## DFD 2 — Posting journal entries

Process 4.0 expands into three steps. It validates entries, balances debits and credits, then records the voucher. Trade documents and payments supply entries alongside journals and expenses entered by the user.

![DFD 2 showing the detail of process 4.0](figures/dfd-03.svg)
