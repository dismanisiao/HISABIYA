# HISABIYA
Local-First AI-Assisted Accounting/Inventory Management with NFRS Reports.

## Project Overview

This project is a **cross-platform desktop accounting and inventory
management application for small and medium-sized businesses**, with an
initial focus on supermarkets, retail stores, wholesalers, and similar
businesses in Nepal.

The application combines:

-   Double-entry bookkeeping
-   Sales and purchase management
-   Inventory management
-   Customers and suppliers
-   Financial reporting
-   NFRS-oriented reporting
-   Business dashboards and analytics
-   AI-assisted natural-language transaction entry
-   AI-assisted business analysis
-   Audit trails and accounting controls
-   A polished, modern desktop UI

Windows will be the primary target. Linux and macOS support are
desirable but are not the first priority.

The central idea is:

> **Build a reliable accounting and inventory system first, then use AI
> as an intelligent interface to that system.**

The AI should interpret user intent and explain business information,
while deterministic application code remains responsible for accounting
calculations, inventory calculations, validation, and database changes.

------------------------------------------------------------------------

## Architecture and database

Start with the [project map](docs/project-overview.md). Follow a transaction in the
[data flow diagrams](docs/architecture/accounting/dfd/dfd.md) or look up its tables in the
[entity relationship diagrams](docs/architecture/accounting/schema-erd.md).
