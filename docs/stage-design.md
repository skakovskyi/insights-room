# Stage 1 design: showing the business

The three stages in `meta-plan.md` §0 are the services the product delivers. They
are not parts of the interface, and the menu is not organised by them.

| Stage | Service | Status |
|---|---|---|
| 1 — Show | The business's own data, laid out so an owner understands its state at a glance | **Built in the prototype** |
| 2 — Investigate | Drill-down on any element of a page (the records behind it, basic stats), and a measure detail page with every filter, grouping and split, similar in spirit to Metabase *Questions* | Partly in the prototype: every number on a page opens its measure page (period, grain, comparison, split, filter, the rows behind it, lineage, definition and an editor). Drill-down on a chart element is not |
| 3 — Simulate | What-if on the same measures | Later |

A successful Stage 2 investigation can become a new Stage 1 page. That is why
Stage 1 pages are built from the same metric definitions that Stage 2 will query.

This document replaces the dashboard list in `pack-v0-metrics.md` §9–11. The metric
definitions in that document still stand. The prototype is in `mock-ui/`.

---

## 1. The rule

**Every page is one visual object that tells the state of its subject, with all the
important metrics on it, and fits on a fairly small screen.**

The Overview is that object for the whole business. Each "More in …" page does the
same job for one part of it, and holds **everything the Overview shows for that
part, and more**. Nothing on the Overview is missing from the page it links to.

## 2. The Overview: how the business runs

The two operator guides (*Running an HVAC Business Past $1M* and *How an HVAC
Business Runs*) describe the business as work flowing through a few steps, not as a
list of numbers:

- a call becomes a booked job;
- the job becomes an invoice, and the invoice becomes cash;
- four kinds of work (service, maintenance, replacement, commercial) share one
  customer base;
- visits sell agreements and find aging systems, and the customers who come back
  feed demand without new marketing;
- the technicians are the scarce resource underneath it all.

The first Overview drew that as blocks joined by arrows, some of them running up and
diagonally. It held the right numbers but read as too much: every number had the same
weight and the arrows had no predictable direction. The Overview is now being
redesigned around three ideas:

- **A fixed, predictable layout.** Parts always sit in the same order (Demand →
  Booking & sales → The work → Cash → Profit, then Customers, Team and Data health).
  No arrows other than, at most, one straight left-to-right line.
- **A hierarchy inside each part.** One *key number* leads each part and is drawn
  larger; the rest are *supporting numbers*.
- **Numbers that belong to the whole business sit outside the parts.** Revenue
  invoiced and Net margin are shown above the parts, with the generated sentence.

| Part | Question it answers | Key number | Supporting numbers |
|---|---|---|---|
| Whole business | — | Revenue invoiced · Net margin | — |
| Demand | Is work coming in, and what does it cost to get? | Inbound calls | Cost per booked job · Marketing % of revenue · New customers |
| Booking & sales | Is that demand being booked and sold? | Calls booked | Missed calls · Bought leads never called · Replacement close rate · Avg replacement sale |
| The work | Is the work getting done, and done well? | Jobs completed | Avg service ticket · Callbacks (30-day) · Revenue by kind of work |
| Cash | Is the work turning into cash? | Cash collected | Collected / invoiced · Days to get paid |
| Profit | What is left once the work is paid for? | Gross margin | Overhead % of revenue |
| Customers | Are customers staying and coming back? | Active agreements | Returning-customer revenue · Agreement renewals · Agreements sold on visits · Replacement leads set by techs |
| Team | Is there enough of the team, and is the work landing well? | Revenue per technician | Technicians working · Jobs per tech per day |
| Data health | How far to trust this picture | Ledger vs field revenue gap | Jobs never invoiced · Invoices without a tech · Likely duplicate customers |

### The layout: how much / how well (chosen from eight proposals)

**Decided:** the Overview is proposal 6, without its 12 monthly squares. The
prototype now carries only that layout; the other seven and the "Layout proposal"
switcher were removed (they are in the history of `claude/sleepy-planck-nehp1g`).
The squares were dropped because they filled the "how well" column with red for
measures such as cost per booked job, which tend to rise as a business grows anyway.
The change against the comparison period stays, on the number and on the bar beside
it. The table below records what was compared.

The eight proposals held the same numbers and fit roughly one 1360×860 screen. They
differed in what organises the page and in how a part's health is shown. Versions
1–5 were the first round; 6–8 came from reviewing them.

| # | Name | What organises the page | How a part's health shows |
|---|---|---|---|
| 1 | Scorecard | One row per part: name and question, key number large with a 12-month line, supporting numbers in fixed columns | A bar at the left of the row takes the colour of the key number's change |
| 2 | Pipeline | One straight line of five steps, each leading with its volume (calls → booked → jobs → cash → profit in dollars); Customers, Team and Data health as rows underneath | The step is tinted by how its volume moved |
| 3 | Tiles | Revenue and Net margin on top, then a 4×2 grid of equal tiles | A row of dots per tile, one per measure: green better, red worse, grey unchanged |
| 4 | Heat map | Every measure as a row of 12 monthly squares, coloured against the same month a year earlier | The pattern of squares; the key number is the bold first row of each part |
| 5 | Where each $100 goes | Profit first: a bar splitting each $100 of revenue into doing the work, running the business and what is left, this period against last year; parts grouped under the share they drive | The dollars-per-$100 figure at the head of each group |
| 6 | How much / how well | The $100 bar on top, then one row per part with two key columns that mean the same in every row; 12 monthly squares on the second | A bar beside each of the two key numbers, coloured by its change |
| 7 | Flow columns | The same two key numbers per part as one straight line of steps (plus Customers and Team as two more columns); other numbers beneath each | The step is tinted by its "how well" number |
| 8 | Driver tree | Net profit on the left, split into revenue (jobs × revenue per job), the cost of doing the work and the cost of running the business; every measure is a leaf under the number it moves | Each node carries its own change and monthly squares; leaves name their part |

Proposals 2 and 5 change the hierarchy, not only the layout. In 2 the key number of
each step is a volume, so Booking leads with booked calls (not the booking rate) and
Profit with net profit in dollars. In 5 Marketing % of revenue moves from Demand to
Overhead, because it is part of what running the business costs.

**What the first round showed.** Each of 1–5 is good at one thing: 5 at the result
(why profit moved), 2 at the flow, 1 at structure, 4 at time, 3 at summarising every
measure of a part. Their weaknesses: the scorecard's supporting columns line up but
mean nothing, and its health bar follows one number; the pipeline tints by volume, so
growth paints everything green; the tile dots are an unlabelled verdict; the heat map
is hard for a first-time reader; the $100 grouping below the bar is forced.

**The pair model (6 and 7).** One key number cannot say whether a part is healthy,
so each part gets two, and the two mean the same thing in every row:

| Part | How much | How well |
|---|---|---|
| Demand | Inbound calls | Cost per booked job |
| Booking & sales | Calls booked | Booking rate |
| The work | Jobs completed | Callbacks (30-day) |
| Cash | Cash collected | Days to get paid |
| Profit | Net profit | Gross margin |
| Customers | Active agreements | Agreement renewals |
| Team | Technicians working | Revenue per technician |

No composite score or weights are needed: the two columns are the health reading.
On the mock business the "how much" column is almost all green and the "how well"
column almost all red (days to get paid is the exception), which is the story in one
look: more of everything, each step done less well. The "how much" column read top
to bottom is also the flow (calls → booked → jobs → cash → profit). Data health
drops from a row to a footer strip. In 6 the part's question moves to a hover on its
name to keep rows short.

**The driver tree (8)** takes the $100 idea further: instead of grouping parts under
three shares, it shows the arithmetic. Parts stop being the organising unit (a part's
measures land under different drivers), so each leaf names its part and links to it.
Cash sits in a strip below the tree because it is not part of the profit arithmetic.

The wording describes the business as work flowing between steps. It does not call
it a machine, which reads as if the team were parts.

### How the Overview reads

- **One sentence on top**, generated from the numbers: revenue against the
  comparison, then net margin. For example: "Revenue is up 35% on the same period
  last year, but net margin fell from 6.0% to −1.5%."
- **Each number has its change** against the comparison period. Green means better
  and red means worse, using the metric's own direction: missed calls going up is red.
- **There are no block-level verdicts in words** and no counts of slipping metrics. A
  part's health is carried by its two key numbers (how much, how well).
- **Hovering any number** shows what it means, its value then and now, and the
  published range.
- **Default period:** last 12 months against the 12 before. A whole-business view
  over 90 days is mostly season.

### Judging against the business's own history

Colour comes from the business's own past, never from industry targets. The guides
show why: booking rate is 42% typical, 81% top quartile and 90%+ as ServiceTitan's
target. Judged against vendor targets, almost everything would be red.

Published figures appear as reference. Each is labelled *measured study* or *vendor
or secondary figure*, and any difference in definition is stated next to it. For
example, gross margin here includes field labour, so it reads 15–20 points under the
guides' 50–55%.

## 3. "More in …" pages

The menu is plain: Overview and What changed; then Demand, Booking & sales, The
work, Cash, Profit, Customers and Team; then Data health.

Each part page has, in this order:

1. **The question and a plain explanation** of that part of the business.
2. **Every metric from the Overview**, plus any extra ones for that part, as tiles.
   Each tile shows the change, a reference bar (published range, last year, now),
   how often it is reviewed (daily, weekly, monthly) and who usually watches it.
3. **Charts specific to the part**, for example:
   - cost per job, cost per lead and acquisition cost by channel;
   - booking and missed-call rates by channel, and replacement estimates waiting for
     a decision, by age;
   - revenue by kind of work over time, and by job type;
   - the full cash cycle;
   - the P&L and margin history;
   - agreements, renewal cohorts and revenue per customer;
   - every technician's numbers next to the team's.
4. **Month by month**: every metric on the page across the whole dataset, with the
   typical published range drawn in.
5. **About these measures**: for each metric, what it is, why it matters, what moves
   it, what good looks like (with source and quality), and how it is computed here.

**What changed** lists channels, job types, technicians and business units that moved
at least 15 points further than the business as a whole, with whether the move came
from the number of jobs or the ticket size. **Data health** lists the records that do
not fit the pattern and where the systems disagree.

Nothing on these pages drills down, splits or re-filters an element. That is
Stage 2, and its first part is in the prototype: every number opens the page of its
measure in the catalog (`mock-ui/README.md`, Measures). The global period, comparison and filters at the top apply everywhere.

## 4. Pages are configuration

The pages in sections 2 and 3 are not written into the product. Each is a dashboard
definition in the pack, in the same sense that a measure is a definition: a name, the
question it answers, the dimensions it can be filtered by, and a list of blocks, where
a block is one of a fixed set of kinds (headline, big number, parts of a whole,
scorecard, strip, tiles, breakdown, table, trend, month by month, statement, movers,
about the measures, query) and names the measures and dimensions it shows. The
Overview's layout is the *scorecard* kind; "More in …" is a link a scorecard row
declares.

This follows from the measures being configurable. If a client can add or change a
measure, the pages that show measures cannot be fixed, or the new measure has nowhere
to appear. It puts the same requirements on dashboards as on measures and models:

- no page may assume which dashboards exist; there is a list, an address per
  dashboard, and the menu holds only the ones marked key;
- a dashboard is checked against the catalog, and a block whose measure cannot be
  calculated or cannot be split says so in its place;
- a dashboard has an origin (pack or local), a change history, lineage down to the
  sources and an editor that validates before it saves;
- what a page says about a measure (its short name, the published range, the
  explanatory text) belongs to the measure, so every dashboard says the same thing.

Three things changed in the pages as a result. Charts that are not a measure split by
a dimension (receivables by age, renewal by cohort, the Data health tables) are
*query* blocks with their SQL in the definition. The paragraphs that interpreted the
Cash page are gone: nothing in configuration or the engine could have written them;
the numbers they cited are now measures (open receivables, open payables, days payable
outstanding, cash conversion cycle). And the filters on a page are the ones its
definition declares, not a fixed three.

The prototype's implementation is described in `mock-ui/README.md`, *Dashboards*.

## 5. What Stage 2 will add, and what Stage 1 does to prepare for it

| Stage 2 capability | Stage 1 preparation already in place |
|---|---|
| Drill-down on any element: the records behind it and basic stats | Every number is computed in the browser from record-level facts (`mock-ui/data.json`), so the rows behind any figure are reachable |
| A measure detail page: filters, group by, split, edit | Each metric is one declarative entry: definition, direction, format, references, explanation. A measure page is that entry plus a query editor. Built: the entry's definition now lives in the measures catalog (`mock-ui/measures.js`), the tile keeps the presentation, and the page reads its value from the measure |
| A successful investigation becoming a Stage 1 page | Pages are composed from metric entries and charts, not hard-coded figures |

## 6. Data changes made for Stage 1

New fields in `mock-ui/extract.py`:

| Field | What it is | Why |
|---|---|---|
| Kind of work | Service & repair, Maintenance, Replacement, Commercial. Commercial is taken from the customer type. | The guides' four engines |
| Callback caused | The job that failed, found by a return visit to the same address within 30 days | The source records the return visit, not the job it fixes. All 409 callbacks link to an earlier job. |
| Lead set | A service or maintenance visit followed within 30 days by a replacement estimate at the same address | Tech-generated leads are a core guide metric with no source field. 245 estimates (17%) qualify. |

Still missing, so not shown anywhere:

- **budget**: needed for month-to-date pace;
- **bank or balance-sheet data**: needed for cash on hand;
- **technician end dates**: needed for turnover;
- **clocked hours**: needed for utilisation.

## 7. What the Overview says about the mock business

Last 12 months against the 12 before: revenue up 35%, net margin from 6.0% to −1.5%.

| Part | Reading |
|---|---|
| Demand | Calls +29%; cost per booked job $179 (+22%) |
| Booking & sales | Calls booked 56.8% (−4.8 pts); bought leads never called 31.5% (+8.9 pts); close rate 37.6% (+2.9 pts) |
| The work | Jobs +21%; service ticket $444 (+11%) |
| Profit | Gross margin 29.9% (−6.4 pts) |
| Customers | Agreements 909 → 2,124; renewal rate 62% (−11 pts) |
| Team | Technicians 25 (+39%); revenue per tech $168k (−3%) |

The story: growth bought with margin. Demand and agreements grew fast, leads leaked
in the office, and headcount grew faster than output per head.

Two readings are artefacts of the generator, not findings:

- **Leads set by techs (1.3%).** The generator does not model technicians setting
  replacement leads.
- **Estimates waiting over two months ($1.48M).** The generator leaves many
  estimates undecided.

## 8. Open questions

- The thresholds for green and red are guesses: 1 point for rates, 3% for amounts.
- Revenue per tech at −2.6% stays uncoloured under the 3% threshold. So the planted
  finding (headcount outgrowing output) shows in the numbers but is not flagged.
- Whether each part page should also get its own one-picture summary at the top, the
  same rule as the Overview. Today they open with the tiles.
- Whether the part pages should follow the Overview's pattern (how much / how well).
- Whether a measure that tends to rise as the business grows, such as cost per booked
  job, should be coloured at all on its change against last year.
- Whether a part's health should stay "the direction of its two key numbers" or become a
  composite of all its measures (the dots in the dropped proposal 3 were a step toward that). A
  composite needs weights, and those would be guesses today.
- Dimension attributes are not modelled, so the technician table lost its role and
  tenure columns when it became a *table* block. They return when a dimension can
  carry attributes.
- A measure that goes no finer than a month, read over a period with no whole month in
  it, shows the last whole month. The hand-written Profit page showed the last three.
