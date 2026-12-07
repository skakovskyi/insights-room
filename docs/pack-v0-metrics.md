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
| AR aging / DSO | stock | LAST | — | ✗ *invoice balance is 0 in our data* |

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
