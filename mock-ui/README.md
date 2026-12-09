# Mock UI

A working prototype of the product, in two sides: **Insights** (the measures) and
**Data** (what feeds them).

**Published:** https://claude.ai/artifact/LzvTMCxEJkfni51SuJnQ34 — both sides, built on
this branch's Insights views. The earlier page,
https://claude.ai/artifact/U3U8ZkRTzHhts73U7tvQ6G, carries a later rework of the
Insights side from `claude/sleepy-planck-nehp1g` and has no Data side yet.

```
extract.py      mock-data/ -> a columnar fact table
data.json       18k job facts, daily call and spend series, membership events,
                estimates, and the detected oddities
extract_ops.py  mock-data/ -> a delivery history, raw-row slices and clean models
ops.json        474 arrivals, 1,514 deliveries, 26 datasets, 9 models, 5 lookup tables
ops.js          the Data side
index.html      the shell and the Insights side; loads both JSON files
```

Rebuild after regenerating the dataset: `python3 mock-ui/extract.py` and
`python3 mock-ui/extract_ops.py`.

## The Data side

`docs/data-operations.md` has the reasoning, the gaps this exposed in the concept
model, and the review that led to the current shape.

| Group | Page | Answers |
|---|---|---|
| Monitor | **Status** | Is everything current; open findings; the key objects; sources that need a look |
| | **Expected** | What should arrive, when, by which route, and who it depends on — as a calendar of expected against received |
| | **Received** | Every arrival: when, how, sent by whom, what it carried, how it was checked |
| Catalog | **Sources**, **Datasets**, **Models**, **Lookup tables** | One list per kind of object, with search, filters and sorting |
| | a page per object | Source: schedule, arrivals, datasets. Dataset: rows, contract and checks, held rows, deliveries, what reads it. Model: rows, the last build step by step, lineage. Each with its configuration and change history |
| | **Configuration** | The pack in use and every local change on top of it |
| Key objects | pinned pages | Whatever is marked `key` in configuration |

Two rules hold throughout.

**Nothing knows the counts.** No page assumes how many sources, datasets, models or
tables exist or what they are called. Lists page and filter; objects have their own
address (`#dataset-servicetitan-jobs`, `#model-invoice-line`); the box in the top
bar jumps to any of them by name.

**Nothing is written about the data.** Every figure and sentence comes from
configuration, from the engine (counters and check results in one shape per kind of
object), from the source system (its messages, quoted) or from a person (signed
notes). A held row lists the rules it failed; a model build lists what each step
counted; "downstream" is computed from the model definitions.

**Scope.** The switch at the top right is a stand-in for a permission. Review sees
everything. Manage adds the actions, each on the object it acts on, and each showing
what it would touch before anything happens. Nothing is applied — the prototype
reads a snapshot — except notes, key marks, and three things that really compute in
the browser: uploading a CSV checks it against the dataset's contract, editing a
contract or adding a model check tries it on the loaded rows, and correcting a held
row re-checks it as you type.

Everything links both ways. A model row names the raw rows it was built from; a raw
row names its delivery; a delivery names its arrival and keeps its **original** — the
file, sheet range or API response as it arrived — which opens at the row you came
from and can be copied or downloaded. From the Insights side, the
provenance footer of any drawer opens the model behind the number.

The Data side lives in its own files and touches `index.html` in a handful of places
(mode switch, styles, `setMode()`, `show()`, `boot()`, the drawer link, the loader),
so moving it onto another version of the Insights side is a small job.

Row counts, models, build counters and the dataset's own defects are real; arrival
times, people, notes and transport incidents are invented, because a snapshot has no
delivery history.

## It aggregates in the browser

`data.json` is a columnar fact table, not a set of pre-computed charts. That is what
makes the period picker, the filters and the decomposition real rather than mimed —
every figure on every view is a group-by run at interaction time. The first version
shipped monthly pre-aggregates, and the shape of that data is exactly why it could
only ever be one snapshot.

## What it is for

Intelligence, not operations. The product **explains; it does not execute** — there
is no queue, no assignment, nothing to tick off, because the work happens in
ServiceTitan and a worse copy of their ops tool is not the offer. Three tiers:

- **Temperature** — the vitals, each against a baseline rather than against zero
- **Highlights** — what moved further than the business as a whole moved
- **Signals** — records that do not fit the pattern, shown as evidence

The eight views are Pulse, Demand, Delivery, Money, **Cash**, Customers, Growth and
Signals. Cash is the only one the dimension filters do not reach: payments and
supplier bills are delivered without a job key, so there is nothing to filter them
on, and the view says so at the foot rather than silently ignoring the selection.

Click any of them and the drawer decomposes it: volume against price, then
contribution by channel, trade, line, job type and technician, with a provenance
footer naming the sources and the join.

## Baselines, and why peer comparison leads

A client has no targets and no sense of "normal" for months. But onboarding
backfills two to three years, so most baselines arrive with the data. They form a
ladder by how much history each needs:

| Baseline | History needed |
|---|---|
| Peer / population — this technician against the other seventeen | **none** |
| Prior period | one period |
| Same period last year | 13 months |

Peer comparison works in week one, which is why the Delivery view leads with a
distribution strip rather than a trend.

**"Expected" is descriptive, never normative.** A backfilled baseline encodes
whatever they were doing, dysfunction included. The product says *this is unusual
for you* and never *this is bad* — judgment stays with the owner. Claiming to know
what good looks like would need targets they do not have or industry benchmarks that
the format research found are mostly vendor marketing.

## Detection has to be suppressed, or it becomes noise

Six oddity detectors all fired false positives on first run, and each needed a rule
about what is uninteresting by construction:

| Detector | Naive count | Real | What was excluded |
|---|---|---|---|
| Completed, never invoiced | 1,794 | 292 | warranty work is free; unsold estimate visits have nothing to bill |
| No technician on any line | 2,478 | 189 | agreement-only invoices carry no technician by design |
| Payroll with no technician record | 28 | 3 | a surname that exists means the *name* differs, not the person |
| Duplicate customers | 2,174 | 291 | a shared name is not a duplicate; match on name *and* street |

The same discipline applies to highlights: both sides of a comparison must be
material, or a job type renamed in the price book posts +3,000% and buries every
real move. Something that barely existed a year ago has not moved — it appeared,
which belongs in Signals instead.

## Known weakness

Price-book margin and P&L margin land about a point apart, which demonstrates
nothing. The ledger carries materials but not fully loaded labour — a generator
calibration gap rather than a finding.
