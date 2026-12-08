# Pack v0 — metrics and views

What an owner or GM of a ~$5M residential HVAC + plumbing business wants to see,
organised by the question they're actually asking rather than by data source.

**Discipline:** every metric is marked for whether the generated dataset supports it
today. A metric list that outruns the data is a wish list, not a Pack.

- **✓** computable from `mock-data/` now
- **◐** computable but thin or approximate
- **✗** needs a source we deliberately don't have

Semantics columns use the concept model: **flow** (happened during an interval) vs
**stock** (state at an instant), and the aggregation that makes it roll up correctly.

---

## 1. "Where is my work coming from?"

The angle the offer leads with, because it's the one no single system can answer.

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| Leads by channel | flow | SUM | calls, lsa, marketplace, forms | ✓ |
| Cost per lead by channel | flow | ratio `{spend, leads}` | ads, lsa, marketplace, offline | ✓ |
| **Cost per booked job by channel** | flow | ratio `{spend, booked_jobs}` | ads + calls + jobs | ✓ |
| Booked-call rate | flow | ratio `{booked, answered}` | calls | ✓ |
| Answer rate / missed-call count | flow | ratio `{answered, calls}` | calls | ✓ |
| **Purchased leads never contacted** | flow | ratio `{uncontacted, purchased}` | lsa, marketplace | ✓ |
| Unattributed lead share | flow | ratio `{null+Direct, calls}` | calls | ✓ |
| Lead-to-booking lag (days) | flow | mergeable `{sum_days, n}` | calls + jobs | ✓ |
| Channel mix of revenue | flow | SUM by dimension | jobs + invoices | ✓ |
| Revenue per marketing dollar | flow | ratio `{revenue, spend}` | all ad + invoices | ✓ |
| Duplicate / out-of-area lead share | flow | ratio | marketplace | ✓ |
| Credited (disputed) LSA share | flow | ratio `{credited, charged}` | lsa | ✓ |
| Dispute **approval** rate | — | — | — | ✗ *no rejected state exists in LSA data; genuinely uncomputable* |

## 2. "Am I closing the work I get?"

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| Estimate close rate | flow | ratio `{sold, presented}` | estimates | ✓ |
| Average estimate value | flow | mergeable `{sum, n}` | estimates | ✓ |
| Close rate by technician | flow | ratio + dimension | estimates + assignments | ✓ |
| **Financing attach rate** | flow | ratio `{financed, install_invoices}` | estimates→jobs→invoices→payments | ✓ *derived, not a flag* |
| Close rate with vs without financing | flow | ratio, split | as above | ✓ |
| Deposit-taken share | flow | ratio | estimates | ◐ |
| Estimates per opportunity | flow | ratio `{estimates, install_jobs}` | estimates + jobs | ✓ |

## 3. "Are we delivering it efficiently?"

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| Jobs per technician per day | flow | ratio `{jobs, tech_days}` | jobs + assignments | ✓ |
| Revenue per technician | flow | SUM by dimension | invoices + assignments | ✓ |
| Average ticket by technician | flow | mergeable `{revenue, jobs}` | invoices + assignments | ✓ |
| **Average ticket by tenure band** | flow | mergeable + derived dim | + technicians.hireDate | ✓ *see §8* |
| Callback / warranty rate | flow | ratio `{callbacks, jobs}` | jobs | ✓ |
| Billable hours ratio | flow | ratio `{job_hours, clocked}` | timesheets | ◐ |
| **Capacity utilisation** | flow | ratio `{booked, available}` | jobs + headcount spine | ◐ *see §8* |
| Scheduling lag (call → appointment) | flow | mergeable `{sum_days, n}` | calls + jobs | ✓ |
| Jobs cancelled after booking | flow | ratio | jobs | ✓ |
| First-time-fix rate | flow | ratio `{no_callback, jobs}` | jobs | ✓ |
| Drive time vs wrench time | — | — | — | ✗ *needs telematics* |

## 4. "Am I making money?"

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| Revenue by line / trade / business unit | flow | SUM | invoices | ✓ |
| Average ticket by job type | flow | mergeable `{revenue, jobs}` | invoices + job_types | ✓ |
| **Gross margin by job line** | flow | ratio `{revenue−cost, revenue}` | invoice_items | ✓ |
| Material cost ratio | flow | ratio | invoice_items | ✓ |
| **Price-book margin vs P&L margin** | flow | two ratios, compared | items vs GL | ✓ *they disagree on purpose* |
| Labour as % of revenue | flow | ratio | payroll + invoices | ✓ |
| Revenue per technician per year | flow | ratio | invoices + technicians | ✓ |
| Net margin | flow | ratio | P&L | ✓ |
| Zero-cost labour lines | flow | ratio | invoice_items | ✓ *the discoverable defect* |
| AR aging / DSO | stock | LAST | invoices + payment_applications | ✓ *see §6c* |

## 5. "Are customers staying?"

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| **Active memberships** | **stock** | LAST | membership_status_changes | ✓ |
| Membership attach rate | flow | ratio `{sold, service_jobs}` | memberships + jobs | ✓ |
| **Member months (exposure)** | flow | SUM | membership_status_changes | ✓ |
| **Renewal rate by cohort** | flow | ratio + cohort dim | memberships | ✓ *see §8* |
| Cancellation rate | flow | ratio | memberships | ✓ |
| Member vs non-member average ticket | flow | mergeable, split | invoices + memberships | ✓ |
| Member vs non-member job frequency | flow | ratio | jobs + memberships | ✓ |
| Repeat customer share of revenue | flow | ratio | invoices + customers | ✓ |
| New vs returning customers | flow | SUM, split | customers + jobs | ✓ |
| Customers with equipment ≥12 years old | stock | LAST | equipment | ◐ *install date is 60% populated* |
| Review volume / rating | — | — | — | ✗ |

## 6. "Can I trust these numbers?" — the platform observing itself

This angle is why the product is different, and it's cheap because the delivery
records are just another Dataset (concept model §5.2).

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| Data freshness per source | **stock** | LAST | deliveries | ✓ |
| Rows imported / rejected | flow | SUM | deliveries | ✓ |
| Import failure rate | flow | ratio `{failed, total}` | deliveries | ✓ |
| **FSM vs accounting revenue variance** | flow | two metrics, compared | invoices vs GL | ✓ |
| Unattributed job share | flow | ratio | jobs | ✓ |
| Equipment field completeness | stock | ratio per field | equipment | ✓ |
| Technician name reconciliation failures | stock | COUNT | technicians vs payroll | ✓ |
| Calls with no matching job | flow | ratio | calls + jobs | ✓ |

## 6a. "Is the business healthy and growing?" — the owner's angle

Added after the first six turned out to be entirely operational. This is the angle
an owner uses to decide whether to invest, hire or sell, and the first pass had none
of it.

| Metric | Sem. | Aggregation | Sources | |
|---|---|---|---|---|
| New customers acquired | flow | COUNT distinct | invoices + customers | ✓ |
| **Customer acquisition cost** | flow | ratio `{spend, new_customers}` | ad spend + first-job flag | ✓ |
| CAC by channel | flow | ratio + dimension | as above | ✓ |
| Marketing as % of revenue | flow | ratio | ad spend + invoices | ✓ |
| **Cumulative revenue per acquired customer** | flow | SUM by cohort age | invoices + first-job date | ✓ |
| New vs returning revenue split | flow | SUM, split | invoices + first-job flag | ✓ |
| Jobs per customer | flow | ratio | jobs + customers | ✓ |
| Revenue per technician | flow | ratio | invoices + technicians | ✓ |
| **Gross margin** | flow | ratio | ledger 4xxx / 5xxx | ✓ |
| **Net margin** | flow | ratio | ledger 4xxx / 5xxx / 6xxx | ✓ |
| Overhead as % of revenue | flow | ratio | ledger 6xxx | ✓ |
| Revenue growth, YoY | flow | ratio | invoices | ✓ |
| Backlog (scheduled, not done) | stock | LAST | jobs | ✓ |
| DSO / cash conversion | stock | LAST | invoices + payments + vendor_bills | ✓ *see §6c* |

### CAC is not cost per booked job

The two look alike and are not. **Cost per booked job** divides spend by every job,
including repeat work from customers already acquired. **CAC** divides by *newly
acquired customers only*. Once repeat business is modelled properly the two diverge
sharply, because roughly 60% of jobs come from the existing base.

Both belong in the Pack. Cost per booked job is the right number for judging a
channel's day-to-day efficiency; CAC is the right number for judging what growth
actually costs.

### LTV has to be honest about the window

A single lifetime-value number from three years of data would be a guess dressed as
a metric. In this trade the largest lifetime event — a system replacement at
$9–12k — happens roughly once a decade, so a three-year window captures almost none
of it.

The defensible form is the **observed cohort curve**: cumulative revenue per
acquired customer by cohort age. It says what has actually been billed, and it
keeps climbing, which is itself the useful message — any ratio computed against it
is a floor, not a lifetime value.

And there are **two different LTV problems here**, not one:

- **Membership LTV** is clean. An agreement is a subscription, with a real term,
  real renewal and real churn. Standard subscription maths applies.
- **Customer LTV** is not. A customer who has not called in two years has not
  churned — their air conditioning simply did not break. Retention for them is
  better expressed as the share who returned within 24 months.

## 6b. Three data problems this angle exposed

Adding the angle immediately showed the generated data could not support it, which
is the useful kind of failure:

| Problem | Was | Now |
|---|---|---|
| **Repeat business spread too thin.** `_existing_customer` picked uniformly from 12k customers, so the base read as churn | 22% of revenue from returning customers, 30% with 2+ jobs | **51% / 42%**, jobs per customer 1.39 → 2.33 |
| **No operating expenses in the ledger**, so net margin was uncomputable and read identical to gross | 65.4% "net" | **6.4% net**, against the ACCA median of 5.8% |
| **Field labour not in cost of sales**, so gross margin was meaningless by job line | 65.4% gross | **35.5% gross**, matching the convention the format research recommends |

Repeat business now concentrates by recency and membership rather than spreading
uniformly, which is how a real customer base behaves: members call most, recent
customers next, the long tail rarely.

### A finding that fell out of fixing them

With a real ledger, the arc shows something the operational views could not:

| Year | Revenue | Gross | Net | Revenue per tech |
|---|---|---|---|---|
| 2024 | $2.29M | 41.9% | **13.3%** | $208k |
| 2025 | $3.18M | 37.2% | **8.0%** | $199k |
| 2026 | $3.79M | 30.3% | **0.9%** | $158k |

Revenue nearly doubled while net margin fell to nothing. Headcount outgrew revenue
per head — the most common way a shop this size gets into trouble, and exactly the
kind of thing that is invisible in any single period. It is a planted consequence of
the low revenue-per-technician figure, not a generator fault, and the Growth view
shows the margin arc so it reads as a finding rather than noise.

## 6c. Receivables and the cash cycle

Both rows above used to read ✗ for the same reason: every invoice settled in full on
the day it was raised, so `balance` was always 0 and there was no such thing as an
open receivable. A DSO of zero is not a low DSO, it is an absent measure.

Fixing it meant giving payment a **shape** rather than an instant, which is the same
point the concept model makes about flow and stock: an invoice is a stock that decays
as payments arrive against it, and how fast it decays is the measure.

### What now drives payment behaviour

| Segment | Share | Terms | Behaviour |
|---|---|---|---|
| Residential service | ~92% of revenue | none | paid at the door, 0–17 days |
| Residential install | — | none | deposit 25–50% up front, balance on completion; **41% financed** |
| Commercial | 8.1% of revenue | net 30/45/60 | terms + 9 days typical, 9% of invoices drift 30–95 days further |

Write-offs run 0.4% (install) to 2.5% (commercial) and land 95–150 days out, which is
what puts anything in the 90+ bucket that is not simply late.

### Resulting figures

| | |
|---|---|
| Open AR | $78.0k |
| DSO (trailing 90) | 7.2 days |
| Aging | 59.5% current, 21.9% 31–60, 8.1% 61–90, 10.5% 90+ |
| Open AP | $109.4k |
| DPO | 36.7 days |
| **Cash conversion cycle** | **−29.5 days** |

There is no inventory term: no stock ledger is delivered, so the cycle is receivable
days less payable days only. That is worth stating in the UI rather than quietly
computing a two-term cycle and calling it three.

### Two things this exposed

**A negative cash cycle is the finding, not a rounding artefact.** Customers pay
before suppliers do, so growth is funded by the business's own float. It is the normal
shape for residential service and it is why a shop this size can double revenue without
a credit line. It also means the single most dangerous growth decision available to
this owner is chasing commercial contracts: commercial is **8.1% of revenue and 47.7%
of open receivables**. Growing it without pricing the terms in converts a self-funding
business into one that needs working capital.

**Financed installs looked like bad debt until the mechanism was right.** The lender
was paying `total × (1 − dealer fee)`, which left the fee sitting as a permanent open
balance and buried the aging report — 71% of AR in the 90+ bucket. The lender in fact
settles in full and keeps the fee, which is posted as an expense (`6800 Financing and
Merchant Fees`). This is mechanism #7 from the QuickBooks format research — *FSM books
gross, the bank deposits net* — arrived at a second time from the wrong answer.

The trailing-90 DSO is also undefined for the first three months of the dataset, where
the window is not yet full. The UI drops those months rather than drawing a spike that
never happened.

## 7. Seasonality — not an angle, a lens on all of them

Every metric above is read **year-over-year**, because month-over-month is
meaningless in this trade. Any view without a prior-year comparison is close to
useless to this persona, so YoY is a Pack-level default rather than a per-view
option.

---

## 8. What this list reveals about the concept model

Three metric shapes that owners plainly want and that the concept model does not yet
account for. All three are ordinary in real analytics, so these are gaps rather than
exotic requests.

**A. Date-derived dimensions (cohorts).** "Renewal rate by cohort" groups by *the
month the agreement was sold*, while the metric's own `time_field` is *when the
renewal happened*. So a metric needs a dimension derived from a date field **other
than its time field** — a second, non-axis time. The model has `time_field` and
`dimensions` but says nothing about a dimension that is itself a date bucket.

**B. Relative-time dimensions (tenure).** "Average ticket by tenure band" needs a
dimension computed from the *difference* between the metric's own time field and a
date on a joined entity (`job date − technician.hireDate`). The value of the
dimension depends on *when the fact occurred*, which no static dimension does. This
is what makes the E2 new-hire finding visible at all, so it isn't optional.

**C. Spine-derived denominators.** "Capacity utilisation" is booked jobs over
*available technician-days* — and available technician-days exist in no source
table. They have to be generated from a calendar crossed with headcount. So some
metrics need a **generated spine** as an input, not just delivered data. Related:
any "per active technician per day" metric has the same shape.

None of these breaks the model. All three need a definition before the expression
language is specified (`concept-model.md` §7 item 2), because each one puts a
specific demand on it.

---

## 9. Dashboards

> **Superseded** by `stage-design.md`. Stage 1 is now one map of the business as a
> machine; the dashboards below survive as Stage 2 investigation lenses. Kept for the
> chart-form reasoning, which still applies.

Form chosen by the data's job, not by habit. Two rules that matter most here:

- **Never a dual axis.** Cost per lead and close rate on one chart with two scales is
  the single most tempting mistake in this dataset. Two charts, or index both to a
  common base.
- **A handful of headline numbers is a KPI row of stat tiles, not a bar chart.**

### D1 — Owner's daily view
*Audience: owner/GM, 30 seconds, on a phone.*

| Element | Form | Why |
|---|---|---|
| Revenue MTD, jobs, average ticket, booked rate, active memberships | **KPI row** of stat tiles: value + YoY delta + sparkline | a handful of headline numbers |
| Revenue, 13 months | **line with prior-year overlay** (2 series) | trend, and YoY is the only comparison that means anything |
| Freshness banner | **status chip** + "current through 8:45 PM" | trust comes first or the rest is ignored |

### D2 — Where work comes from
*The dashboard the offer is sold on.*

| Element | Form | Why |
|---|---|---|
| **Cost per booked job by channel** | **ranked horizontal bars**, one hue, best first | magnitude comparison across ~6 channels |
| Cost per **lead** by channel | **separate ranked bars**, same order | deliberately a second chart — the contrast between the two rankings *is* the insight |
| Leads → booked → sold funnel by channel | **stacked bars**, horizontal | part-to-whole across a shared axis |
| Uncontacted purchased leads | **meter** per channel (meter list) | each a ratio against its own whole |
| Attribution failure share | **stat tile** with a drill link | one number, and it's a data-quality caveat not a KPI |

### D3 — Technician scorecard
*Audience: GM, weekly coaching.*

With 25 technicians, more than ~7 classes carry meaning, so the primary form is a
**table**, not a chart.

| Element | Form | Why |
|---|---|---|
| Per-tech: jobs/day, avg ticket, close rate, callback rate, attach rate | **sortable table** with inline bars | >7 named rows |
| Average ticket by **tenure band** | **line or ordered bars** by band | the E2 finding; bands have a natural order |
| One tech vs the group over time | **emphasis line** — subject in accent, others gray | one series is the point, the rest are context |

### D4 — Membership health
*Audience: owner. The recurring-revenue story.*

| Element | Form | Why |
|---|---|---|
| Active memberships | **line** (a stock, so LAST per bucket) | trend of a level |
| **Renewal by cohort** | **heatmap triangle**, sequential one hue | magnitude across a grid |
| Attach rate by technician | **meter list** | ratios, one per named row |
| Member vs non-member ticket | **dumbbell** | before/after per item — here, two groups per segment |

### D5 — Job profitability
*Audience: owner + whoever sets prices.*

| Element | Form | Why |
|---|---|---|
| Gross margin by job type | **ranked bars**, one hue | magnitude |
| Margin trend vs target | **line vs baseline**, or diverging bars for the delta | polarity — above/below |
| **Price-book margin vs P&L margin** | **two lines, one chart, same axis** (both are margin %) | same unit, so one axis is correct and the divergence is the point |
| Revenue mix | **tall segmented bar** | one whole, ≤6 parts, read at a glance |

### D6 — Capacity and scheduling
| Element | Form | Why |
|---|---|---|
| Booked vs available tech-days | **two lines, one axis** (same unit) | the E1 crunch made visible |
| Scheduling lag | **line**, with the P2 stretch visible | trend |
| Demand by month, HVAC vs plumbing | **grouped bars** or 2 lines | distinct series are the subject |

### D7 — Data health
*Audience: us, the operator. Also the honest version of G4.*

Freshness per source (**status chips + table**), rows rejected (**bars**),
reconciliation variance (**line vs zero baseline**), field completeness
(**meter list**).

---

## 10. Reports — different thing from dashboards

A dashboard answers "what is happening now". A report is **periodic, narrative, and
leaves the building.** Different job, different form.

| Report | Cadence | Content |
|---|---|---|
| **Monthly business review** | monthly | 2–3 pages: revenue vs prior year, margin movement with its cause, channel efficiency table, membership base movement, and a written "what changed and why" drawn from the biggest movers |
| **Weekly marketing review** | weekly | cost per booked job by channel, uncontacted leads, missed calls, with last week beside it |
| **Technician one-pager** | monthly | one page per tech for the coaching conversation: their numbers against the group median, not a ranking |
| **Membership cohort statement** | quarterly | what was sold, what renewed, what lapsed, and the resulting base |
| **Reconciliation statement** | monthly | the FSM-to-accounting waterfall, line by line. Dull, and the single most trust-building artefact in the set |

The technician one-pager is deliberately *not* a leaderboard. A ranked list of 25
people gets used as a stick and then gets distrusted; the same numbers against a
median get used for coaching.

---

## 11. What to build first

In order, by how much each one proves:

1. **D2 (where work comes from)** — the offer. Needs jobs + calls + ad spend only.
2. **D1 (owner's daily)** — makes it feel like a product rather than a report.
3. **D5 (profitability)** — the margin erosion story, and it needs QuickBooks, which
   proves cross-source conforming.
4. **D3 (technicians)** — the coaching value, and the drill-down showcase.
5. **D4 (membership)** — exercises stock metrics and cohorts.
6. **D7 (data health)** — build early for ourselves, show late.

D6 is the most *interesting* to us and the least legible to a prospect on first
contact. Hold it for the second conversation.
