# Insights Room — Architecture One-Pager

**Status:** draft · **Date:** 2026-09-22

## 1. What it is

A configuration-driven analytics platform. Every capability — what data exists,
how it arrives, how it gets cleaned, what is measured, how it is shown, and who
may see it — is a **versioned object in one declarative config language**. The
runtime is a compiler and scheduler over that config. The UI and the AI are both
just *editors of the same config*.

The core bet: **there is exactly one DSL, and everything speaks it.** No separate
transform language, metric language, and permission language.

## 2. Deployment context

- **Single-tenant, self-hosted per customer** (one deployment per customer, run by us).
- Designed so tenancy is a *column, not a rewrite*: every config object and data
  table carries `workspace_id` from day one, even though there is one workspace
  today. Switching to multi-tenant later = enabling RLS + a router, not a migration.

## 3. Data engine

| Concern | Store |
|---|---|
| Config, users, policies, delivery tracking, audit | **Postgres** (system of record) |
| Raw landed data, clean models, metric queries | **DuckDB** (analytical engine) |

DuckDB sits behind a thin `QueryEngine` adapter (dialect + capabilities). Swapping
in ClickHouse or a customer's Snowflake later is an adapter, not a refactor.
Raw and clean data land as Parquet on disk/S3, queried by DuckDB in place.

## 4. The config object model

Seven object types, each independently versioned, each referencing the ones above it.

1. **Source** — a logical dataset. Declared schema: columns, types, keys, nullability,
   expected freshness. The contract that deliveries are validated against.
2. **Feed** — how a Source's data *arrives*. Transport (`upload` | `sftp` | `s3` | `http`),
   credentials ref, schedule/poll, file pattern, format (csv/parquet/json/xlsx), and
   dedupe key. A Source may have several Feeds.
3. **Delivery** *(runtime record, not config)* — one tracked arrival of a file.
   State machine: `detected → fetched → parsed → validated → landed` (or `failed`/`quarantined`),
   with row counts, rejected-row samples, checksum, and retry history. **Every raw row
   carries its `delivery_id`** — this is what makes lineage and re-ingest possible.
4. **Model** — "clean data". A declarative transform over Sources and other Models:
   select/rename/cast, filter, dedupe, join, derive, and typed quality assertions
   (`not_null`, `unique`, `accepted_values`, `relationship`). Compiles to SQL.
   Materialized as table or view. Assertions fail loudly and block downstream.
5. **Metric** — the semantic layer. A measure (aggregate expression) + its grain +
   allowed dimensions + default filters, defined over a Model *or* directly over a Source.
   Supports ratios, windows, and period-over-period out of the box.
6. **View** — a query spec + a visual: metrics × dimensions × filters × time grain ×
   chart type. Reusable and embeddable.
7. **Dashboard** — a layout of Views plus parameters (date range, segment) that cascade
   into the Views' filters.

Plus, cross-cutting:

8. **Policy** — access control (§6).

## 5. The compiler

```
config (YAML/JSON) → parse → validate (schema) → resolve (refs, types)
                   → plan (DAG) → compile (SQL) → execute / materialize
```

- **Canonical form is JSON in Postgres**; YAML is the human/Git surface. Bidirectional.
- **Every object is content-addressed and versioned.** A change produces a new revision;
  the DAG tells you exactly what is invalidated downstream.
- **Plan-before-apply, always.** Any config change (from UI, Git, or AI) renders a diff
  *and* an impact plan — "this changes 3 Models, invalidates 2 Metrics, affects 1 Dashboard"
  — before anything runs.
- Compilation is pure and runs both server-side and in the browser, so the UI shows the
  generated SQL live without a round-trip.

## 6. Access control

Three independent axes, all expressed as Policy config:

- **Operational grants** — verbs on object *types*: `source:create`, `feed:run`,
  `model:edit`, `metric:publish`, `delivery:requeue`. This is "who may operate the platform".
- **Resource grants** — verbs on object *instances*: `dashboard:sales_weekly → read`,
  `metric:margin → read`. Supports groups and inheritance (dashboard grant implies read
  on the Views and Metrics it contains, unless explicitly denied).
- **Data grants** — row filters and column masks bound to user attributes
  (`rows where region = :user.region`; `mask salary`). Enforced by the compiler
  injecting predicates into generated SQL — **not** by the UI, and not optional.

Deny beats allow. Every resolution decision is logged.

## 7. AI integration

The AI is a **first-class config author**, not a chat sidebar.

- It is handed the **JSON Schema of every object type** (generated from the same
  definitions the server validates with — no drift), plus the live catalog.
- Tools available to it: `catalog.search` (sources, columns, models, metrics),
  `config.validate`, `config.plan` (dry-run impact), `query.sample` (profile real data),
  `sql.explain`.
- It **proposes a config diff**. It never writes to the store directly. The diff goes
  through the identical validate → plan → apply path as a human edit, with the same
  review screen.
- The AI's permissions are the *invoking user's* permissions, intersected. It cannot
  author a Policy that grants more than the user holds.
- Because config is declarative and validated, a wrong AI suggestion is a rejected diff,
  not a corrupted warehouse. **This is the main reason the config-first design is worth it.**

## 8. UI surfaces

- **Catalog** — browse Sources/Models/Metrics with lineage graph and freshness.
- **Deliveries** — the operational screen: what arrived, what failed, why, requeue.
  (Most underrated screen in the product; build it early.)
- **Config editor** — dual-mode: forms for each object type, and a raw YAML editor with
  schema-aware autocomplete. Both edit the same object. Live SQL preview.
- **Dashboard builder** — drag Views onto a grid, bind parameters.
- **Admin** — users, groups, policies, with an "explain access" tool
  (*why can this person see this row?*).
- **AI panel** — available in every surface, context-aware, always outputs a reviewable diff.

## 9. Phasing

| Phase | Ships |
|---|---|
| **0 — Skeleton** | Config schema + compiler core + Postgres/DuckDB wiring. One vertical slice: CSV upload → Source → Model → Metric → View, via YAML only. No UI. |
| **1 — Ingest for real** | Feeds (SFTP + S3 + upload), Delivery tracking + retries + quarantine, quality assertions. Deliveries UI. |
| **2 — Semantic + viz** | Metric layer with ratios/time-comparison, Views, Dashboards, dashboard builder UI. |
| **3 — Access** | Operational + resource + data grants, "explain access", audit log. |
| **4 — AI** | Schema export, tool surface, diff-proposal loop, AI panel. |
| **5 — Hardening** | Git-backed config sync, incremental materialization, scheduling, multi-tenant switch-on. |

Phase 4 is *deliberately late*: the AI is only as good as the schema and catalog it is
given, and both need to stop churning first.

## 10. Open decisions

1. **Backend stack: TypeScript end-to-end vs C#.** — *open.* TS favours the config/AI core
   (single Zod source-of-truth feeding server validation, UI types, and LLM JSON Schema;
   shared client/server compiler; stronger LLM SDK ecosystem). C# favours ingest workers
   and single-binary deployment. Recommendation: **TS**, extract an ingest worker later
   only if measured. Decide on team velocity.
2. Config storage: DB-only, or Git-backed with DB cache? (Leaning: DB-first, Git sync in Phase 5.)
3. Materialization strategy for Models: full-refresh only at first, or incremental from the start?
4. Chart rendering library.
