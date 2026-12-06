# Mock Scenario — detailed generation spec

The 3-year life of the mock business, phase by phase and event by event, with the
generation rule for every source at every step.

Companion to `mock-scenario.md` (the narrative) and `mock-data-sources.md` (the
source set). Scope is **Stage 1 + the drill-down slice of Stage 2** per
`meta-plan.md` §0 — no weather, no budget.

---

## 1. Generation principles

**Target-driven, not volume-driven.** A phase declares a *target annual revenue
run-rate and mix*; the generator derives job counts from average tickets to hit it.
This keeps the arithmetic consistent by construction rather than by hand, and makes
the arc tunable in one place.

**Causal order.** Each day is simulated in dependency order, so every record has a
real parent:

```
spend & channels → leads (calls, forms, LSA, marketplace)
                 → booking decision (capacity-constrained)
                 → job → appointment(s) → estimate → invoice → invoice_items
                 → payment → GL transaction
                 → membership status change (if sold/renewed/cancelled)
                 → timesheet entries
```

**Capacity is a real constraint.** Available tech-days per day is
`field_techs × utilisation`. If demand exceeds it, jobs are booked further out and a
share of calls go unbooked with reason "no availability". This is what makes the P2
finding real rather than asserted.

**Seeded.** Fixed RNG seed, so the dataset is byte-identical across runs and the
demo can be rehearsed.

**Relative dates.** Anchored to run date: span is `[today - 36 months, today - 3
days]`. Regenerating months from now yields a fresh-looking dataset.

## 2. Phase parameter schema

Every phase sets these. Values step at boundaries unless marked *ramp*.

| Parameter | Notes |
|---|---|
`target_revenue_runrate` | annualised $ for the phase
`mix` | service / install / membership shares
`service_techs`, `install_techs`, `csrs` | headcount
`tech_utilisation` | jobs per service tech-day; seasonally modulated
`avg_ticket_service`, `avg_ticket_install` | dollars
`channels` | active marketing channels and monthly spend
`booking_rate` | share of qualified calls that become jobs
`install_close_rate` | share of install estimates won
`membership_attach_rate` | share of service calls selling an agreement
`material_cost_ratio` | by revenue line; drives margin
`new_tech_ramp` | *ramp* — productivity multiplier for techs under ~4 months tenure

## 3. The six phases

Months are relative; M1 = 36 months ago.

### P1 — Baseline (M1–M6)

| | |
|---|---|
Revenue run-rate | **$2.4M**
Mix | service 45% / install 40% / membership 15%
Headcount | 6 service, 3 install, 3 CSRs
Channels | Google Ads $8k/mo; organic & word-of-mouth (no spend)
Booking rate | 0.62
Install close rate | 0.34
Membership attach | 0.06 (no real programme)
Active memberships | ~180 inherited

**Per-source generation**

- **Google Ads** — two campaigns only: `Brand`, `AC Repair - Exact`. Flat-ish daily spend with seasonal modulation.
- **CallRail** — calls from `google_paid`, `organic`, `direct`; ~18% with no attribution. Booking rate 0.62, unbooked reason distributed between "price" and "scheduling".
- **ServiceTitan** — jobs/appointments/invoices per causal chain. Job types from a small initial set.
- **QuickBooks** — GL postings from invoices; P&L monthly; payroll fortnightly for 9 techs + office.
- **LSA / marketplace / offline** — **no files for this period.** Not zero rows — the sources do not exist yet.

### P2 — LSA switched on (M7–M12) · demand outruns capacity

| Changes | |
|---|---|
Revenue run-rate | **$2.75M**
Channels | **+ Google LSA $6k/mo rising to $11k/mo**
Headcount | unchanged (6 / 3 / 3) ← the point
Booking rate | **drops to 0.51** — not from worse leads, from no availability

**Significant event — E1: "paying for leads you can't service"**

- **LSA** — `lsa_leads` file begins at M7. Lead volume ramps over ~6 weeks. Charged-lead cost starts low (~$55) and inflates to ~$85 by M12. Dispute rate ~7%.
- **CallRail** — total call volume up ~35%. The *booked* share falls. Unbooked reason shifts hard toward **"no availability"** (from ~15% of unbooked to ~45%).
- **ServiceTitan** — job count rises but less than lead count. **Lag between call timestamp and `scheduled_date` stretches** from ~1.5 days to ~6 days. Some jobs get scheduled then cancelled (customer went elsewhere) — cancellation rate up.
- **QuickBooks** — marketing expense line jumps; revenue rises more slowly. Marketing as % of revenue visibly worsens.
- **Drill-down payoff:** cost per booked job by channel diverges sharply from cost per lead.

### P3 — Hire five (M13–M18) · the new-hire dip

| Changes | |
|---|---|
Revenue run-rate | **$3.4M**
Headcount | **+5 service techs → 11 service, 3 install, 3 CSRs**
Booking rate | recovers to 0.64
`new_tech_ramp` | 0.55 → 1.0 over 16 weeks per new tech

**Significant event — E2: new technicians underperform while ramping**

- **ServiceTitan `technicians`** — five new rows with `hire_date` inside M13–M14.
- **ServiceTitan `jobs`/`invoices`** — for techs with tenure < 16 weeks: average ticket at 55–75% of veteran average, membership attach ~half, **callback/warranty job rate roughly 3× veteran rate**. Callbacks generate linked follow-up jobs at near-zero revenue.
- **ServiceTitan `timesheets`** — new techs log more hours per job (slower).
- **CallRail** — unchanged; this event lives entirely in delivery, not lead-gen. *(Deliberate: it teaches that not every problem is a marketing problem.)*
- **QuickBooks `payroll`** — five new employees. Labour as % of revenue rises before productivity catches up.
- **Drill-down payoff:** company average ticket dips with no external cause; splitting by tech, then by tenure, explains it entirely.

### P4 — Membership push (M19–M24)

| Changes | |
|---|---|
Revenue run-rate | **$3.9M**
Membership attach | **0.06 → 0.23** *ramp* over the phase
Mix | membership share rises to ~18%

**Significant event — E3: recurring revenue base is built**

- **ServiceTitan `memberships`** — status-history rows. A sale emits `status=Sold` then `status=Active`. Volume roughly tracks `attach_rate × service_jobs`. Plans: `Basic Annual` $189, `Comfort Plus` $299, `Priority Plumbing` $149.
- **ServiceTitan `invoices`** — membership sales appear as separate invoice lines with a distinct task code.
- **QuickBooks** — membership revenue posts to a **deferred revenue** account and amortises monthly. *This is a primary driver of the FSM-vs-QuickBooks gap* (§6).
- **Cohort seeded for P6:** agreements sold in M19–M24 come due in M31–M36.

### P5 — Costs and a bad channel (M25–M30)

| Changes | |
|---|---|
Revenue run-rate | **$4.4M**
Channels | **+ marketplace (Angi/Thumbtack) $4k/mo**
`material_cost_ratio` install | **0.41 → 0.48** at M26
Job type naming | **changes at M25** (price book edited)

**Significant event — E4: supplier price increase erodes install margin**

- **ServiceTitan `invoice_items`** — `cost` on equipment task codes rises ~17% at M26; `price` unchanged for ~3 months, then partially passed through at M29.
- **QuickBooks** — COGS rises; gross margin on install drops ~6 points with no volume change.
- **Drill-down payoff:** margin falls while revenue and job count are flat. Only reachable by joining price to cost at line-item level.

**Significant events — E5a and E5b** *(revised; see `research-findings.md` §1)*

The original E5 — marketplace as the villain on cost per booked job — **does not
survive the arithmetic.** Marketplace CPL is far cheaper than paid search, so on cost
per booked job marketplace ties paid search and LSA wins. Replaced with two findings
that are better sourced and more actionable:

**E5a — LSA is underfunded relative to its efficiency.**
- **lsa_leads / marketplace_leads / ad_spend** — generate honest economics: marketplace ~$46/lead net of credits closing ~11%, paid search ~$100/lead closing ~20%, LSA ~$71/lead closing ~28%.
- **Drill-down payoff:** cost per booked job ranks LSA best by a wide margin, and nothing in their stack can compute it. The insight is *move budget*, not *cut a channel*.

**E5b — a third of purchased leads were never contacted.**
- **marketplace_leads / lsa_leads** — ~30–50% of purchased leads carry no contact attempt and no matching call. The dominant failure modes (never answered, hired someone else) are **not creditable**, so the money is simply gone.
- **CallRail** — no call record exists for those leads, which is how it becomes visible at all.
- **Drill-down payoff:** a process finding rather than a channel finding, and the more actionable of the two.

Keep as texture, not as a headline: ~12% duplicate leads, ~9% out-of-area, leads shared with 3–5 contractors, and a share of marketplace leads also appearing as calls with `source=angi` (realistic double-counting the model must handle). Any ticket skew for marketplace jobs stays modest (10–20%) and is **never** presented as researched — it is the weakest claim in the set.

**Significant event — E6: job types renamed**

- **ServiceTitan `jobs`** — from M25, `job_type` values change: `AC Repair` → `A/C Repair`, `Drain Clean` → `drain-cleaning`, etc. Old values persist in historical rows.
- **Cause is in the data:** a price book change dated M25. Drill-down reaches the reason rather than hitting arbitrary dirt.

### P6 — Scale (M31–M36)

| Changes | |
|---|---|
Revenue run-rate | **$5.0M**
Headcount | **→ 17 service, 5 install, 4 CSRs (25 field)**
Locations | **second location opens M32**
Channels | **+ offline $3k/mo** (wraps, mailers)
CSR change | one CSR leaves M33, replacement ramps

**Significant event — E7: renewal cliff**
- **ServiceTitan `memberships`** — the P4 cohort reaches term. Status rows emit `Expired` or `Renewed`. **Renewal rate only ~0.58.** Active-membership count plateaus despite continued selling.
- **Drill-down payoff:** a stock metric that stops growing; cohort view shows why.

**Significant event — E8: second location**
- **ServiceTitan `locations`/`jobs`** — new `business_unit` / location value from M32 only. Any full-period location comparison is asymmetric by construction.

**Significant event — E9: one tech degrades**
- **ServiceTitan** — a named veteran tech's average ticket falls ~30% and callback rate doubles from M33. No external cause. Person-level drill-down is the only route to it.

**Significant event — E10: CSR replacement**
- **CallRail** — booking rate for calls handled by the new CSR is ~0.12 lower for ~8 weeks.

**Significant event — E11: shoulder-season scare**
- A spring month (M34) shows revenue **down ~14% month-over-month** but **up ~7% year-over-year**. Pure seasonality, reframed by the comparison the persona actually reads.

## 4. Seasonality model

Applied as a multiplier on lead volume and job demand, by trade:

| Month | HVAC | Plumbing |
|---|---|---|
Jan | 1.25 | 1.15
Feb | 1.15 | 1.10
Mar | 0.85 | 0.95
Apr | 0.70 | 0.95
May | 0.95 | 1.00
Jun | 1.35 | 1.00
Jul | 1.50 | 1.00
Aug | 1.40 | 1.00
Sep | 0.90 | 0.95
Oct | 0.80 | 0.95
Nov | 0.95 | 1.05
Dec | 1.15 | 1.15

Install demand leads service demand by ~3 weeks (people replace *before* the season).
Plus 2–3 random **freeze/heat spike events** per year: a 3–5 day window at 2–3×
normal volume, with a visible backlog tail afterwards.

## 5. Cross-source consistency rules

Non-negotiable, since violations are what make mock data obviously fake.

1. Every `invoice` references an existing `job`; every `invoice_item` an existing `invoice`.
2. Every `job` references an existing `location`, which references an existing `customer`.
3. Every booked `call` has a `job` whose `scheduled_date` ≥ call timestamp, with a realistic lag drawn from the phase's lag distribution.
4. **Calls link to jobs by phone number + time window, not by key.** No shared id — that join is reconstructive, and deliberately so.
5. GL revenue postings reconcile to invoices **except** by the mechanisms in §6.
6. Payroll employee count matches `technicians` headcount for the period, with names deliberately spelled differently.
7. Timesheet hours per tech per day are plausible (6–11h) and sum sensibly against jobs worked.
8. Membership status history is a valid state machine per agreement — no `Renewed` before `Active`, no row after `Cancelled`.

## 6. The deliberate FSM-vs-QuickBooks gap

Must be generated through real mechanisms, not noise:

| Mechanism | Effect |
|---|---|
Deferred membership revenue | FSM books the sale at point of sale; QuickBooks amortises it monthly
Timing | invoice date vs. payment/posting date straddles month ends
Refunds and credits | negative invoices in FSM; separate credit entries in GL
Sales tax | included in FSM invoice totals, excluded from GL revenue
Install deposits | collected before the job; recognised on completion

Target: QuickBooks revenue within ~3–6% of ServiceTitan revenue monthly, reconciling
exactly when the above are accounted for.

## 7. Mess injection

| Mess | Rule |
|---|---|
Job type naming | three variants, changing at M25 (E6)
Tech name mismatch | `technicians` uses familiar names, `payroll` uses legal names
Unattributed calls | 15–22% of calls, varying by phase
Duplicate customers | ~2% of customers duplicated with spelling variance
Equipment coverage | ~60% of locations have an equipment row
Malformed export | one `jobs.csv` day with a shifted column and a bad date
Double upload | one month's `calls.csv` delivered twice, identical content
Refund invoices | ~1.5% of invoices negative
Missing LSA/marketplace history | **no rows before M7 / M25** — absent, not zero

## 8. Open / to calibrate after Wave 1

- Exact field names and formats land with the format research; this spec's per-source
  rules are written against logical entities and will be bound to real column names.
- Revenue-per-tech figures imply ~$200–270k/tech/year. Plausible for this trade but
  worth a sanity check once generated output can be inspected.
