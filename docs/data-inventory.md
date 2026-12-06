# Data Inventory — residential home services (~$5M HVAC + plumbing)

Everything theoretically consumable for the target persona. Organised by priority,
not by system, so it reads as a build order.

**Columns:** *Binding* = event / state per the concept model · *Arrival* = how it
realistically gets to us at this company size.

> Product names and API availability are from general knowledge — verify before
> promising any specific integration.

---

## Tier 1 — the core four (what the demo needs)

### 1.1 Field Service Management
ServiceTitan (upper band, has API) · Housecall Pro · Jobber · FieldEdge · Service Fusion

| Entity | Binding | Key fields |
|---|---|---|
| Customers | state | id, created, type (res/comm), address, tags, source |
| Locations | state | customer, address, zone |
| **Equipment / installed assets** | state | make, model, serial, **install date**, warranty expiry → age |
| Jobs / work orders | event | number, type, status, scheduled, arrival, completion, tech, location, campaign |
| Appointments / visits | event | job, tech, start, end (a job may have several) |
| Estimates | event | amount, presented, status won/lost, presented by |
| Invoices | event | amount, tax, discount, payment status |
| **Invoice line items** | event | task code, qty, price, **cost**, category — *where margin lives* |
| Payments | event | amount, method, date |
| Purchase orders / materials | event | job, part, cost |
| Technicians | state | name, role, hire date, skill level |
| Timesheets / labor hours | event | tech, job, clock in/out |
| **Memberships / agreements** | state + event | plan, start, end, status, price, visits used |
| Campaigns / lead sources | state | FSM's own attribution field |
| Price book / task codes | state | standard price, standard cost |
| **Warranty jobs / callbacks** | event | flagged job, link to original — *quality signal* |

*Arrival:* API (ServiceTitan) or scheduled/manual CSV export (everything cheaper).

### 1.2 Call tracking
CallRail (near-universal) · sometimes inside the FSM

| Entity | Binding | Key fields |
|---|---|---|
| Calls | event | timestamp, duration, direction, tracking number, **source/campaign/keyword**, first-time vs repeat, answered/missed, CSR, **booked flag**, tags |
| Form submissions | event | timestamp, source, landing page |
| SMS / texts | event | timestamp, source |

*Arrival:* API or CSV.

### 1.3 Advertising spend

| Source | Binding | Notes |
|---|---|---|
| Google Ads | event (daily) | spend, impressions, clicks, conversions by campaign/ad group/keyword |
| **Google Local Services Ads** | event | spend, charged leads, **disputed leads**, bookings — *dominant channel for this trade* |
| Meta Ads | event (daily) | spend, leads by campaign |
| Microsoft Ads | event (daily) | same shape |
| **Angi / Thumbtack / HomeAdvisor** | event | pay-per-lead marketplaces: lead cost, leads, won — *different economics, needs separate treatment* |
| Yelp Ads, Nextdoor | event | spend, leads |
| Direct mail / print / radio | event | spend by campaign and drop date — **usually a spreadsheet** |

*Arrival:* API for the big platforms; CSV or manual for marketplaces and offline.

### 1.4 Accounting
QuickBooks (almost always), occasionally Sage

| Entity | Binding | Key fields |
|---|---|---|
| GL transactions | event | account, amount, date, class/location |
| P&L by period | state | revenue, COGS, labor, overhead |
| AR aging | state | customer, amount, days outstanding |
| AP / vendor bills | event | vendor, amount, date |
| Payroll | event | employee, period, wages, burden |

*Arrival:* QuickBooks Online API, or exported reports.

---

## Tier 2 — high value, commonly available

| Source | Binding | What it adds |
|---|---|---|
| **Financing** (GreenSky, Synchrony, Service Finance, Wells Fargo) | event | applications, approvals/denials, approved vs used amount. **Financing attach rate drives install close rate and ticket size** — a major lever at this size |
| Google Business Profile | event (daily) | views, searches, calls from listing, direction requests |
| Reviews (Google, Yelp, Facebook, BBB) | event | rating, text, date, responded; plus review-request sends vs received if using Podium/Birdeye |
| GA4 | event | sessions, source/medium, landing page, conversions |
| Search Console | event (daily) | queries, impressions, clicks, position |
| Payroll / HR system | state + event | loaded cost per tech, commissions/spiffs, certifications and expiry, PTO |
| **Fleet telematics** (Samsara, Verizon Connect, Azuga) | event | drive time, idle time, speeding. Enables **drive time vs wrench time**, a real productivity metric |
| Fuel cards | event | gallons, cost by vehicle/driver |
| Scheduling / capacity | state | available tech hours by day, appointment windows offered vs booked, reschedules, cancellations |
| Inventory / purchasing | state + event | truck stock, supplier invoices (Ferguson, Watsco), equipment purchase cost, supplier price changes |

---

## Tier 3 — available, lower priority

| Source | Binding | What it adds |
|---|---|---|
| Manufacturer / dealer programs | event | warranty registrations, claims submitted/paid, **co-op marketing funds**, dealer tier |
| Permits & inspections | event | applications, approvals by jurisdiction, pass/fail |
| Email / SMS marketing (Mailchimp, Klaviyo) | event | sends, opens, clicks, unsubscribes |
| **Maintenance reminder campaigns** | event | sends and response — *directly drives agreement renewal* |
| Chat widget / booking widget | event | sessions, leads, abandonment |
| NPS / surveys | event | score, comments |
| Vehicle maintenance | event | service records, odometer |

---

## Tier 4 — external / contextual (the differentiating tier)

None of this is in any system they own, which is exactly why it's interesting.

| Source | Binding | Why it matters |
|---|---|---|
| **Weather — NOAA historical + forecast** | state (daily) | temperature, **heating/cooling degree days**, storms. Call volume for this trade correlates hard with temperature extremes. Degree days are the industry-standard normaliser |
| Housing permits in territory | event | new construction and replacement demand |
| Home sales / new owners | event | a new owner is a likely service need |
| Census / demographics by ZIP | state | income, ownership rate, **housing stock age** — maps directly to replacement opportunity |
| Utility rebate programs | state | rebate availability shifts install demand |
| Competitor count / review volume by ZIP | state | market saturation |

**Weather is the standout.** It enables a sentence no FSM report can produce:

> *"Revenue was down 12%, but cooling degree days were down 22% — you gained share
> in a worse market."*

That reframes a bad month, and it's the kind of thing that makes an owner feel the
tool is smarter than their software. Cheap to obtain (public), and it's a clean
**state** dataset at daily grain joined on date + ZIP.

---

## Tier 5 — manual / internal (always present, always a spreadsheet)

| Source | Binding | Notes |
|---|---|---|
| Budget / targets by period | state | needed for any variance metric; there is no other source |
| Commission plans | state | drives true labor cost per job |
| Marketing calendar / promotions | event | explains spikes; otherwise unexplainable |
| Price book changes | event | explains margin shifts |
| Tech scorecards | state | whatever the GM currently tracks by hand |
| **The owner's spreadsheet** | — | there is always one. Worth asking for early: it's a specification of what they already believe matters |

---

## What this unlocks

Mapping back to the Pack v0 metrics, cheapest first:

| Needs | Metrics unlocked |
|---|---|
| FSM alone | revenue by line, average ticket, jobs/tech/day, callback rate, active agreements, member months |
| FSM + call tracking | booked call rate, lead→sale conversion, CSR performance |
| FSM + call tracking + ads | **cost per lead, cost per booked job by channel** ← the demo moment |
| FSM + QuickBooks | gross margin by line, labor as % of revenue, true job profitability |
| FSM + financing | financing attach rate, close rate by financing status |
| FSM + telematics | drive time vs wrench time, true capacity utilisation |
| FSM + weather | **weather-normalised demand, share-of-market inference** |
| Anything + budget | variance to plan |

The three-source core (FSM + CallRail + ad spend) already produces the metric no
system of theirs can produce. That's the minimum viable demo.

---

## Open

- **Which FSM first [R]** — decides whether ingest is API or file drop. File drop is
  easier and more honest about v1; ServiceTitan's API is the upper-band play.
- **How much of Tier 2–3 to include in the mock data [R/W]** — more sources make a
  richer demo but a longer build. Financing and weather look like the best value per
  effort.
- **Whether offline/manual spend matters for the demo [R]** — it's the least
  glamorous source and often the largest unattributed line in their marketing.
