# Insights Room — Architecture One-Pager

**Status:** draft 3 · **Date:** 2026-11-22
*Draft 3 recasts configurability as an economic goal, not an absolute one. See §13.*

## 1. What it is

A configuration-driven analytics platform with three sides:

```
RAW DATA        →  what happened
METRICS         →  what it means
PRESENTATION    →  how humans want to see it
```

Each layer knows as little as possible about the implementation of the one below,
and each is driven by configuration rather than code *to the extent that pays*.

**Configurability here is an economic goal, not an absolute constraint.** This
platform exists to deliver a service engagement, so we own the code and can change
it. Early on that is often the right move. What degrades over time is the *cost* of
doing so — as customer count grows, as the operator stops being the only person who
touches the system, and as a code change starts meaning a deploy across several
customers. So the objective to optimise is not "zero code changes" but:

> **the marginal cost of onboarding customer N+1.**

That reframing decides what gets a real config surface first (§2.1).

Two things are the actual product:

1. **The metadata/dependency graph.** ClickHouse, ingest workers, schedulers and
   charts are execution components arranged around it.
2. **The temporal metric model** (§3). It is what makes automatic rollups,
   caching, and correct invalidation possible rather than hand-built.

## 2. Deployment context

- **Single-tenant, self-hosted per customer**, operated by us.
- `workspace_id` on every config object and fact table from day one, even with one
  workspace. Multi-tenant later = enable isolation + a router, not a migration.

### 2.1 What must be configurable, and when

Two things get conflated and shouldn't: the **engine architecture** and the
**authoring surface**. They have opposite urgency.

- **Engine architecture is expensive to retrofit.** The temporal model, mergeable
  state, and the bucket/invalidation design (§3, §7) have to be right early —
  changing the state model later means rebuilding every cached bucket and every
  metric built on it. Non-negotiable up front.
- **Authoring surfaces are cheap to add later.** A DSL and UI for a given object
  type can arrive whenever that object's per-customer variance justifies it. Until
  then, defining it in typed code against the right engine abstractions is fine.

Which gets a surface first follows from per-customer variance:

| Layer | Variance across customers | Config surface |
|---|---|---|
| Connections, Feeds, Datasets | **Highest** — every client sends files differently: different transports, layouts, column names, encodings | First. This is the onboarding cost. |
| Models (clean/conform) | **High** — mapping each client's shape onto the canonical model | First, with Datasets |
| Metrics | **Low** — "conversion rate", "revenue per qualified lead", "agent utilisation" are largely the same across similar customers. This is product IP, not per-customer config | Engine early, authoring surface later |
| Dashboards | **Medium** — a standard set plus a few bespoke asks | After Presentation exists |

So: get the metric *engine* right immediately, but don't gold-plate metric
*authoring* early. Put the first real config surface on ingest and mapping, because
that is where the per-customer work actually is.

## 3. The temporal metric model

This is the heart. Get it right before building anything else.

### 3.1 A metric is five things, not one

```
Metric = Expression
       + TimeSemantics
       + MinimumGrain
       + AggregationSemantics
       + Dimensions
```

Time grain is part of the **metric definition**, not a property of the query.

### 3.2 Values cover intervals; they are not stamped at instants

A metric value describes `[start, end)` — not "September 24". Every result is:

```
MetricResult { metric, coverage_start, coverage_end, grain, dimensions, value }
```

Querying then becomes: take all atomic intervals overlapping the requested range,
group into buckets of the requested grain, aggregate.

### 3.3 Three time semantics, declared explicitly

| Semantics | Means | Example | Rolls up by |
|---|---|---|---|
| **Flow** | happened *during* `[T1,T2)` | Revenue, Calls, Leads | summing |
| **Stock** | state *at* `T` | Active customers, Cash balance, Headcount | `LAST`/`AVG`/`MIN`/`MAX` — **never** summing |
| **Interval** | the thing itself spans time | Agent logged in `[10:15, 12:42)` | overlap with each bucket |

Conflating flow and stock is the classic way these systems produce confidently
wrong numbers. Declaring it per metric makes the engine refuse the wrong rollup.

### 3.4 Mergeable aggregation state — the load-bearing idea

**Never cache the final value. Cache the intermediate state.**

```
MetricState<T>
    Add(rawRecord)
    Merge(other) → MetricState<T>
    Finalize()   → value
```

Because: Monday is 1/2 = 50%, Tuesday is 90/100 = 90%, and the two-day conversion
rate is 91/102 = 89.2% — not 70%. You cannot average averages or sum ratios.

```
ConversionRate      state = { sales, leads }            finalize = sales / leads
AverageCallDuration state = { sum_duration, count }     finalize = sum / count
Revenue             state = { sum }                     finalize = sum
```

Declared aggregation semantics: `SUM`, `COUNT`, `DISTINCT`, `WEIGHTED_AVERAGE`,
`MIN`, `MAX`, `FIRST`, `LAST`, `PERCENTILE`, `MERGEABLE_STATE`, `NON_AGGREGATABLE`.

`NON_AGGREGATABLE` is a feature: the engine **refuses** a query that would roll it
up, rather than silently returning a wrong number.

**The primitive set** — governed, not frozen. Adding a primitive is a code change,
and that is allowed; it should just be a deliberate, reviewed one rather than a
reflex. Starting set: `sum`, `count`, `conditional count`, `distinct-count`,
`average`, `weighted average`, `min`, `max`, `percentile`, `first`, `last`,
`duration`, `ratio`.

Don't try to get this list right up front — it converges empirically from real
engagements. Which means the **escape hatch is a design feature, not a leak**: let a
metric be defined as raw SQL against a Dataset, but make it a *first-class, labelled,
tracked* object rather than an informal bypass. Then it earns its keep twice over:

1. It unblocks a customer commitment today without waiting on a release.
2. It tells you which primitives to build. Fourteen raw-SQL metrics where nine are
   the same shape is a specification for the next primitive. Track the ratio of
   raw-SQL to declarative metrics as a product health metric — rising means the
   primitive set is falling behind; falling means configuration is winning.

An escape-hatch metric declares its own aggregation semantics, or defaults to
`NON_AGGREGATABLE` so it can never be silently rolled up wrongly.

Once the primitives exist, essentially every business metric is configuration:

```
Qualified Leads = COUNT(Leads) where Age >= 65 AND State IN (...) AND Status != Duplicate
Revenue per Qualified Lead = Revenue / QualifiedLeads
```

## 4. Data engine

| Concern | Store |
|---|---|
| Config, users, policies, delivery tracking, lineage, audit | **PostgreSQL** (system of record) |
| Raw facts, metric states, cached buckets | **ClickHouse** (computational engine) |
| Local dev, CI, compiler test fixtures | **DuckDB** (embedded) |

**Why ClickHouse and not DuckDB** (reversing draft 1): ClickHouse has a native
primitive that is almost exactly `MetricState` — `AggregateFunction` columns with
`...State()` / `...Merge()` and `AggregatingMergeTree`. You can persist
`{sum, count}` or an HLL/t-digest sketch and merge minute → hour → day without
losing correctness. DuckDB can fake additive and ratio states with struct columns,
but has no persistable state for approximate distinct-counts or percentiles — both
of which are in our primitive set.

**Be honest about the cost:** choosing ClickHouse for its state machinery means
*coupling* to it. The `State`/`Merge` function naming is dialect-specific, so the
"swap in any warehouse behind an adapter" idea from draft 1 largely goes away. That
is a deliberate trade, not a free win. Keep a `QueryEngine` seam anyway so the
compiler is testable against DuckDB, but don't pretend the swap is cheap.

Rejected: **TimescaleDB** (continuous aggregates are closer to a finished product
and handle corrections better, but we're building our own semantics and want the
lower-level substrate); **Druid** (philosophically validates the model — every row
has a timestamp — but imposes its own analytics architecture); **Pinot** (not as a
foundation, but its Star-Tree index is worth studying for §7's cache planner).

## 5. Config object model

Nine config types. Each versioned, each referencing the ones above it.

**Delivery layer**
1. **Connection** — an external system + credentials (an SFTP server, S3 bucket, HubSpot).
2. **Dataset** — a logical table with a declared schema: columns, types, keys,
   nullability, expected freshness. The contract deliveries are validated against.
3. **Feed** — how a Dataset's data arrives from a Connection: transport, schedule,
   primary key, incremental field, file pattern/format, field mapping, light
   transforms, on-failure policy (retry *n*, notify whom).
4. **Model** — "clean" data. A declarative transform over Datasets and other
   Models: select/rename/cast, filter, dedupe, join, derive, plus typed quality
   assertions (`not_null`, `unique`, `accepted_values`, `relationship`). Assertions
   fail loudly and block downstream.

**Semantic layer**
5. **Dimension** — defined **once** (Agent, State, Carrier, Campaign) with its key,
   label and how it resolves against Datasets/Models. Metrics declare which
   Dimensions they support. This is what powers "configure once" and lets the UI
   *prevent* an invalid filter instead of generating a broken query.
6. **Metric** — per §3.

**Presentation**
7. **View** — a saved query spec + visual: metrics × dimensions × grain × filters ×
   compare × chart type. Reusable and embeddable.
8. **Dashboard** — a layout of **widgets** (each a placed View with size, position
   and local overrides) plus global parameters that cascade into the Views' filters.

**Cross-cutting**
9. **Policy** — access control (§9).
10. **Pack** — a versioned, instantiable bundle of Datasets, Models, Dimensions,
    Metrics and Dashboards: the standard analytics offering, shipped as a unit and
    instantiated per customer. The direct answer to "marginal cost of customer N+1".

    This has one consequence worth designing in now rather than retrofitting:
    **every config object carries provenance** — which Pack and which Pack version
    it came from, and whether it has been locally overridden. That is what makes a
    Pack *upgradeable*: when the standard metric set improves, existing customers
    can take the new version without clobbering their bespoke changes, and you can
    answer "which customers are still on Pack v2, and what did they override?"
    Retrofitting provenance onto objects that already exist in six customer
    deployments is miserable; adding the field now is nearly free.

> *Deviation worth flagging:* the source conversation listed Widget as its own layer
> between View and Dashboard. Keeping it as a structure *inside* Dashboard layout
> loses nothing and removes an indirection. A View is the reusable thing; a widget is
> "this View, here, this big, with these overrides".

**Runtime records, not config:** `Delivery` (one tracked arrival), `MetricBucket`
(cached state + coverage + watermark), `Invalidation` (queue entry).

### Authoring format

DSL and UI **compile to the same internal model** — the UI is a visual editor for
it. The canonical stored form is structured JSON in Postgres; YAML is the human/Git
surface. The DSL text is *never* the source of truth, which is what gives us UI
editing, API editing, versioning, diffing and validation for free.

```
metric Revenue {
    source       Orders
    time         CreatedAt
    semantics    flow
    grain        minute
    value        sum(Total)
    dimensions   { Agent, State, Carrier }
}

metric ConversionRate {
    sales = metric Sales
    leads = metric Leads
    value sales / leads
    aggregate { preserve sales, leads; merge sum }
}
```

**DSL design principle: describe business meaning, never how to query.**
`GROUP BY Agent / SUM(Total)` is the wrong direction; `value sum(Total) /
dimension Agent` is right. The engine owns SQL generation, grain selection,
materialization and caching — which is exactly what lets a metric switch from raw
scan to cached daily state with *no change to its definition*.

## 6. The compiler and the two planners

```
UI / DSL  →  canonical JSON  →  validate  →  resolve (refs, types, dimension
          compatibility)  →  typed AST  →  dependency graph
                                              ├─→ config planner   (impact)
                                              └─→ query + cache planner (coverage)
                                                        ↓
                                              ClickHouse SQL
```

One dependency graph serves both planners.

- **Config planner — plan-before-apply, always.** Any change (UI, Git, or AI)
  renders a diff *and* an impact plan — "changes 3 Models, invalidates 2 Metrics,
  affects 1 Dashboard" — before anything runs.
- **Query + cache planner** — §7.

The whole query language is small:

```
metric + interval + grain + dimensions + filters [+ compare]
```

## 7. Rollup, cache, and invalidation

Each metric's declared minimum grain is the base of a rollup ladder:

```
raw facts → atomic metric states → minute → hour → day → month
```

The planner answers: *what is the cheapest set of cached intervals that covers the
requested range?* A query for `Sep 1 00:00 → Sep 24 18:07` composes 23 daily
buckets + 18 hourly + 7 minute buckets and never touches raw facts.

**Invalidation is a temporal subtree, not a cache flush.** A corrected sale at
`2026-09-20 13:42` makes stale exactly: minute `13:42` → hour `13:00` → day `Sep 20`
→ month `Sep`. Buckets carry `source_version` and `computed_at`; stale parents
rebuild lazily from an `Invalidation { metric, from, to, dimensions? }` queue.

This is also why we **don't** lean on ClickHouse incremental materialized views:
they are insert triggers, so mutations and deletes don't propagate. Our semantic
layer understands the dependencies better than the database does — corrections and
re-ingests are normal here, not exceptional.

**Deliberate scope limit.** Start with a *fixed* ladder per metric, materialized
eagerly, and a planner that only chooses among those levels. The elegant versions —
dynamically deciding raw-vs-rollup per query, and auto-promoting
frequently-requested dimensional slices into caches — are where this kind of project
dies. Don't precompute `agent × carrier × state × campaign × product`; that's
combinatorial. Defer automatic promotion until the fixed ladder is correct and
boring.

## 8. Lineage and freshness

The graph already knows `Connection → Dataset → Model → Metric → View → Dashboard`.
Per Delivery we record: last successful / last attempted, rows imported, rows
changed, watermark, duration, errors, **schema changes detected**, freshness.

So instead of `ETL job #382 failed`, the platform says:

> **Salesforce data hasn't refreshed since 8:00 AM. Revenue, Sales, Conversion Rate
> and 4 dashboards may contain stale data.**

and every dashboard can state *Revenue data is current through 8:45 PM*, because the
metric engine knows the freshness of every dependency beneath it.

## 9. Access control

Three independent axes, all expressed as Policy config:

- **Operational grants** — verbs on object *types*: `dataset:create`, `feed:run`,
  `model:edit`, `metric:publish`, `delivery:requeue`. "Who may operate the platform."
- **Resource grants** — verbs on object *instances*: `dashboard:sales_weekly → read`.
  Groups and inheritance (a dashboard grant implies read on its Views/Metrics unless
  explicitly denied).
- **Data grants** — row filters and column masks bound to user attributes
  (`rows where region = :user.region`, `mask salary`). Enforced by the **compiler
  injecting predicates into generated SQL** — never by the UI, never optional.

Deny beats allow. Every resolution is logged. Note: cached buckets must be keyed so
that a row-filtered user can never be served a bucket computed without their filter.

## 10. AI integration

The AI is a **config author**, not a chat sidebar.

- It receives the **JSON Schema of every config type**, generated from the same
  definitions the server validates with, plus the live catalog.
- Tools: `catalog.search` (datasets, columns, dimensions, metrics),
  `config.validate`, `config.plan` (dry-run impact), `query.sample` (profile real
  data), `sql.explain`.
- Config schemas are handed over as **strict tool schemas**
  (`strict: true`, `additionalProperties: false`, explicit `required`) so the
  model's proposed config is schema-valid *by construction*, not by retry.
- It **proposes a config diff**. It never writes to the store. The diff goes through
  the identical validate → plan → apply path as a human edit, with the same review
  screen.
- Its permissions are the invoking user's, intersected. It cannot author a Policy
  granting more than that user holds.

Because config is declarative and validated, a wrong AI suggestion is a **rejected
diff, not a corrupted warehouse**. That property is the main reason the config-first
design pays for itself.

## 11. UI surfaces

- **Catalog** — Datasets/Models/Metrics/Dimensions with the lineage graph and freshness.
- **Deliveries** — what arrived, what failed, why, requeue, schema-change alerts.
  The most underrated screen in the product; build it early.
- **Config editor** — dual-mode: typed forms per object, and a schema-aware YAML
  editor. Same object, live generated-SQL preview.
- **Dashboard builder** — place Views, bind global parameters. Dimension
  compatibility is enforced here: if Revenue has no Campaign dimension, the filter
  isn't offered.
- **Admin** — users, groups, policies, with "explain access" (*why can this person
  see this row?*).
- **AI panel** — in every surface, context-aware, always outputs a reviewable diff.

## 12. Phasing

Ordered by what makes the *next* customer cheaper, with the one exception that
engine architecture has to lead because it cannot be retrofitted.

| Phase | Ships |
|---|---|
| **0 — Spine** | Canonical config schema, Postgres metadata, ClickHouse wiring. One vertical slice: CSV → Dataset → Model → Metric (flow, SUM) → View. YAML only, no cache, no UI. |
| **1 — Metric engine** | Flow/stock/interval semantics, minimum grain, `MetricState` Add/Merge/Finalize, coverage-interval execution, `NON_AGGREGATABLE` refusal. **Engine, not authoring** — metrics can be defined in typed code at this stage, as long as they sit on the right abstractions. |
| **2 — Ingest as configuration** | Connections, Feeds (SFTP/S3/upload/HTTP), Datasets, Models, Delivery tracking, watermarks, retries, quarantine, quality assertions, schema-change detection. Deliveries UI. Freshness propagation. **The first real config surface, because this is where per-customer variance lives.** |
| **3 — Rollup & cache** | MetricBucket store, fixed rollup ladder, cheapest-coverage planner, temporal-subtree invalidation queue, lazy rebuild. |
| **4 — Presentation** | Dimensions as shared objects, Views, Dashboards, global parameters, compare, dashboard builder, compatibility validation. |
| **5 — Packs & onboarding** | Pack definition, instantiation, provenance and override/upgrade semantics. Metric authoring surface (DSL + UI). Narrow AI: infer a Dataset from a sample file and propose the Model that conforms it to the canonical shape. **The phase that actually bends the onboarding-cost curve.** |
| **6 — Access** | Three-axis policy, cache keying under row filters, explain-access, audit log. Moves earlier if dashboards are client-facing. |
| **7 — Broad AI** | Schema export for all object types, full tool surface, diff-proposal loop, AI panel everywhere. |
| **8 — Hardening** | Git-backed config sync, selective dimensional materialization, multi-tenant switch-on. |

**On AI timing.** Broad config authoring stays late: it is only as good as the
schema and catalog it's given, and both churn heavily in year one. But the *narrow*
case — hand it a new client's messy CSV, get back a proposed Dataset plus the Model
that maps their columns onto the canonical shape — is a much smaller, much more
stable problem, and it attacks onboarding cost directly. That piece can be pulled
forward into phase 2 cheaply, and probably should be if onboarding is the bottleneck
in practice.

## 13. Revision history

### Draft 2 → draft 3

The platform supports a **service engagement**, so code changes are available and
merely increasingly undesirable — not forbidden. Draft 2 had treated "no code
changes" as a hard constraint and over-rotated on it. Consequences:

| Draft 2 | Draft 3 | Why |
|---|---|---|
| Configurability as an absolute goal | **An economic goal: minimise marginal cost of customer N+1** (§1) | Decides *what* to make configurable *when*, instead of making everything configurable at once |
| Primitive set **closed**; raw-SQL escape hatch treated as a wedge to resist | **Governed, not frozen**; escape hatch is a tracked first-class object (§3.4) | The list converges empirically; escape-hatch usage is the specification for the next primitive |
| Engine and authoring surface implicitly built together | **Split by urgency** (§2.1) — engine early because it can't be retrofitted, authoring surfaces when variance justifies them | Metrics are low-variance product IP; ingest is high-variance per-customer work |
| Phase 1 = temporal core as "the heart, get it right before anything else" | Phase 1 = metric **engine**; first real config surface goes on **ingest** (phase 2) | Per-customer variance lives in ingest, not metric definitions |
| 9 config types | **10** — adds **Pack**, plus provenance on every object (§5) | The actual lever on onboarding cost; provenance is cheap now, miserable to retrofit |
| AI as one late phase | **Split**: narrow schema-mapping AI early, broad config authoring late | Mapping a client's CSV onto the canonical model is a small stable problem with immediate payoff |

### Draft 1 → draft 2

| Draft 1 | Draft 2 | Why |
|---|---|---|
| DuckDB as the analytical engine | **ClickHouse**; DuckDB demoted to dev/CI | Native `AggregateFunction`/`State`/`Merge` is a structural match for mergeable metric state, including percentiles and distinct-counts |
| Metric = measure + grain + dimensions + filters | **Metric = expression + time semantics + minimum grain + aggregation semantics + dimensions** | Flow/stock/interval and mergeable state are what make rollups correct |
| No rollup/cache layer (deferred to "phase 5 incremental materialization") | **Core, phase 3**, with temporal-subtree invalidation | It's the main payoff of the temporal model, not an optimization |
| No Dimension object | **Dimension is first-class** | "Configure once"; enables UI validation of filters |
| 7 config types + Policy | **9 config types** (Connection/Dataset split; Dimension added) | Credentials separate from schema; dimensions shared |
| Recommended **TypeScript** end-to-end | **C# backend + TypeScript/React UI** | See below |

**On the stack reversal.** I argued for TS mainly on two grounds: one Zod schema
serving server validation + UI types + LLM JSON Schema, and a stronger LLM SDK
ecosystem. The second argument was weaker than I made it sound — there is an
official Anthropic .NET SDK with tool use, a tool runner and structured outputs; its
tools take raw JSON Schema, which is exactly what we'd generate from the config
types anyway. Meanwhile the design moved toward a typed-AST compiler, a query/cache
planner, and long-running rollup, backfill and invalidation workers — all of which
suit sealed records, exhaustive pattern matching, real threads and Channels. Add the
existing .NET fluency, which was the deciding factor I named in draft 1, and C# wins.

ClickHouse access: `ClickHouse.Driver` + Dapper, with our own SQL generation. Not
EF Core — the engine's whole job is emitting dialect-specific analytical SQL, so an
ORM abstraction is in the way. EF Core is fine for the Postgres metadata side.

**Residual cost, stated plainly:** the config schema now needs a generation
pipeline — C# types → JSON Schema (for the LLM and UI validation) → TS types (for
the UI). That is real, and it sits on the most-churned part of the codebase. Mitigate
with a CI check that fails when generated artifacts drift from source.

## 14. Open decisions and risks

1. **Inner-platform risk, in its real form.** The failure mode is not "someone adds
   an escape hatch" — escape hatches are sanctioned here (§3.4). It's the config
   language accreting conditionals, variables and control flow until it is a bad
   programming language that only you can read. The defence is the *shape* of the
   DSL, not its completeness: it describes business meaning, never how to query.
   When a request genuinely needs branching logic, that is a signal for a new
   primitive or a code change — both legitimate — not for a `when/then/else` block
   in the config schema.
2. **The opposite risk, now live.** With code changes sanctioned, the pull is toward
   solving each customer in code because it's faster this week. That is correct
   early and corrosive by customer four. The raw-SQL-to-declarative ratio and the
   per-customer onboarding hours are the two numbers that tell you when you've
   crossed over; neither is worth guessing at in advance, but both are worth
   instrumenting from the first engagement.
3. **Dimensional cache explosion.** Deferred per §7, but needs a real answer before
   phase 8. Study Pinot's Star-Tree.
4. Config storage: DB-only, or Git-backed with a DB cache? (Leaning DB-first, Git in phase 8.)
5. Stock-metric sourcing: do we get true snapshots from sources, or derive
   as-of state from change history? Changes what Feeds must capture.
6. Expected data volume and correction frequency — both drive how aggressive the
   rollup ladder should be.
7. **Who actually reads the dashboards** — your analysts, or the customer's staff
   logging in? Client-facing moves access control (§9) and per-customer branding
   much earlier and raises the UI polish bar; internal-only lets both wait. This is
   the open question with the largest effect on ordering.
8. Chart rendering library.
