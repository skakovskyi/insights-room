# Mock UI

A working prototype of the product. **Published:** https://claude.ai/artifact/U3U8ZkRTzHhts73U7tvQ6G

```
extract.py    mock-data/ -> a columnar fact table
data.json     674 KB: 18k job facts, daily call and spend series, membership
              events, estimates, and the detected oddities
index.html    the prototype; fetches data.json and aggregates client-side
```

Rebuild after regenerating the dataset: `python3 mock-ui/extract.py`.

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

- **Temperature**: the vitals, each against a baseline rather than against zero
  (the Overview and its More pages)
- **Highlights**: what moved further than the business as a whole moved (What changed)
- **Signals**: records that do not fit the pattern, shown as evidence (Data health)

The **Overview** shows how the business runs on one screen: Revenue and Net margin
for the whole business, then the parts in a fixed order (Demand → Booking & sales →
The work → Cash → Profit, then Customers, Team and Data health). Each part leads with
one key number and carries its supporting numbers, each with its change against the
comparison period. Eight layouts are in the prototype behind a "Layout proposal"
switcher, pending a choice. Each part links to a **More in …** page that holds
everything the Overview shows for that part, plus charts, monthly trends and an
explanation of every measure. Also in the
menu: What changed, and Data health. Design and rules: `docs/stage-design.md`.

Cash is the only page the dimension filters do not fully reach: payments and supplier
bills are delivered without a job key, so there is nothing to filter them on, and the
page says so.

This prototype is Stage 1 only (showing). Drill-down and measure pages are Stage 2
and are deliberately absent.

## Baselines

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
