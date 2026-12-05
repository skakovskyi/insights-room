# Insights Room — Concept Model

**Purpose:** define the concepts and their connections, and verify the model is
internally consistent — no contradictions, no blockers, nothing technically
impossible. Not an implementation plan.

*Earlier drafts (implementation detail, phasing, UI specifics) are in git history.*

---

## 1. Goals the model must satisfy

| # | Goal |
|---|---|
| **G1** | Everything configurable; eventually no **core** dev needed to onboard |
| **G2** | All metrics time-based, each with a defined minimum applicable time scope |
| **G3** | All metrics traceable to where the data came from |
| **G4** | Import is native — its results, health and dashboards included |
| **G5** | AI-assisted configuration of all aspects |
| **G6** | Comprehensive drill-down and filtering by that row data |

## 2. Concepts

### Delivery side

**Connection** — an external origin plus its credentials. One SFTP server, one S3
bucket, one API.

**Dataset** — a named table with a declared schema: columns, types, keys,
nullability. The contract that arriving data is checked against.

> A Dataset has one of two **origins**: *delivered* (data arrives via a Feed) or
> *internal* (produced by the platform itself). The second exists because of G4 —
> see §5.2.

**Feed** — how a delivered Dataset is populated from a Connection: transport,
schedule, file pattern, format, primary key, incremental field, failure policy.
A Dataset may have several Feeds.

**Delivery** — a runtime record of one arrival: state, row counts, rejected rows,
checksum, timings, errors, schema drift noticed. Not configuration.

**Model** — clean data. A declarative transform over Datasets and other Models.
Output is a table; it can itself be the input to further Models or to Metrics.

### Semantic side

**Dimension** — a named axis (Agent, State, Carrier), defined once, with a mapping
to the columns that carry it. Metrics declare which Dimensions they support.

**Metric** — a time-scoped measurement. Six parts:

```
expression            what to compute
time_field            which time expression places it in time   (mandatory)
time_semantics        flow | stock | interval
minimum_grain         the finest meaningful time scope
aggregation_semantics how values combine across time and dimensions
dimensions            which axes it can be sliced by
```

`time_field` is always present and is an expression, not merely a column — e.g.
`coalesce(closed_at, created_at)`. It is what makes "booked revenue" and "closed
revenue" **different metrics** over the same table rather than one metric queried
differently: the same `sum(Total)` over `created_at` vs. `closed_at` places a sale
in different periods, so the choice belongs to the metric's definition, never to the
query.

Its arity follows from `time_semantics`:

| semantics | `time_field` |
|---|---|
| flow | one — when the event happened |
| stock | one — the as-of instant |
| interval | two — start and end |

A Metric reads from a Dataset or Model (**base metric**) or from other Metrics
(**derived metric**).

**MetricState** — the intermediate form of a metric value: `Add`, `Merge`,
`Finalize`. Stored instead of the finished number so values can combine correctly
(`{sales, leads}`, not `89.2%`).

**Bucket** — a cached MetricState for one coordinate:
`(metric, coverage_start, coverage_end, grain, dimension values, source_version)`.
Derived, discardable.

### Presentation side

**View** — a query specification plus a visual form: metrics × dimensions × grain ×
filters × comparison × chart type.

**Dashboard** — an arrangement of Views plus parameters that cascade into them.

### Cross-cutting

**Policy** — who may do what, and which rows they may see.

**Pack** — a versioned bundle of the above, instantiable per customer. Every config
object records which Pack version it came from and whether it's been overridden.

## 3. How they connect

```
Connection ─┬─> Feed ──> Dataset(delivered) ─┐
            │             ↑                  │
            │          Delivery ─────────────┤      (Delivery rows also feed
            │                                │       Dataset(internal) — §5.2)
            └─> Dataset(internal) ───────────┤
                                             ▼
                                          Model ──> Model ...
                                             │
                                  ┌──────────┴──────────┐
                                  ▼                     ▼
                              Dimension             Metric(base) ──> Metric(derived)
                                  │                     │
                                  └─────────┬───────────┘
                                            ▼
                                          View ──> Dashboard

Policy  ──applies to──>  Dashboard, View, Metric, Feed, and rows
Pack    ──contains──>    Dataset, Model, Dimension, Metric, View, Dashboard
Bucket  ──caches──>      Metric at a coordinate
```

One directed graph, no cycles. Everything downstream of a node is invalidated when
that node changes — this single graph serves both config-change impact and cache
invalidation.

## 4. Invariants

These must hold everywhere, or the goals fail.

| # | Invariant | Serves |
|---|---|---|
| **I1** | Every Metric has non-null `time_field`, `time_semantics` and `minimum_grain`, with `time_field` arity matching the semantics | G2 |
| **I2** | Every fact row carries `(delivery_id, source_row_ref)` | G3 |
| **I3** | A Model's every output row derives from identifiable input row(s) | G3 |
| **I4** | Every Bucket is exactly re-derivable from its coordinate | G3, G6 |
| **I5** | No value is served from a Bucket on the drill-down path | G3, G6 |
| **I6** | A Dimension maps both ways: filter → row predicate, row value → filter | G6 |
| **I7** | Rollup across time uses `aggregation_semantics`, never a default sum | G2 |
| **I8** | Buckets are keyed by the effective row filter | G3 + Policy |

### 4.1 Recorded temporal decisions

Settled, and written down here because each was previously implicit.

**D1 — A derived metric's `minimum_grain` is the coarsest of its inputs.** Not
declared independently; derived. `ConversionRate` over a minute-grain `Sales` and an
hour-grain `Leads` has hour grain. Nothing finer is meaningful.

**D2 — Grains are calendar grains, in a deployment-configured timezone.** A day is a
local day, a month is a month. Variable length is fine and needs no special
handling: the ladder nests by calendar containment, not by fixed duration. The one
consequence worth knowing is that calendar-grain buckets belong to the configured
timezone, so changing it invalidates them — which is ordinary invalidation, not a
new mechanism.

**D3 — There are two time axes, and they do different jobs.**

| | Defines |
|---|---|
| **Event time** | a value's coverage interval — when the thing happened |
| **Processing time** | freshness, and when a bucket was computed |

Coverage is always event time. Freshness is always processing time. Late-arriving
data is where they diverge: a bucket's event-time coverage is only complete up to
the Delivery watermark, and processing time says how far behind we are. Both are
already carried in the model (`source_version`, `computed_at`, Delivery watermark);
this just names which is which.

## 5. Consistency analysis

Where concepts pull against each other, and whether the model survives.

### 5.1 Mergeable state vs. traceability — **resolved, with a constraint**

A merged MetricState has discarded its rows. `{sales: 315, leads: 821}` cannot name
the 315 sales, so G3 and caching appear to contradict.

They don't, because Buckets are **derived, not authoritative**. Traceability
resolves by re-deriving from the row layer using the Bucket's own coordinate (I4,
I5). The constraint this imposes: *aggregates must never be the only copy of the
truth* — the row layer is retained, and a Bucket is always reconstructible rather
than merely trusted.

Testable consequence: for additive metrics, `aggregate(drill_rows) ==
bucket.finalize()`.

### 5.2 G4 is circular unless Dataset has two origins — **fixed**

G4 wants import health as ordinary Metrics on ordinary Dashboards. But Metrics read
Datasets, Datasets are populated by Feeds, and Feeds produce the Deliveries we want
to measure. Measuring import health would require importing it.

Fix: **Dataset has an origin — *delivered* or *internal*.** Delivery records form an
internal Dataset materialized from platform state, with no Feed. Import health is
then ordinary Metrics over it: rows imported is a flow, freshness lag is a stock,
failure rate is a ratio with `{failed, total}` state.

Without the two-origin distinction, G4 cannot be expressed. With it, nothing special
is needed.

### 5.3 "Models don't aggregate" was too strong — **fixed**

Earlier drafts forbade aggregation in Models to protect row lineage (I3). That rule
is a **blocker**: collapsing a table of policy events into one row per policy is
legitimate clean-layer work, and it's an aggregation.

The correct rule distinguishes two things:

| Allowed in Models | Not allowed in Models |
|---|---|
| **Collapse to a key** — pick a representative row per key (latest-wins, first-wins, dedupe) | **Compute new aggregate values** — sum, count, average over a group |
| Output row *is* one input row, so `source_row_ref` survives | Output row corresponds to no single input row; lineage breaks |

So: Models may *reduce* rows, not *combine* them. Value aggregation stays in
Metrics, where MetricState handles it. I3 holds, and the blocker is gone.

### 5.4 Derived metrics have no single row set — **definition sharpened**

`ConversionRate = Sales / Leads` draws on two metrics, possibly over two Datasets.
There is no one row set behind its value, so "traceable to where the data came from"
needs a precise reading.

**Drill-down is recursive down the metric dependency graph**, terminating at base
metrics, each of which resolves to a row set. A derived metric's provenance is
therefore a *set* of row sets — one per base metric beneath it, each with its own
coverage and filters.

G3 means "resolvable through the graph to row sets", not "has a row set". That's
consistent and expressible; it just has to be stated, because a drill-down that
assumes one table underneath will not work for derived metrics.

### 5.5 Stock metrics and coarser grains — **consistent, because the two fields are independent**

A stock metric's value describes an instant, not an interval; representing it as
coverage `[T, T + minimum_grain)` is a convention. Rolling a daily customer count up
to a month is then ambiguous — last? average? peak? — and "stock" alone doesn't say.

This is consistent only because `time_semantics` and `aggregation_semantics` are
**separate declared fields**. Semantics says how time is interpreted; aggregation
semantics says how values combine (I7). A stock metric with `LAST` and one with
`AVG` are both well-defined and roll up differently. If the two were collapsed into
one field, the model would break here.

### 5.6 Row filters vs. cache sharing — **resolved by aligning filters to Dimensions**

I8 keys Buckets by the effective row filter. If each member has a distinct filter,
Buckets stop being shared and the cache degrades toward per-user.

Resolution: **where a row filter corresponds to a Dimension, filtering is a slice of
a shared Bucket rather than a separate Bucket.** A metric cached by `day × agent`
serves a member restricted to one agent from the shared bucket set. So the design
rule is that row filters should be expressed over Dimensions wherever possible.

Residual characteristic, not a contradiction: cacheability degrades as row-filter
cardinality rises and as filters diverge from modelled Dimensions. Filters that
can't be expressed dimensionally fall back to computing from rows — slower, still
correct.

### 5.7 Drill-down depth vs. bucket retention — **consistent, with a coupling to name**

Fine-grained Buckets can't be kept forever. But drill-down resolves from the row
layer (I5), not from Buckets. So **drill-down depth is bounded by row retention, not
bucket retention** — two independent retention policies, and the one that limits G6
is the row layer. Worth stating so nobody sets them as if they were the same thing.

### 5.8 G1 vs. a finite primitive set — **consistent via the escape hatch**

If a customer needs a metric shape no primitive expresses, that's core dev, which
contradicts G1-as-absolute.

Consistent because G1 is about *core* dev: a metric defined as raw SQL against a
Dataset is **configuration** — it ships without a release and affects one
deployment. It carries the same declared `time_semantics`, `minimum_grain` and
`aggregation_semantics` as any other metric, so I1 and I7 still hold, and I2/I4
still apply to its rows.

The escape hatch is therefore the pressure valve that makes a finite primitive set
compatible with G1, and its usage is the signal for which primitive to add next.

### 5.9 Interval semantics — mostly avoidable by expansion (open)

Worked through on member months. Two configs for the same measure.

**Without interval — expand the span into daily rows, then it's flow.**

```
model policy_day {
    source  policy
    expand  by_day from EffectiveFrom to EffectiveTo as CoverageDate
    carry   policy_id, member_id, carrier, state, plan
}

metric MemberMonths {
    source       policy_day
    time_field   CoverageDate
    semantics    flow
    grain        day
    value        sum(1.0 / days_in_month(CoverageDate))
    aggregation  SUM
    dimensions   { Member, Carrier, State, Plan }
}
```

Pushing the division down to the day makes the metric purely additive: a day
contributes `1/31` in March, `1/30` in April, and summing any set of days over any
range gives the right answer. No overlap arithmetic anywhere.

**With interval — keep one row per policy, let the engine do overlap.**

```
metric MemberMonths {
    source       policy
    time_field   { start EffectiveFrom, end EffectiveTo }
    semantics    interval
    grain        month
    value        overlap_fraction(bucket)
    aggregation  SUM
    dimensions   { Member, Carrier, State, Plan }
}
```

**Two findings, independent of which is chosen.**

*Models may expand, and expansion is lineage-safe.* §5.3 ruled on reduce vs.
combine but never addressed one row becoming many. Expansion preserves I3 trivially —
each output row has exactly one parent — so the full rule is: **Models may expand
and reduce, but not combine.**

*Interval semantics changes the shape of expression evaluation.* Note that
`value` above references `bucket`. Flow and stock expressions are **row-local** —
a row determines its own contribution, so it can be bucketed once at ingest.
An interval expression is **row × bucket**: the same row yields different values in
different buckets, so it cannot be pre-bucketed and must be evaluated against every
candidate bucket. Interval is therefore not just another enum value; it is a second
evaluation model. (Merging is unaffected — once bucket-relative values exist they are
additive. The bucketing step is the expensive part, not the rollup.)

**Trade.** Expansion converts an engine problem into a Model-layer transform — i.e.
into configuration, which serves G1 — and keeps every metric additive, which
preserves the whole mergeable-state story. Drill-down also improves: the rows behind
"6.55 member months" are the covered days themselves, each tracing to its policy.
Costs: row multiplication (cheap for a columnar engine at these cardinalities), an
expansion grain that must be chosen per case, and re-expansion when a span changes —
which fits the existing delete-by-delivery correction model.

**Where expansion stops working**, and interval would be needed after all:

| Condition | Why |
|---|---|
| Spans much finer than any useful expansion grain | per-second expansion is infeasible |
| Open-ended spans (no end date) | expansion needs a moving horizon, refreshed on a schedule |
| Very high span × grain cardinality | multiplication stops being cheap |

**Open:** whether to support interval at all, or to require expansion and treat it
as the sanctioned pattern. Expansion looks like the better default; the open-ended-span
horizon is the strongest argument for keeping interval.

## 6. Feasibility checks

Points where the concept model could have been technically impossible, and isn't.

**Mergeable state is a native primitive, not something to build.** ClickHouse
`AggregateFunction` columns with `...State()` / `...Merge()` and
`AggregatingMergeTree` implement `Add`/`Merge`/`Finalize` directly, including for
percentiles and approximate distinct counts. This is the main reason to prefer it
over an engine where those states can't be persisted.

**Corrections are delete-by-delivery, not update-by-row.** Columnar engines handle
row mutation badly, and corrections are normal here. Because every row carries
`delivery_id` (I2), re-ingesting a correction means *remove that delivery's rows and
re-insert* — a bulk, partition-aligned operation rather than per-row mutation. This
makes I2 do double duty: it serves G3 *and* makes corrections tractable.

**Invalidation is bounded.** A correction at `2026-09-20 13:42` makes stale exactly
minute `13:42` → hour `13:00` → day `Sep 20` → month `Sep`, plus whatever is
downstream in the graph. A finite, computable set — not a cache flush.

**Approximate aggregates are the one place G3 is weakened.** A distinct count served
from a sketch will not exactly equal `count(distinct)` over the drill-down rows.
Nothing is impossible here, but the model must let each metric declare whether it is
exact or approximate, and the two paths must agree or visibly disagree — never
differ silently.

**Packs need somewhere to live.** Deployments are independent, but a Pack is defined
once and instantiated many times. That implies a registry outside any single
deployment. Not a blocker, but it means Packs cannot be purely per-deployment
configuration.

## 7. Still undefined

1. **Stock metric sourcing.** Do sources deliver true snapshots, or must as-of state
   be reconstructed from change history? Reconstruction makes row provenance (I2, I3)
   materially harder, since the "rows" behind a point-in-time value are derived
   rather than delivered. This affects what Feeds must capture.
2. **Interval semantics.** Partly worked through in §5.9: expansion in the Model
   layer avoids it for the common cases, and the open question is now whether to
   support interval at all or sanction expansion as the pattern. Dimension behaviour
   under interval is still unchecked.
3. **Where the primitive set starts.** The escape hatch (§5.8) makes this
   non-blocking, so it can be decided from real cases rather than up front.
4. **Pack upgrade semantics.** Provenance is in the model; what happens when an
   upgraded Pack object conflicts with a local override isn't defined.
