# Meta Plan — what needs planning before implementation

**Purpose:** inventory the planning work, in dependency order. This file holds
*questions and who can answer them*, not answers.

**Settled so far:** the concept model — concepts, connections, invariants, a
consistency pass, five open items (`docs/concept-model.md`). That's the *what*. None
of the *how*, and none of the business shape, is planned.

Legend: **[R]** only you can answer · **[W]** we can work out here · **[C]** needs a
real customer case

---

## Tier 0 — decide first; each one changes the shape of everything after

### 0.1 Build-vs-buy boundary **[R/W]**

The highest-leverage question, and the one that could halve the project.

The concept model describes two very different kinds of thing:

| Genuinely novel | Commodity |
|---|---|
| Temporal metric engine: event/state data at declared grain, mergeable state, rollup ladder | Charting, dashboard layout |
| Row-level provenance + drill-through re-derivability | Auth, users, sessions |
| Config-as-the-product, AI-authored | Job scheduling, retries |
| Pack instantiation across deployments | File transport (SFTP/S3) |

Nothing off-the-shelf does the left column well — that's why building is defensible.
The right column is a solved problem many times over. **Decide explicitly which
parts get written**, rather than defaulting to writing all of it. Worth a real look
at what a semantic-layer or BI tool gives for free, including whether an existing
dashboard layer can sit on top of our metric engine.

### 0.2 What v1 actually delivers **[R/C]**

Blocks nearly all technical planning. Can't design the ingest runtime without
knowing whether v1 has scheduled SFTP or only manual upload; can't scope the
expression language without knowing which metrics must work.

Needs anchoring to a **first real engagement** — their data, their dashboards, their
file formats. A v1 defined in the abstract will be wrong in both directions.

### 0.3 Compliance and data posture **[R]**

Raised twice, still unanswered. Is this PHI / regulated PII? It determines hosting
constraints, contracts and subprocessors, whether the AI may see real rows, and how
operator access must be logged. Cheap to decide now, structurally expensive later.

### 0.4 Stack **[R/W]**

Previously leaned C# backend + TypeScript/React UI, on .NET fluency plus a
compiler/planner/worker-shaped engine. Never confirmed. Blocks writing code, nothing
conceptual.

### 0.5 Target onboarding cost **[R]**

G1 is "minimise marginal cost of customer N+1" with no number attached. What should
onboarding customer 5 cost — days? hours? Which steps are allowed to need a person?
Without a target, there is no way to tell whether the config surface is finished.

---

## Tier 1 — design work; needs Tier 0 settled

### 1.1 Expression language **[W]** ← the big one

Already open item 2 in the concept model, and the largest unplanned technical chunk.
Everything "configurable" bottoms out here. Needs: grammar, type system, the
primitive set, time arithmetic and interval-bound access (§5.9), how far it goes
before it is a programming language (§5.8), and how it compiles.

Scope follows from 0.2 and 2.1 — don't design it in the abstract.

### 1.2 Storage design **[W]**

The concept model names concepts, not tables. Needs: config storage shape in
Postgres (per-type tables vs. JSONB, versioning, provenance columns), fact table
layout in ClickHouse, bucket table design, and how `source_version` is tracked.

### 1.3 Compiler and planners **[W]**

Config → typed AST → dependency graph → SQL. Plus the two planners: config-change
impact, and cheapest-coverage query/cache planning. Depends on 1.1 and 1.2.

### 1.4 Ingest runtime **[W]**

Delivery state machine, scheduling, transport adapters, retry and quarantine
policy, schema-drift detection, watermarks. Scope set by 0.2.

### 1.5 Deployment and operations **[R/W]**

Single-tenant, hosted per customer, by you. Needs: how a deployment is provisioned,
upgraded, backed up, monitored, and what one costs to run. This is the cost driver
that decides whether per-customer hosting is viable at N customers, so it is
business planning as much as technical.

---

## Tier 2 — needed before customer 2, not customer 1

### 2.1 Standard Pack content **[R/C]**

What *are* the standard metrics and dashboards for this market? This is domain IP,
it's yours, and it feeds back into 1.1 by determining which primitives must exist.
Derive it from the first two engagements rather than inventing it.

### 2.2 Pack mechanics **[W]**

Open items 4 and 5: upgrade-vs-override conflict resolution, and metric-contract
validation.

### 2.3 Onboarding playbook **[R/W]**

The actual sequence for a new customer, and which steps are config vs. conversation.
Becomes the spec for what to automate next, and the measurement against 0.5.

---

## Dependencies

```
0.1 build-vs-buy ──┐
0.3 compliance ────┼──> 1.5 deployment & ops
0.2 v1 scope ──────┼──> 1.4 ingest runtime
     ▲             │
     │             └──> 1.1 expression language ──> 1.3 compiler & planners
  anchored to                   ▲                        ▲
  first customer                │                        │
     │                     2.1 Pack content         1.2 storage
     └──────────────────────────┘
0.4 stack ──> (blocks coding, not design)
0.5 cost target ──> 2.3 onboarding playbook
```

Critical path: **0.2 → 1.1 → 1.3**. Everything else can run alongside.

---

## Deliberately not planned yet

- Where the primitive set starts — decide from real cases (open item 3)
- Stock metric sourcing — needs a real source to inspect (open item 1)
- Chart library, branding, anything cosmetic
- Multi-tenancy — single-tenant holds until the fleet is large enough to hurt

## Biggest risk in this plan

**0.2 is a chicken-and-egg.** Scoping v1 well needs a real customer; getting a
customer may need something to show. The usual resolution is a design partner who
accepts a narrow first version in exchange for influence, or a first engagement
delivered semi-manually behind the platform while it is built. Which path is taken
changes what v1 means, so it's worth deciding deliberately rather than drifting.
