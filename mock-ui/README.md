# Mock UI

A working prototype of the product as one application with one menu: the
**dashboards**, the **measures** they show, the **models** and **datasets** the
measures are calculated on, and the **sources** the data arrives from.

**Published:** https://claude.ai/artifact/LzvTMCxEJkfni51SuJnQ34 — everything below.
The dashboards are the ones designed on `claude/sleepy-planck-nehp1g`
(`docs/stage-design.md`), which were published on their own at
https://claude.ai/artifact/U3U8ZkRTzHhts73U7tvQ6G. Here they sit in the same menu as
the catalog, and every number on them is read from a measure in it.

```
extract.py      mock-data/ -> a columnar fact table
data.json       18k job facts (with the kind of work, the visit a callback belongs to
                and the visit that set a replacement lead), daily call and spend
                series, membership events, estimates, and the detected oddities
extract_ops.py  mock-data/ -> a delivery history, raw-row slices and clean models
ops.json        474 arrivals, 1,514 deliveries, 26 datasets, 9 models, 5 lookup tables
index.html      the shell and the styles; loads both JSON files
ops.js          the menu, monitoring, and the catalog pages for sources, datasets,
                models and lookup tables
measures.js     measure and dimension definitions, the engine that calculates them,
                and their catalog pages
dashboards.js   dashboard definitions, the kinds of block a dashboard is made of, the
                engine that draws them, and their pages and editor
```

Rebuild after regenerating the dataset: `python3 mock-ui/extract.py` and
`python3 mock-ui/extract_ops.py`.

## The menu

| Group | Page | Answers |
|---|---|---|
| Dashboards | the dashboards marked `key`, then **All dashboards** | The business, read through measures. A dashboard is configuration, like a measure: the menu lists whichever are marked key, and the list page holds all of them. Period and filters belong to a dashboard and sit on it, not in the top bar |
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

**Nothing knows the counts.** No page assumes how many dashboards, measures, models,
datasets or sources exist or what they are called. Lists page and filter; objects
have their own address (`#dashboard-cash`, `#measure-average-ticket`,
`#model-invoice-line`, `#dataset-servicetitan-jobs`); a page that shows related objects shows a handful and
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
re-checks it as you type, editing a measure validates and recalculates it as you
type, and editing a dashboard is applied for the session, because the page is drawn
from the declaration.

Everything links both ways. Every number on a dashboard opens its measure, and a
dashboard lists the measures it shows; a measure names
its inputs, the model or dataset it reads, and everything that uses it; a model row
names the raw rows it was built from; a raw row names its delivery; a delivery names
its arrival and keeps its **original** — the file, sheet range or API response as it
arrived — which opens at the row you came from and can be copied or downloaded.

## Measures

A measure is configuration: either one calculation on the rows of a model or dataset
(`sum(revenue)`, `count() where status = 'Completed'`, with a time field, flow or
level, a finest grain and the dimensions it can be split by), or a formula over other
measures (`revenue / completed_jobs`), or, for what neither can say, SQL that returns
a period and a value (days sales outstanding is the one example). `MCFG` at the top
of `measures.js` is the whole definition of 83 measures and 7 dimensions; the rest of
the file knows none of their names. Topics are the parts of the business the
dashboards are laid out in, so the catalog and the dashboards use the same words.

**A measure carries its own presentation.** The short name, who watches it, how often
it is reviewed, the published figures and the text the pack ships (what it is, why it
matters, what moves it) are part of the measure's definition (`about` in `MCFG`), not
of any page that shows it. Every dashboard that shows the measure shows the same text.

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
- *About this measure* — for a measure the pack ships text with: what it is, why it
  matters, what moves it and what the published figures say.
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
are. SQL is the escape hatch: it is stored and shown like any other definition, and
the editor says plainly that it cannot be previewed here.

**Dimensions** are defined once and mapped onto a column per object. A measure can be
split by a dimension only if it is mapped onto what the measure reads; a formula can
be split by the dimensions all its inputs share. *Kind of work* (service and repair,
maintenance, replacement, commercial) is a column the Job model works out, along with
the two links between visits that the callback rate and the tech-set lead rate need;
the model's build page counts each of them.

What the engine calculates is real: `data.json` holds the facts, and every value,
split, roll-up and edit preview is computed from the definitions in the browser. The
browser holds some models already counted (calls per day and channel, the ledger per
month), so an edit that needs a column it does not hold says so instead of previewing.

## Dashboards

A dashboard is configuration, held and treated like a measure. `DCFG` at the top of
`dashboards.js` is the whole definition of the eleven dashboards; the rest of the file
knows none of their names, and neither does anything else. Before this, the pages
were written by hand: a list of parts, thirty tiles with their own arithmetic and
text, one function per page, a fixed menu order and three fixed filters.

**A dashboard declares** a name, the question it answers, the dimensions it can be
filtered by, whether its blocks sit on one sheet or each on a card, and a list of
**blocks**. A block is one of fourteen kinds and names the measures and dimensions it
shows:

| Kind | Shows |
|---|---|
| Headline | One sentence: how a measure moved against the comparison, and a second measure beside it |
| Big number | One measure, large, with its last twelve whole months |
| Parts of a whole | What each $100 of one measure goes to |
| Scorecard | One row per part: how much goes through it, how well it is done, what else to watch, and the dashboard that has more |
| Strip | A few measures on one line |
| Tiles | One tile per measure: the number, its change, the published range |
| Breakdown | One measure split by one dimension, as bars |
| Table | Several measures side by side, one row per value of a dimension |
| Trend | Measures over time on one axis |
| Month by month | One small chart per measure over every whole month |
| Statement | Measures as the lines of a statement |
| Movers | The slices of a measure that moved far more, or far less, than the whole |
| About the measures | The text the pack ships with each measure |
| Query | SQL, for a chart that measures split by a dimension cannot say |

Each kind declares its fields once (`BT`). That one schema is what the engine checks a
block against, what lists the measures and dimensions a block reads, what writes the
declaration out, and what generates the editor form. There is one drawing function
per kind and none per dashboard. The Overview is a headline, a big number, parts of a
whole, a scorecard and a strip; What changed is one movers block; Data health is
tiles, a trend and seven queries.

**How a block reads a measure** is the same everywhere. The period, comparison and
grain come from the bar on the dashboard. A filter on a dimension a measure does not
have is skipped for that measure, and the page says which measures a filter did not
reach. A measure that goes no finer than a month is read over the whole months in
the period, or the last whole month when the period holds none.

**The Query block is the escape hatch**, as SQL is for a measure. The receivables by
age, renewal by cohort, estimates waiting and the Data health tables are not a measure
split by a dimension, so each is a query with its SQL, the models it reads and how to
draw the result (bars or a table). The prototype has no database: the queries that
ship have a result computed from the snapshot, and a new one says it has none.

**State is computed**, as for measures. Each block is checked against the catalog when
the page loads: a measure that does not exist or cannot be calculated, a measure that
cannot be split by the block's dimension, a link to a dashboard that does not exist.
A block that fails says why in its place and the rest of the dashboard draws; a block
that lists several measures draws the ones that work. A dashboard also carries the
state of what it stands on (measures on overdue or stopped data, open issues
upstream). *Paid channels*, a local dashboard, is there to show this: two of its
blocks cannot be drawn, and Data status lists both.

**A dashboard's page** has four tabs: *View*; *Blocks*, a table of what each block is
and reads, with the list of kinds; *Lineage*, the measures and dimensions it reads,
the models, datasets and sources under them, and the dashboards that link to it; and
*Definition*, the declaration with origin and change history. **All dashboards** lists
them with state, question, counts, origin and last change, and filters by state,
origin and filter dimension.

**Editing** (Manage) adds a toolbar to every block and actions to the page: add, edit,
move and remove a block; edit the dashboard's name, question and filters; duplicate;
mark as key; retire. The block editor is generated from the kind's fields, offers
only the dimensions every chosen measure can be split by, checks as you type, draws
the block beside the form with the period and filters now on the page, and refuses to
save a block that is not valid. Saved changes redraw the dashboard, update what each
measure says it is shown on, and are logged as local changes on top of the pack.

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

- **Temperature**: the vitals, each against a baseline rather than against zero
  (the Overview and the page of each part)
- **Highlights**: what moved further than the business as a whole moved (What changed)
- **Signals**: records that do not fit the pattern, shown as evidence (Data health)

The dashboards the pack ships follow one design. The **Overview** shows how the
business runs on one screen: Revenue and Net margin
for the whole business, then the parts in a fixed order (Demand → Booking & sales →
The work → Cash → Profit, then Customers, Team and Data health). Each part leads with
one key number and carries its supporting numbers, each with its change against the
comparison period. Its layout is "how much / how well": two key numbers per part
that mean the same in every row, then the supporting numbers. It was chosen from
eight proposals; the comparison is in `docs/stage-design.md`. Each part has its own
page with everything the Overview shows for that part, plus charts, monthly trends
and an explanation of every measure. Design and rules: `docs/stage-design.md`.

Cash is where the dimension filters reach least: payments and supplier bills are
delivered without a job key, so the measures on them have no trade or business unit,
and the page names the measures a chosen filter did not reach.

Showing is Stage 1 of that design. Its Stage 2, a page per measure with the rows
behind it, is the Measures part of this prototype: click any number.

## Baselines, and why peer comparison leads

A client has no targets and no sense of "normal" for months. But onboarding
backfills two to three years, so most baselines arrive with the data. They form a
ladder by how much history each needs:

| Baseline | History needed |
|---|---|
| Peer / population — this technician against the other seventeen | **none** |
| Prior period | one period |
| Same period last year | 13 months |

Peer comparison works in week one, which is why the Team page shows each
technician against the team.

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
