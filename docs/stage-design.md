# Stage 1 design: showing the business

The three stages in `meta-plan.md` §0 are the services the product delivers. They
are not parts of the interface, and the menu is not organised by them.

| Stage | Service | Status |
|---|---|---|
| 1 — Show | The business's own data, laid out so an owner understands its state at a glance | **Built in the prototype** |
| 2 — Investigate | Drill-down on any element of a page (the records behind it, basic stats), and a measure detail page with every filter, grouping and split, similar in spirit to Metabase *Questions* | Next. Not in the prototype |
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

The Overview draws exactly that, as one picture:

```
 Demand ─calls→ Booking & sales ─booked→ The work ─invoiced→ Cash ─collected→ Profit
   ↑ returning customers                  ↙ agreements, leads    ↑ technicians
 Customers                                          Team              Data health
```

| Block | Question it answers | Numbers on it |
|---|---|---|
| Demand | Is work coming in, and what does it cost to get? | Inbound calls · Marketing % of revenue · Cost per booked job |
| Booking & sales | Is that demand being booked and sold? | Missed calls · Calls booked · Bought leads never called · Replacement close rate · Avg replacement sale |
| The work | Is the work getting done, and done well? | Revenue by kind of work · Jobs completed · Avg service ticket · Callbacks (30-day) |
| Cash | Is the work turning into cash? | Revenue invoiced · Collected / invoiced · Days to get paid |
| Profit | What is left once the work is paid for? | Gross margin · Overhead % of revenue · Net margin |
| Customers | Are customers staying and coming back? | Active agreements · Agreements sold on visits · Agreement renewals · Replacement leads set by techs · Returning-customer revenue |
| Team | Is there enough of the team, and is the work landing well? | Technicians working · Revenue per technician · Jobs per tech per day |
| Data health | How far to trust this picture | Ledger vs field revenue gap · Jobs never invoiced · Invoices without a tech · Duplicate customers |

The arrows carry the period's flow: calls, booked calls, revenue invoiced, cash
collected, the share of revenue from returning customers, and the number of
technicians.

The wording describes the business as work flowing between steps. It does not call
it a machine, which reads as if the team were parts.

### How the Overview reads

- **One sentence on top**, generated from the numbers: revenue against the
  comparison, then net margin. For example: "Revenue is up 35% on the same period
  last year, but net margin fell from 6.0% to −1.5%."
- **Each number has its change** against the comparison period. Green means better
  and red means worse, using the metric's own direction: missed calls going up is red.
- **The five largest moves** are marked with a bar at the edge of the number. There
  are no block-level verdicts and no counts of slipping metrics.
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
Stage 2. The global period, comparison and filters at the top apply everywhere.

## 4. What Stage 2 will add, and what Stage 1 does to prepare for it

| Stage 2 capability | Stage 1 preparation already in place |
|---|---|
| Drill-down on any element: the records behind it and basic stats | Every number is computed in the browser from record-level facts (`mock-ui/data.json`), so the rows behind any figure are reachable |
| A measure detail page: filters, group by, split, edit | Each metric is one declarative entry: definition, direction, format, references, explanation. A measure page is that entry plus a query editor |
| A successful investigation becoming a Stage 1 page | Pages are composed from metric entries and charts, not hard-coded figures |

## 5. Data changes made for Stage 1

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

## 6. What the Overview says about the mock business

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

## 7. Open questions

- The thresholds for green and red are guesses: 1 point for rates, 3% for amounts.
- Revenue per tech at −2.6% stays uncoloured under the 3% threshold. So the planted
  finding (headcount outgrowing output) shows in the numbers but is not flagged.
- Whether each part page should also get its own one-picture summary at the top, the
  same rule as the Overview. Today they open with the tiles.
