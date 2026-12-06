# Mock Data Build Plan

Execution plan for Parts 1 and 2. Status updated as waves complete.

## Wave 1 — format research (6 parallel workers)

Each worker researches real-world formats and writes a spec plus sample files.

| Worker | Source | Files | Output |
|---|---|---|---|
| W1 | ServiceTitan — work & money | jobs, appointments, estimates, invoices, invoice_items, payments | `docs/formats/servicetitan-work.md` + `samples/servicetitan/` |
| W2 | ServiceTitan — people & assets | customers, locations, technicians, timesheets, memberships, equipment | `docs/formats/servicetitan-entities.md` + `samples/servicetitan/` |
| W3 | CallRail | calls, form_submissions | `docs/formats/callrail.md` + `samples/callrail/` |
| W4 | QuickBooks | profit_and_loss, gl_transactions, payroll | `docs/formats/quickbooks.md` + `samples/quickbooks/` |
| W5 | Google Ads + LSA | google_ads_daily, lsa_leads | `docs/formats/google-ads.md`, `docs/formats/google-lsa.md` + samples |
| W6 | Marketplace + offline | marketplace_leads, offline_spend | `docs/formats/marketplace.md`, `docs/formats/offline-spend.md` + samples |

Each spec must state: delivery mechanism (API JSON / CSV export / report), frequency,
exact column names and types, date/time formats and timezone handling, enum values,
null conventions, quirks, and **what could not be verified**.

## Wave 2 — consolidation and scenario spec

- Merge specs; resolve cross-source key relationships
- Write `docs/mock-scenario-detailed.md`: 3 years, every phase and significant event,
  with per-source generation rules for each

## Wave 3 — generator

- `generator/` — seeded, relative-anchored, one in-memory business model, writers per
  source format
- Run it; output to `mock-data/`

## Known cross-source issue to resolve in Wave 2

**CallRail → ServiceTitan is not a foreign key.** Attribution is joined on customer
phone number within a time window, which is a genuine data-integration problem and a
strong demo point. Needs confirming and modelling explicitly.
