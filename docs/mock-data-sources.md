# Mock Data — sources to generate

The decided source set for the mock business (~$5M residential HVAC + plumbing,
25 techs, one metro). Derived from `docs/data-inventory.md`.

Each source needs its real-world format researched before generation — API docs,
published export samples, data dictionaries. Format research is tracked per source
below.

---

## 1. ServiceTitan (field service management)

The system of record. Multi-file CSV export, which is both realistic and matches
what v1 will actually support.

| File | Binding | Contents |
|---|---|---|
| `customers.csv` | state | id, created, type (res/comm), address, ZIP, tags, original source. **Includes deliberate duplicates** |
| `locations.csv` | state | customer, service address, ZIP, zone |
| `jobs.csv` | event | number, type, status, scheduled, arrival, completion, tech, location, campaign/source |
| `appointments.csv` | event | job, tech, start, end — a job may have several visits |
| `estimates.csv` | event | job, amount, presented date, status won/lost, presented by, **financed flag** |
| `invoices.csv` | event | job, total, tax, discount, payment status |
| `invoice_items.csv` | event | invoice, task code, description, qty, price, **cost** — only place job margin exists |
| `payments.csv` | event | invoice, amount, method, date |
| `technicians.csv` | state | id, name, role, hire date, skill level |
| `timesheets.csv` | event | tech, job, clock in/out |
| `memberships.csv` | **state + event** | **status-history shape**: policy/agreement id, customer, plan, price, status, changed_at. No end-date column — forces the §5.9(c) member-months definition |
| `equipment.csv` | state | location, make, model, serial, install date, warranty expiry. **~60% populated** |

*Format research:* ServiceTitan API docs and data dictionary; export samples if
findable.

## 2. CallRail (call tracking)

Inbound lead capture with source attribution — the only source that reliably has it.

| File | Binding | Contents |
|---|---|---|
| `calls.csv` | event | timestamp, duration, direction, tracking number, **source / campaign / keyword**, first-time vs repeat, answered/missed, CSR, **booked flag**, tags. Attribution `unknown` on a share of rows |
| `form_submissions.csv` | event | timestamp, source, landing page, contact |

*Format research:* CallRail API docs and export column list.

## 3. QuickBooks (accounting + payroll)

Financial truth, and the counterpart in the deliberate reconciliation gap.

| File | Binding | Contents |
|---|---|---|
| `profit_and_loss.csv` | state (per period) | account, period, amount — revenue, COGS, labor, overhead |
| `gl_transactions.csv` | event | account, amount, date, class/location |
| `payroll.csv` | event | employee, period, hours, wages, burden. **Names spelled differently from `technicians.csv`** |

*Format research:* QuickBooks Online API, and the shape of standard exported P&L and
payroll reports.

**Deliberate:** QuickBooks revenue and ServiceTitan revenue must not tie — timing,
refunds, deferred membership revenue. Drill-down explaining the gap is a primary
demo moment.

## 4. Marketing exports

Four separate shapes, which is the point — they prove the conforming layer.

| File | Source | Binding | Contents |
|---|---|---|---|
| `google_ads_daily.csv` | Google Ads | event (daily) | campaign, ad group, spend, impressions, clicks, conversions |
| `lsa_leads.csv` | Google Local Services Ads | event | charged leads, disputed leads, bookings — **unit is leads, not clicks** |
| `marketplace_leads.csv` | Angi or Thumbtack | event | lead, cost, trade, won/lost — pay-per-lead economics |
| `offline_spend.csv` | **Google Sheet** | event | campaign, channel (mail/radio/wrap), drop date, spend. No system exists for this |

*Format research:* Google Ads report column names; LSA report columns; one
marketplace's export; offline is ours to define since it's a spreadsheet.

---

## 5. Pending your call

Proposed earlier, not in your confirmed list. Both are cheap and high-value, so
worth an explicit yes/no before generation.

| Source | Binding | Why it was proposed |
|---|---|---|
| `weather_daily.csv` (NOAA) | state (daily) | Degree days by date + ZIP. Enables *"revenue down 12%, degree days down 22% — you gained share"*, which no system they own can say. Public, free, trivial to join |
| `budget.csv` (Google Sheet) | state | Planned revenue / jobs / spend by period. Unlocks every variance metric; there is no other possible source |

---

## Source count

Three systems + four marketing exports (+ two optional) = **7–9 files groups,
~20 files total**.

Volume estimate for a 3-year span at this business size: roughly 250k rows across
everything. Trivial for any engine — which confirms the meta-plan call that the demo
needs no rollup cache at all.

## Minimum first pass

If generation needs to be staged: **ServiceTitan + CallRail + `google_ads_daily`**
already produce cost per booked job by channel — the metric none of their systems can
produce. Everything else deepens the demo rather than enabling it.

## Mess to build in

- Job types spelled three ways across the period
- Technician names differing between `technicians.csv` and `payroll.csv`
- `unknown` attribution on a share of calls
- Duplicate customer records
- `equipment.csv` ~60% populated
- One malformed `jobs.csv` day
- One file uploaded twice
- Refund invoices as negative amounts that must not count as revenue
- ServiceTitan and QuickBooks revenue that don't tie

## Next steps

1. **Timeline** — what period to generate, and what narrative events to plant in it
2. **Format research** — per source above, before writing generators
3. **Generation scripts** — one per source, with shared entity consistency
