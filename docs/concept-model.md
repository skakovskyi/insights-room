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

> **All data is timed.** Every Dataset declares how its rows are bound to time:
>
> ```
> time_binding   event | state      what a row asserts
> time_field     which column carries it
> time_grain     the precision the source actually knows
> ```
>
> An **event** row says *this happened at T*. A **state** row says *this was true
> as of T*. `time_grain` exists because sources differ in precision: one sale feed
> gives hour and minute, another only knows the date. It is a property of the data,
> not of any metric over it.
>
> **There is no interval data.** An interval is already an aggregation result — a
> span over which something was accumulated. Intervals belong to metrics (§5.9),
> never to rows.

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
time_semantics        flow | stock
minimum_grain         the finest meaningful time scope
aggregation_semantics how values combine across time and dimensions
dimensions            which axes it can be sliced by
```

**Every metric is evaluated over a requested interval.** `time_semantics` says how
it reads time within that interval: **flow** aggregates rows whose time falls inside
it; **stock** evaluates state as of its end. An expression may reference the
evaluation interval's bounds (`as_of`, `from`, `to`), which is what lets a metric
compute *with* time rather than merely be placed in it (§5.9).

Event data supports both — revenue during a period is a flow over sales events;
cumulative revenue as of T is a stock over the same rows. State data likewise:
policies in force at T is a stock, policies added during a period is a flow derived
by diffing snapshots. So `time_binding` constrains what is natural, not what is
possible.

`time_field` is always present and is an expression, not merely a column — e.g.
`coalesce(closed_at, created_at)`. It is what makes "booked revenue" and "closed
revenue" **different metrics** over the same table rather than one metric queried
differently: the same `sum(Total)` over `created_at` vs. `closed_at` places a sale
in different periods, so the choice belongs to the metric's definition, never to the
query.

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
| **I1** | Every Metric has non-null `time_field`, `time_semantics` and `minimum_grain` | G2 |
| **I1b** | Every Dataset declares `time_binding`, `time_field` and `time_grain` | G2 |
| **I1c** | A Metric's `minimum_grain` is no finer than the `time_grain` of its sources | G2 |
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

### 5.9 Metrics that compute with time

Earlier drafts had `interval` as a third `time_semantics` value, for things that
"span time" — a policy in force, an agent logged in. That was wrong, and the
correction simplifies the model rather than complicating it.

**There is no interval data.** A policy with effective dates is ordinary **state**
data; the span is not in the row, it is something a *metric* derives from two
fields. An interval is already an aggregation result — the thing a metric is
evaluated over — so intervals belong to metrics and never to rows.

So a measure like member months is not a special temporal kind. It is an ordinary
stock metric whose **expression computes with time** instead of with an amount
column, clipped to the evaluation interval. `sum(Total)` reads the Total field;
member months reads the time fields. Same machinery.

Two things follow. **Rollup still merges additively** — clip at `minimum_grain`,
then merge, exactly as for any other metric. And **the expansion-vs-engine question
dissolves**: materialising one row per covered day in a Model and letting the engine
evaluate per base-grain bucket are the same operation, differing only in where it is
materialised. There is no architectural fork, and one evaluation model, not two.

#### The same measure over three source shapes

Which definition applies depends entirely on what the customer's data gives us.

**(a) Policy lifecycle events**

```
dataset policy_event {
    time_binding  event
    time_field    OccurredAt
    time_grain    day
    columns       { policy_id, member_id, event_type, OccurredAt }
}

metric MemberMonths {
    source       policy_event
    time_field   OccurredAt
    semantics    stock
    grain        day
    value        months_between(
                     first(OccurredAt where event_type = 'Effective'),
                     coalesce(first(OccurredAt where event_type = 'Terminated'), as_of)
                 ) per policy_id
    aggregation  SUM
    dimensions   { Member, Carrier, State, Plan }
}
```

**(b) Policy state carrying both dates**

```
dataset policy {
    time_binding  state
    time_field    AsOfDate
    time_grain    day
    columns       { policy_id, member_id, EffectiveFrom, EffectiveTo, ... }
}

metric MemberMonths {
    source       policy
    time_field   AsOfDate
    semantics    stock
    grain        day
    value        months_between(EffectiveFrom, coalesce(EffectiveTo, as_of))
    aggregation  SUM
    dimensions   { Member, Carrier, State, Plan }
}
```

**(c) Effective date plus status history**

```
metric MemberMonths {
    source       policy_status
    time_field   ChangedAt
    semantics    stock
    grain        day
    value        months_between(
                     EffectiveDate,
                     coalesce(first(ChangedAt where Status != 'Active'), as_of)
                 ) per policy_id
    aggregation  SUM
    dimensions   { Member, Carrier, State, Plan }
}
```

`as_of` comes from the evaluation interval, which is why the same config gives a
smaller value a month ago with no special handling: the metric is as-of by
construction.

#### What this demonstrates, and one structural consequence

All three carry the same name, semantics, grain, aggregation and dimensions, and
differ only in `expression` and `source`. That is G1 made concrete: variance in a
customer's data model is absorbed by metric configuration, not by core code.

The consequence worth recording: **a Pack's Views and Dashboards depend on a
metric's name, dimensions, semantics and aggregation — not on its expression.** So a
Metric is effectively an *interface* with a per-deployment implementation, and the
same standard dashboard works across customers whose source data is shaped
differently. This is what makes Packs viable at all; without it, every customer's
data shape would fork the dashboards too.

What this requires of the expression language: time arithmetic, access to the
evaluation interval's bounds (`as_of`, `from`, `to`), and first/last-within-group.
A real cost, but confined to the expression language rather than becoming a second
path through the engine.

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
2. **Expression language scope.** §5.9 settles the temporal model but pushes a
   requirement onto expressions: time arithmetic, evaluation-interval bounds, and
   first/last-within-group. How far that language goes before it stops being
   configuration and becomes a programming language is undecided, and it is the same
   pressure §5.8 describes from the other direction.
3. **Where the primitive set starts.** The escape hatch (§5.8) makes this
   non-blocking, so it can be decided from real cases rather than up front.
4. **Pack upgrade semantics.** Provenance is in the model; what happens when an
   upgraded Pack object conflicts with a local override isn't defined.
5. **The metric contract is not validated.** §5.9 establishes that Views and
   Dashboards bind only to a metric's name, dimensions, semantics, grain and
   aggregation, while `source` and `expression` vary per deployment — which is what
   lets one Pack dashboard work across customers with differently shaped data.

   What's missing is enforcement. If a deployment's `MemberMonths` exposes
   `Carrier` but not `Plan`, every Pack dashboard slicing by Plan is broken, and
   nothing currently catches it. The rule to define: a metric's declared contract is
   checked at config-apply time, so a mismatch fails the apply with a clear message
   rather than surfacing as a query error in front of a customer.

   Also pending: restate that part of §5.9 as a same/different table rather than the
   word "interface", which didn't communicate.
