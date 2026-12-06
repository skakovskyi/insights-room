# Meta Plan — getting to a business

A business needs clients and a working product. Clients need a sales process, an
offer, and something to show. So the plan is sales-first, with the demo as the
centre of gravity — and the demo doubles as the first real increment of product.

**Settled:** the concept model (`docs/concept-model.md`) — concepts, connections,
invariants, consistency pass, five open items.

Legend: **[R]** only you can answer · **[W]** we can work out here

---

## 0. Product stages — what the demo shows and what it promises

The product has three stages. They frame both the roadmap and the sales
conversation, because the demo shows one and a half of them and *describes* the
rest.

| Stage | Capability | In the demo? |
|---|---|---|
| **1 — Show** | the business's own data, as metrics, views and dashboards | **Yes, fully** |
| **2 — Investigate** | drill-down, filter, slice; later, bringing in external factors | **Partially** — drill-down and filtering yes; external data no |
| **3 — Simulate** | what-if: how do the numbers move if a metric, a rate or an input changes | **No** — future development |

Two consequences worth holding onto.

**Drill-down is not a demo nicety — it is the whole of Stage 2's showing.** It's what
proves there's something beyond pretty dashboards, which is how this differs from
every BI tool a prospect has already ignored. That raises its priority in §4.1 from
"real because it's falsifiable" to "real because it's the differentiating stage".

**Stage 3 is cheap *because* of the config-first architecture**, and that's worth
being able to say out loud. If metrics are declarative config compiled to SQL, then
"what if average ticket rose 5%" is a query-time substitution rather than a new
system, and "what if we defined this metric differently" is a config diff applied in
a sandbox — which the config planner and its impact analysis already do
(`concept-model.md` §6). So the roadmap story isn't aspiration; it's a short step
from what Stage 1 requires anyway.

This also settles what external data is: **an investigation capability, not a data
source to add early.** Weather, housing stock, demographics are all Stage 2 — deferred
by category, not by effort.

## 1. Offer **[R/W]**

The initial offer, and the persona it's aimed at. These co-evolve: the offer is only
definable against a specific kind of business, and the demo is the offer made
concrete. So persona and offer first, demo second.

Includes **pricing**, which is worth treating as its own problem rather than a line
in the offer — it's what the sales call turns on, and it constrains the hosting model
(per-customer deployments have per-customer cost).

## 2. Lead work **[R]**

Build the list, the persona, gather info.

Worth adding explicitly: **qualification criteria, including who to decline.** The
first client shapes the product more than any later one, so one with unusual data
shapes or unusual demands is expensive in a way that doesn't show up until month
three. Knowing what a bad fit looks like is as useful as the list.

## 3. Sales process **[R/W]**

Call/meeting planning, and the demo presentation plan.

One gap: **what happens after a yes.** With no product, the dangerous outcome isn't
failing to close — it's closing and then owing a delivery you can't make. Worth a
deliberate answer to "what can we actually commit to on day one," because that
answer belongs in the offer.

## 4. Demo **[W]** ← the centre

```
mock business
    └── mock data
          └── metrics, measures, views  = the offer, implemented
                └── presentation plan
```

### 4.1 What's real and what's faked

The useful question isn't "how much of the product is built" but **which layers a
prospect can actually falsify.** Ranked by that:

| Layer | Real? | Why |
|---|---|---|
| **Drill-down / provenance** | **Real** | The differentiator, and the most falsifiable thing in the demo. Click a number, see the rows, see the source file. Also: faking consistent lineage is *harder* than building it |
| **Metric definition + query** | **Real** | "Can you show that by carrier instead?" is the likeliest request in any demo. Answering by editing config live *is* the pitch. Pre-rendered screens fail here |
| **Import + delivery tracking** | **Real** | The "will it handle my data" proof, and the cheapest of these to make real. Drop a file, watch it land, see counts and rejects |
| **Rollup cache, buckets, invalidation** | **Skip entirely** | Invisible at mock-data volumes. Query straight from rows. This is most of the hard engineering and none of the demo value |
| **Access control, Packs, AI config** | **Talk about it** | Describe; don't build. Nothing in a demo probes them |

So the line is: **the correctness path is real; the performance path doesn't exist
yet.**

That makes "build the demo properly" far cheaper than it sounds, because the
expensive machinery — buckets, cheapest-coverage planning, temporal invalidation —
is exactly what's deferrable.

### 4.2 Why this doesn't create rework

Normally demo-first risks locking in throwaway architecture. Here it doesn't, and
that's structural: the concept model already says Buckets are **derived and
discardable** (§2), and that drill-down **always resolves from rows, never from a
bucket** (I5). So a rows-only implementation is the real architecture minus its
cache. The cache is additive later, not a rewrite.

Worth knowing this is luck rather than foresight — but it means the instinct to build
the demo for real is safe.

### 4.3 Mock data should be realistically messy

If the mock data is pristine, the demo can't show the things that differentiate it.
Deliberately include a malformed file, a late file, a duplicate upload, a row that
fails a quality check. Showing a prospect that you've modelled *their* reality —
where files arrive wrong — is more persuasive than a clean dashboard.

### 4.4 The strong version: demo on the prospect's own data

Because ingest and mapping are configuration rather than code, a sample file
requested before the call can be mapped into the demo and shown with **their**
carriers, their agents, their volumes. That is a different conversation from any
mock business.

It's also the most honest possible demo of the actual product claim — "we configure
to your data" — because it *is* that, performed live. Worth designing the mock
business so this swap is cheap, and worth deciding whether to ask for a file as a
standard pre-call step.

---

## 5. What the demo forces us to build

The technical planning that was previously abstract now has a scope: whatever the
demo needs, and nothing else.

| Area | Demo needs | Deferred |
|---|---|---|
| **Expression language** | Only the primitives the offer's metrics use | Everything else — derive from real cases |
| **Storage** | Config in Postgres, facts queryable | Bucket tables, `source_version` tracking |
| **Compiler** | Config → SQL, rows-only | Query planner, cache planner |
| **Ingest** | Manual upload, schema validation, delivery records | Scheduling, SFTP/S3, retry, quarantine |
| **UI** | Dashboards, drill-down, import screen | Config editor (edit YAML directly), admin |

**Stack** still needs confirming **[R]** — previously leaned C# backend +
TypeScript/React UI. Blocks writing code, nothing else.

**Build-vs-buy** is now a narrower question: the novel part (temporal metric engine,
provenance, drill-down) is clearly ours; charting and auth are clearly not. Worth
deciding before the UI work rather than during.

---

## 6. Still open from before

- **Compliance posture [R]** — is this regulated data? Affects hosting, contracts,
  and whether a prospect will even hand over a sample file for §4.4. This one now
  sits on the critical path for the demo, not after it.
- **Target onboarding cost [R]** — no number attached to G1 yet.
- The five concept-model open items — none block the demo.

## 7. Main risk

The demo is scoped from the offer, and the offer is scoped from the persona. If the
persona is wrong, the demo is wrong *and* Pack v0 is wrong — the cost of a bad
persona choice compounds through everything downstream. Which argues for doing §2
lead work far enough to validate the persona **before** building the demo, even
though the demo is the more interesting work.
