# Data Inventory — residential home services (~$5M HVAC + plumbing)

A flat list of the data such a business has. For each: what it is, the realistic
sources it could come from with arguments, and a pick for the mock business.

> Product names and their export/API capabilities are general knowledge — verify
> before promising a specific integration.

---

### 1. Jobs / work orders
The record of work performed: number, type, status, scheduled time, arrival,
completion, assigned tech, location, lead source.

- **ServiceTitan export** — what a $5M operator actually runs. Rich, messy, realistic schema. Has an API, but exports are the honest v1 story.
- **Housecall Pro / Jobber export** — simpler schema, smaller-company tools. Easier to mock, less representative of the target band.
- **Generic CSV** — avoids tying the demo to a vendor, but loses the realism that makes a prospect recognise their own data.

**For the mock:** ServiceTitan-shaped CSV. Recognisable to the persona, and file-drop
matches what v1 will actually do.

### 2. Invoices and invoice line items
Money per job. Line items carry task code, quantity, price **and cost** — this is
the only place job-level margin exists.

- **FSM export** — the only source with line-level cost.
- **QuickBooks** — has invoice totals, no line cost, and different timing rules.

**For the mock:** both. Deliberately make FSM revenue and QuickBooks revenue
disagree (timing, refunds, deferred membership revenue). Every owner has lived that
confusion, and drill-down explaining *why* they differ is one of the strongest
moments available.

### 3. Customers
Who they serve: name, address, type (residential/commercial), created date, tags,
original source.

- **FSM export** — the system of record.
- **FSM + QuickBooks** — the same customer exists in both with different spellings.

**For the mock:** FSM export, with deliberate duplicates (same household entered
twice) to exercise dedupe.

### 4. Equipment / installed assets
What's installed at the customer's property: make, model, serial, install date,
warranty expiry. Install date gives asset age, which maps directly to replacement
opportunity.

- **FSM equipment table** — exists, but in reality is patchily filled because techs skip it.
- **Nowhere** — plenty of companies don't track it at all.

**For the mock:** FSM table, ~60% populated. Realistic, and it demonstrates handling
incomplete data honestly rather than pretending data is clean.

### 5. Technicians / employees
Who does the work: name, role, hire date, skill level.

- **FSM employee list** — has roles and assignment.
- **Payroll export** — has real cost, and spells names differently.

**For the mock:** both, with names deliberately inconsistent between them. This is
the classic conform problem and it's completely realistic.

### 6. Labor hours / timesheets
Clock in/out, hours attributed to jobs. Needed for true job cost and utilisation.

- **FSM timesheets** — ties hours to jobs.
- **Payroll** — total hours only, no job attribution.
- **Telematics** — separates drive time from on-site time.

**For the mock:** FSM timesheets. Payroll gives the cost rate to multiply by.

### 7. Memberships / service agreements
Recurring maintenance plans: plan, price, start, status, visits included and used.
The recurring-revenue and retention story.

- **Inside the FSM with start and end dates** — simplest shape.
- **Inside the FSM as a status history** — status changes over time, no end date field.
- **Separate billing system** — some use a standalone subscription tool.

**For the mock:** status-history shape. It's the hardest of the three and therefore
the best demonstration — it forces the member-months definition from §5.9(c) and
shows the config absorbing an awkward source rather than requiring clean input.

### 8. Inbound calls
Phone leads: timestamp, duration, tracking number, source/campaign, first-time vs
repeat, answered/missed, which CSR, whether it booked.

- **CallRail** — near-universal in this trade, and the only source with reliable source attribution.
- **FSM's own call log** — exists but attribution is weak or manual.
- **Phone system (RingCentral etc.)** — has calls, no marketing attribution.

**For the mock:** CallRail. Attribution is the whole point, and missing/`unknown`
source on a chunk of calls is realistic and worth including.

### 9. Web form submissions
Non-phone inbound leads.

- **CallRail forms** — keeps leads in one place alongside calls.
- **Website platform export** — separate system, separate shape.
- **Zapier → Google Sheet** — genuinely how many of them do it.

**For the mock:** CallRail forms, for simplicity. The Sheet variant is realistic but
duplicates the manual-source lesson that items 13 and 22 already teach.

### 10. Paid search spend
Google Ads: spend, impressions, clicks, conversions by campaign by day.

- **Google Ads export/API** — daily grain, full campaign detail.
- **Agency's monthly report** — at this size marketing is often outsourced, and the agency may only hand over a monthly PDF or spreadsheet. Much coarser.

**For the mock:** daily CSV export. Worth noting the agency-report variant exists,
because it's a real constraint — a monthly-grain spend source can't support
cost-per-job by week, which is itself a useful thing to be able to tell a prospect.

### 11. Local Services Ads (LSA)
Google's pay-per-lead product for trades. Charged leads, disputed leads, bookings —
a different unit from clicks.

- **LSA export** — separate from Google Ads reporting.

**For the mock:** include it. Dominant channel in this trade, and the different unit
(charged leads, not clicks) proves the conforming layer earns its keep.

### 12. Lead marketplaces
Angi, Thumbtack, HomeAdvisor. Pay-per-lead, often shared leads, different economics
from paid search.

- **Portal exports** — per-platform, inconsistent shapes.

**For the mock:** one of them. A third ad shape is enough to make the point without
tripling the work.

### 13. Offline marketing spend
Mailers, radio, truck wraps, door hangers, sponsorships. Often a large and entirely
unattributed share of marketing.

- **Google Sheet** — there is no system for this. A spreadsheet is the honest answer.
- **Accounting GL** — the money shows up, but without campaign or drop-date detail.

**For the mock:** a Google Sheet. This is the clearest case for manual sources being
first-class, and it's completely true to life.

### 14. Accounting / general ledger
Revenue, COGS, labor, overhead, AR aging.

- **QuickBooks export** — almost always QuickBooks at this size.
- **Sage** — occasionally, at the larger end.

**For the mock:** QuickBooks. Required for margin, and for the item 2 reconciliation.

### 15. Payroll
Wages by employee by period, plus burden. Needed to turn hours into real cost.

- **QuickBooks Payroll** — same vendor, simplest.
- **Gusto / ADP** — separate system, separate export, differently spelled names.

**For the mock:** a separate payroll export, so item 5's name-mismatch problem is
real rather than contrived.

### 16. Financing
Point-of-sale consumer lending for big-ticket replacements (GreenSky, Synchrony,
Service Finance). The tech applies on a tablet; approval turns "$12,000" into "$180
a month". Availability strongly affects whether a large job closes at all.

- **FSM flag** — often just "financed: yes/no" on the estimate. Easy, but approvals only; **denials are invisible**.
- **Lender portal export** — has applications, approvals *and denials*. Denials are the interesting part: a denied customer is a lost job that nobody is counting.
- **Google Sheet** — some track it manually.

**For the mock:** FSM flag plus a small lender export. The flag alone can't show
attach rate versus denial rate, and that gap is exactly the kind of blind spot the
pitch is about.

### 17. Weather
Daily temperature and heating/cooling degree days by location. Demand in this trade
tracks temperature extremes hard.

- **NOAA** — public, free, historical and forecast.
- **Visual Crossing / similar API** — easier to consume, paid.

**For the mock:** NOAA-shaped daily file. Free, joins cleanly on date and ZIP, and
it's the source that enables *"revenue down 12%, degree days down 22% — you gained
share."* No system they own can say that.

### 18. Budget / targets
Planned revenue, job counts and spend by period. There is no system for this.

- **Google Sheet** — the only realistic source.

**For the mock:** a Sheet. Trivial to generate and it unlocks every variance metric,
which is a whole class of question for near-zero effort.

### 19. Capacity / schedule
Available technician hours by day; appointment slots offered versus booked;
reschedules and cancellations.

- **FSM schedule export** — if the tool exposes it.
- **Derived from timesheets and headcount** — approximate but needs no new source.

**For the mock:** derive it. Utilisation is worth showing; a whole extra source is
not.

### 20. Reviews and reputation
Rating, text, date, response, plus review-request sends versus received.

- **Google Business Profile export** — the ones that matter most.
- **Podium / Birdeye / NiceJob** — if they run a reputation tool.

**For the mock:** skip, or a small GBP file if a reputation metric earns a dashboard
slot. Low demo value relative to effort.

### 21. Fleet / telematics
GPS drive time, idle time, speeding. Enables drive-time versus wrench-time.

- **Samsara / Verizon Connect / Azuga export.**

**For the mock:** skip. It adds a source without adding a new *kind* of question, and
the productivity story is already carried by items 1, 6 and 19.

### 22. Price book
Standard prices and costs by task code. Explains margin drift when prices change.

- **FSM price book export.**

**For the mock:** optional. Include only if a margin-drift narrative makes the cut.

### 23. Manufacturer programs
Warranty registrations, claims, and co-op marketing funds from Carrier/Trane/Lennox.

- **Dealer portal** — awkward to extract.
- **Google Sheet** — how most actually track co-op.

**For the mock:** skip. Real money, but it needs domain explanation the demo doesn't
have time for.

### 24. Permits and inspections
Applications, approvals, pass/fail by jurisdiction.

- **Jurisdiction portals** — fragmented, often scraped or manual.

**For the mock:** skip. High effort, narrow payoff.

---

## Proposed set to generate

Eight sources — rich enough to prove the conforming layer, small enough to build.

| Source | Items covered | Arrival shape |
|---|---|---|
| FSM export (ServiceTitan-shaped) | 1, 2, 3, 4, 5, 6, 7, 16 (flag) | multi-file CSV drop |
| CallRail export | 8, 9 | CSV |
| Google Ads export | 10 | daily CSV |
| LSA export | 11 | CSV, different unit |
| Lead marketplace export | 12 | CSV, third shape |
| QuickBooks export | 2, 14, 15 | report CSV |
| Offline spend + budget | 13, 18 | two Google Sheets |
| NOAA weather | 17 | public daily file |

**First pass, if that's too much:** FSM + CallRail + Google Ads already produce cost
per booked job by channel — the metric none of their systems can produce. Weather and
budget are the cheapest high-impact additions after that.

## Deliberate mess to build in

- Job types spelled three ways across the period
- Tech names differing between FSM and payroll
- `unknown` attribution on a share of calls
- Duplicate customer records
- Equipment table ~60% populated
- One malformed FSM export day
- One file uploaded twice
- Refund invoices as negative amounts that must not count as revenue
- FSM revenue and QuickBooks revenue that don't tie

## Appendix — other ways to cut this list

*Access friction*, which predicts what you'll actually get in week one: public
(17) → one export they know how to do (1–8) → an account they rarely log into
(10, 11, 12, 16, 20) → someone else owns it (14, 15, and it's sensitive) →
doesn't exist until they make it (13, 18).

Onboarding tends to stall on "someone else owns it" — worth knowing before
promising a timeline.
