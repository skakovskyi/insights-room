# Mock UI

A working prototype of the product as one application with one menu: the
**dashboards**, the **measures** they show, the **models** and **datasets** the
measures are calculated on, and the **sources** the data arrives from.

**Published:** https://claude.ai/artifact/LzvTMCxEJkfni51SuJnQ34 — everything below,
built on this branch's dashboards. The earlier page,
https://claude.ai/artifact/U3U8ZkRTzHhts73U7tvQ6G, carries a later rework of the
dashboards from `claude/sleepy-planck-nehp1g` and has none of the rest.

```
extract.py      mock-data/ -> a columnar fact table
data.json       18k job facts, daily call and spend series, membership events,
                estimates, and the detected oddities
extract_ops.py  mock-data/ -> a delivery history, raw-row slices and clean models
ops.json        474 arrivals, 1,514 deliveries, 26 datasets, 9 models, 5 lookup tables
index.html      the shell, the styles and the dashboards; loads both JSON files
ops.js          the menu, monitoring, and the catalog pages for sources, datasets,
                models and lookup tables
measures.js     measure and dimension definitions, the engine that calculates them,
                and their catalog pages
```

Rebuild after regenerating the dataset: `python3 mock-ui/extract.py` and
`python3 mock-ui/extract_ops.py`.

## The menu

| Group | Page | Answers |
|---|---|---|
| Dashboards | **Pulse** … **Signals** | The business, read through measures. Period and filters belong to the dashboards and sit on them, not in the top bar |
| Monitor | **Data status** | Is everything current; open findings; the key objects; sources that need a look |
| | **Expected** | What should arrive, when, by which route, and who it depends on — as a calendar of expected against received |
| | **Received** | Every arrival: when, how, sent by whom, what it carried, how it was checked |
| Catalog | **Measures**, **Dimensions**, **Models**, **Datasets**, **Sources**, **Lookup tables** | One list per kind of object, with search, filters and sorting, in the order the data is read: from what the owner sees down to where it arrives |
| | a page per object | See below. Each with its configuration and change history |
| | **Configuration** | The pack in use and every local change on top of it |
| Key objects | pinned pages | Whatever is marked `key` in configuration |

The top bar holds only what applies everywhere: a box that jumps to any object by
name, and the scope.

Three rules hold throughout.

**Nothing knows the counts.** No page assumes how many measures, models, datasets or
sources exist or what they are called. Lists page and filter; objects have their own
address (`#measure-average-ticket`, `#model-invoice-line`,
`#dataset-servicetitan-jobs`); a page that shows related objects shows a handful and
links to the list.

**Nothing is written about the data.** Every figure and sentence comes from
configuration (names, descriptions, formulas — a pack author or someone here wrote
them), from the engine (counters, check results, validation results and lineage, in
one shape per kind of object), from the source system (its messages, quoted) or from
a person (signed notes). A held row lists the rules it failed; a model build lists
what each step counted; a measure that cannot be calculated lists the columns its
definition names that do not exist.

**Scope.** The switch at the top right is a stand-in for a permission. Review sees
everything. Manage adds the actions, each on the object it acts on, and each showing
what it would touch before anything happens. Nothing is applied — the prototype
reads a snapshot — except notes, key marks, and the things that really compute in
the browser: uploading a CSV checks it against the dataset's contract, editing a
contract or adding a model check tries it on the loaded rows, correcting a held row
re-checks it as you type, and editing a measure validates and recalculates it as you
type.

Everything links both ways. A dashboard lists the measures it shows; a measure names
its inputs, the model or dataset it reads, and everything that uses it; a model row
names the raw rows it was built from; a raw row names its delivery; a delivery names
its arrival and keeps its **original** — the file, sheet range or API response as it
arrived — which opens at the row you came from and can be copied or downloaded.

## Measures

A measure is configuration: either one calculation on the rows of a model or dataset
(`sum(revenue)`, `count() where status = 'Completed'`, with a time field, flow or
level, a finest grain and the dimensions it can be split by), or a formula over other
measures (`revenue / completed_jobs`). `MCFG` at the top of `measures.js` is the whole
definition of 49 measures, 6 dimensions and which measures each dashboard shows; the
rest of the file knows none of their names.

**The catalog** lists them with state, last full month, change on a year, a
thirteen-month line, what each reads, finest grain, number of dimensions and
dashboards. It filters by the owner's question, by state (including *cannot be
calculated* and *not on a dashboard*), by kind, and by any object a measure stands on.

**A measure's page** leads with the number and the calculation written out, each
input a link carrying its own value. Then:

- *Explore* — period, grain, comparison and split, all recalculated on the spot.
  Grains finer than the measure allows are offered but disabled. Splitting lists
  every value of a dimension; clicking one keeps only it. Under the chart, the whole
  period is calculated both ways — from its inputs, and by adding or averaging the
  buckets — so "a ratio is never averaged" and "a level is never added up" are
  numbers on the page, not claims.
- *Rows* — the rows a base measure read for the period. A calculated measure has none
  of its own, so it lists the base measures under it, each opening its rows.
- *Lineage* — its inputs, every model and dataset between it and the systems the data
  arrives from, and every measure and dashboard a change to it would reach.
- *Definition* — the parts, which of them others rely on (name, unit, flow or level,
  grain, dimensions) and which can change freely (what it reads, the calculation),
  the declaration, origin and change history.

**State is computed.** Definitions are checked against the real columns of the models
and datasets when the page loads: four measures the pack ships cannot be calculated
here, because the column or the dataset they name does not exist, and a formula over
them inherits that. An overdue arrival or a stopped build anywhere under a measure
shows on the measure.

**Editing** (Manage) checks as you type: unknown columns, unknown measures, a formula
that would depend on itself, a grain finer than the dataset arrives at. A valid
definition is recalculated for the last six months beside the current numbers, and
the drawer says whether the change touches what others rely on and lists who they
are. SQL is offered as the escape hatch and says plainly that it cannot be previewed
here.

**Dimensions** are defined once and mapped onto a column per object. A measure can be
split by a dimension only if it is mapped onto what the measure reads; a formula can
be split by the dimensions all its inputs share.

What the engine calculates is real: `data.json` holds the facts, and every value,
split, roll-up and edit preview is computed from the definitions in the browser. The
browser holds some models already counted (calls per day and channel, the ledger per
month), so an edit that needs a column it does not hold says so instead of previewing.

## Data

`docs/data-operations.md` has the reasoning, the gaps this exposed in the concept
model, and the review that led to the current shape.

Source: schedule, arrivals, datasets. Dataset: rows, contract and checks, held rows,
deliveries, what reads it. Model: rows, the last build step by step, lineage.

Row counts, models, build counters and the dataset's own defects are real; arrival
times, people, notes and transport incidents are invented, because a snapshot has no
delivery history.

## It aggregates in the browser

`data.json` is a columnar fact table, not a set of pre-computed charts. That is what
makes the period picker, the filters and the decomposition real rather than mimed —
every figure on every view is a group-by run at interaction time. The first version
shipped monthly pre-aggregates, and the shape of that data is exactly why it could
only ever be one snapshot.

## What the dashboards are for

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
