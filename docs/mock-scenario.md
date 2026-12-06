# Mock Business Scenario

The mock business has a **history**, not just a data volume. Generation is driven by
phases, each with its own parameters, so the data is internally causal: headcount
drives capacity, capacity drives booked jobs, channels drive lead volume, and each
change has consequences visible downstream with realistic lag.

This is what makes drill-down meaningful in the demo. A number that moves has a
*cause* that exists in the data, rather than being noise.

> Numbers below are proposals to react to, not researched figures.

---

## The arc

Three years, ending ~3 days before run date. Roughly **$2.4M → $5M**, 12 → 25 field
techs. **Growth arc confirmed.**

A doubling over three years is ambitious but very believable in this trade, and it
leaves room for structural change without being a fairy tale.

| Phase | Span | What changes | Question it creates |
|---|---|---|---|
| **P1 — Baseline** | months 1–6 | 8 service + 4 install techs, 3 CSRs. Google Ads + word of mouth only. No membership programme | establishes the "before" |
| **P2 — Add LSA** | months 7–12 | Local Services Ads switched on. Lead volume jumps; cost per lead starts low and climbs | **"You're paying for leads you can't service."** Booking lag grows, calls go unbooked for lack of availability — demand outran capacity |
| **P3 — Hire 5** | months 13–18 | +5 service techs (→17). Capacity catches up | **New-hire productivity dip:** ramping techs have lower average ticket and higher callback rate for ~4 months. Classic coaching metric, visible only by tech × tenure |
| **P4 — Membership push** | months 19–24 | Agreement programme launched properly; attach rate on service calls climbs | Recurring revenue line appears. Creates the cohort that comes due in P6 |
| **P5 — Costs and a bad channel** | months 25–30 | Supplier price increase; Angi marketplace added | **Install margin erodes** without volume changing. And marketplace leads are cheap but convert poorly — **cost per lead looks great while cost per booked job is terrible.** Directly argues the offer |
| **P6 — Scale** | months 31–36 | → 25 techs, second location, offline marketing (wraps, mailers) starts. Agreement renewals come due | **Renewal rate is mediocre** — retention problem surfaces. Plus a shoulder-season month that looks bad month-over-month but is **up year-over-year**, and one tech whose performance degrades |

Each phase boundary is a discontinuity the data can explain. That's the demo
structure.

## Structural changes — deliberately chosen to stress the platform

These aren't decoration; each is a condition that breaks naive dashboards and that
the concept model should handle cleanly.

| Change | Why it's hard |
|---|---|
| **A channel starts mid-history** (LSA in P2, Angi in P5) | the source has **no rows at all** before that date. "No data" vs. "zero" is a real distinction, and ratios over it divide by nothing |
| **Second location appears in P6** | a dimension value that exists for only the last 8 months. Any location comparison spanning the full period is asymmetric |
| **Techs join and leave** | the tech dimension has entries with partial coverage. "Revenue per tech" over 3 years must handle someone who worked 8 months of it |
| **Job types renamed at a phase boundary** | the "AC Repair" / "A/C repair" / "ac-repair" mess, but with a *cause* — someone edited the price book. Drill-down can reach the reason, which is far better than arbitrary dirt |
| **Price book change in P5** | margin moves with no volume change. Only explicable by joining to cost |
| **A CSR leaves and is replaced** | booking-rate discontinuity attributable to a person, not a channel |

The first one is the most valuable: a source that genuinely doesn't exist before a
date is the commonest real-world condition that makes dashboards lie.

## Generation design this implies

```
phase config  ×  seasonal modulation  ×  seeded noise  →  source files
```

- **Phase config is declarative** — headcount, active channels, spend levels, average
  tickets, booking rates, attach rates, cost bases. One block per phase.
- **Some parameters step at boundaries** (headcount, channels), **some ramp**
  (new-tech productivity over ~4 months), **some are continuous** (seasonal
  multipliers).
- **Seasonality on top:** HVAC peaks Jun–Aug and Dec–Feb with dead shoulders;
  plumbing much flatter with a winter freeze bump. The blended line is only
  explicable when split by trade — itself a small demo moment. Note this seasonality
  lives *in the generated job data*, so it's visible without any weather source:
  year-over-year comparison carries it.
- **Seeded RNG**, so the data is identical every run and the presentation can be
  rehearsed.
- **Dates relative to run date**, so the demo never goes stale and can be regenerated
  months from now.
- **Entity consistency across sources** is the hard part: the same job must appear in
  `jobs.csv`, `invoices.csv`, `invoice_items.csv`, and roll into `gl_transactions.csv`
  — and the call that booked it must exist in `calls.csv` with a plausible lag.

That last point argues for generating in dependency order from a single in-memory
model of the business, rather than writing each file independently.

## Open decisions

1. **The arc's shape** — is 12→25 techs and $2.4M→$5M right, or should the mock be
   closer to flat so it mirrors a steady prospect?
2. **Phase count** — six phases of six months each is tidy. Fewer, longer phases
   would be calmer; more would be busier than one demo can use.
3. **Which findings make the presentation** — six planted findings is more than a
   demo can land. Probably pick two or three as beats and let the rest be texture
   a curious prospect can discover.
4. **Scope note:** everything here is **Stage 1** (`meta-plan.md` §0) plus the
   drill-down slice of Stage 2. No external factors, so the P6 down month is
   explained year-over-year from the data itself rather than by degree days — which
   is the comparison this persona reads by anyway.
