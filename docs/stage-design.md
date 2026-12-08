# Stage design: monitor, investigate, simulate

How the product presents a business across the three stages in `meta-plan.md` §0.
This replaces the dashboard list in `pack-v0-metrics.md` §9–11 (D1–D7) as the
information design. The metric definitions in that document still stand.

The prototype is in `mock-ui/` (the **The business** view).

---

## 1. The decision

**Stage 1 is a picture of the business as one machine, not a set of dashboards.**

The first prototype grouped metrics by the owner's question: Pulse, Demand,
Delivery, Money, Cash, Customers, Growth. The metrics were sound, but the screen was
a set of folders of numbers. An owner had to already know how the numbers relate to
read the state of the business from them.

The two operator guides (*Running an HVAC Business Past $1M* and *How an HVAC
Business Runs*) describe the business differently, and better:

- a call becomes a booked job, the job becomes an invoice, the invoice becomes cash;
- four engines (service, maintenance, replacement, commercial) share one customer base;
- maintenance and service visits find aging systems, which become replacements, and
  the installed customer joins a plan, so the cycle repeats;
- technicians are the scarce resource that powers all of it.

Laid out this way, every metric has a reason to exist: it is measured where it is
produced. About 70% of the guides' recommended scorecard was already computable, so
the change is mostly in how the metrics are arranged, not which ones exist.

## 2. The machine

Seven stations. Five form the main flow, read left to right; two sit underneath and
feed it.

```
 1 ATTRACT ──▶ 2 CONVERT ──▶ 3 DELIVER ──▶ 4 GET PAID ──▶ 5 PROFIT
     ▲  calls in       booked       │  invoiced      collected
     │                              │
     └─ 6 KEEP ◀────────────────────┘ visits sell agreements, find replacements
        (returning customers)      ▲
                         7 CAPACITY┘ technicians power delivery
```

| # | Station | The owner's question | Metrics | Review | Owner |
|---|---|---|---|---|---|
| 1 | Attract | Is demand coming in, and what does it cost? | Inbound calls · Marketing % of revenue · Cost per booked job | daily · monthly · monthly | CSR lead, owner, marketing |
| 2 | Convert | Are we turning demand into booked and sold work? | Missed-call rate · Booked-call rate · Bought leads never contacted · Replacement close rate · Average replacement sale | daily ×3 · weekly ×2 | CSR lead, sales manager |
| 3 | Deliver | Are we doing the work well, and what kind of work is it? | Engine mix · Jobs completed · Average service ticket · Callback rate (30-day) | daily · weekly · weekly | operations, service manager |
| 4 | Get paid | Is the work turning into cash? | Revenue invoiced · Collected vs invoiced · DSO | daily · monthly · monthly | GM, controller |
| 5 | Profit | What is left after the work is paid for? | Gross margin · Overhead % · Net margin | monthly | GM, owner |
| 6 | Keep | Are customers staying and coming back? | Active agreements · Agreements sold on visits · Renewal rate · Leads set by techs · Revenue from returning customers | monthly / weekly | operations, service manager, owner |
| 7 | Capacity | Do we have the people, and are they productive? | Technicians working · Revenue per technician · Jobs per tech per day | monthly · weekly | GM, dispatch |

The arrows carry the flow volumes for the period: calls in, calls booked, revenue
invoiced, cash collected, share of revenue from returning customers, technicians.

## 3. Rules for Stage 1

The test: an owner who has never used the product looks at the page and can say how
the business is doing and why.

1. **One sentence first.** The page opens with a generated statement of the
   business's state: revenue against the baseline, then net margin, then the three
   largest slips and two largest gains, each named by its station. It is rule-based
   from the same metric values, not free text.
2. **Every number sits at its station.** No number appears without the station that
   explains why it exists.
3. **Health is judged against the business's own history.** A station's border and
   status (slipping, improving, mixed, holding) come from each metric's change
   against the comparison period, using the metric's polarity. This keeps the rule in
   `mock-ui/README.md`: *expected* describes the business's normal and does not set a
   target.
4. **Published figures are a reference, labelled by quality.** Each metric shows the
   published range as a band behind its value, with last year as a hollow marker.
   The explanation labels the figure *measured study* (ACCA/Farmington, BLS,
   ServiceTitan's customer data) or *vendor or secondary figure*. The guides
   themselves show why: booking rate is 42% typical, 81% top quartile and 90%+ as
   ServiceTitan's target; callbacks are 3–5% typical against a 1% target. Colouring by
   vendor targets would turn the whole map red.
5. **Definition differences are stated next to the number.** Gross margin here
   includes field labour, so it reads 15–20 points under the guides' 50–55% and
   carries no band. Booking rate undercounts because the booked tag is missed on
   some calls. Plumbing is inside the averages unless the Trade filter is HVAC.
6. **Every metric teaches.** Clicking a metric opens: what it is, why it matters, what
   moves it, what good looks like (with source and quality label), how it is
   computed here, a monthly trend across the whole dataset with the published range
   drawn in, and a way into Stage 2.
7. **Trust is part of the picture.** A box on the map says how far the picture can be
   taken at face value: ledger versus field-system gap, uninvoiced jobs, invoices with
   no technician, the phone-number join. It opens the Signals view.
8. **The review rhythm is a habit, not a mode.** The scorecard from the guides
   (daily huddle, weekly coaching review, monthly business review) is the last block
   on the page: the same metrics grouped by cadence and owner. It teaches who should
   look at what, and how often, without turning the product into an operations tool.
9. **Default period: last 12 months against the 12 before.** A whole-business
   overview read over 90 days is mostly season. Short periods remain available.

## 4. Stage 2: investigating

Investigation starts from any of these:

- a station's **Investigate in …** link, or a metric's **Go deeper**;
- a line in the opening sentence;
- **What moved**: segments (channel, job type, technician, business unit) whose
  revenue moved far from the business as a whole;
- **Signals**: records that do not fit the pattern;
- a free question, which is not yet in the prototype.

The tools are the ones already built: splitting a change into volume and price,
contribution by dimension, a peer strip (one technician against the others), cohorts,
and the cash cycle. The previous views (Demand, Delivery, Money, Cash, Customers,
Growth, Signals) remain as **investigation lenses**. They are no longer the front
door.

## 5. Promoting a Stage 2 result to Stage 1

A useful investigation should not have to be repeated. In the prototype, a segment
found in **What moved** can be pinned with **Watch this on the map**. It then appears
on its station, with its value and change against the baseline:

| Investigated by | Pinned to |
|---|---|
| channel | Attract |
| job type | Deliver |
| technician | Capacity |
| business unit | Profit |

In the prototype a pin is stored in the browser. In the product it is a config entry
(metric × filter × comparison × station) and goes through the same planner as any
metric (`concept-model.md` §6). That is how the map grows from real investigations
rather than from guessed dashboards.

## 6. Stage 3: simulating on the same map

The map is a chain of rates, so a what-if is changing one rate and letting the change
flow downstream:

```
booked jobs   = inbound calls × (1 − missed rate) × booked rate
revenue       = Σ engines: jobs × ticket
jobs ≤ technicians × working days × jobs per tech per day     (capacity bound)
gross profit  = revenue × gross margin
net           = gross profit − overhead
cash          = revenue, lagged by DSO
```

For example, "booking rate +5 points" shows extra booked jobs, the revenue at the
current ticket, whether capacity can absorb them at the current jobs per tech per
day, and the margin effect. It is drawn on the same map beside the actual figures.

A Stage 3 run is a Stage 2 run with a scenario next to it. The investigation explains
what happened; the simulation shows what a change would do, side by side.

A first version needs only the rates already on the map. It does not need a fitted
model: each link is an identity or a stated assumption, and each assumption is
labelled.

## 7. What building it changed in the data

New fields in `mock-ui/extract.py`:

| Field | What it is | Why it was needed |
|---|---|---|
| Engine | Service & repair, Maintenance, Replacement, Commercial. Commercial is taken from the customer type and overrides the job type. | The guides' four engines are the Deliver station's mix. |
| Callback caused | The job that failed, found by a return visit to the same address within 30 days. | The earlier Delivery view credited a callback to the technician who went back, not the one whose job failed. All 409 callbacks link to an earlier job. |
| Lead set | A service or maintenance visit followed within 30 days by a replacement estimate at the same address. | Tech-generated leads are a core guide KPI and no source field carries them. 245 estimates (17%) qualify. |

Still missing, so not on the map:

- **budget**: needed for month-to-date pace;
- **bank or balance-sheet data**: needed for cash on hand and a cash reserve;
- **technician end dates**: needed for turnover;
- **clocked hours**: needed for utilisation, which would replace the jobs-per-day
  proxy.

## 8. What the map says about the mock business

Last 12 months against the 12 before (Dec 2025 – Dec 2026):

| Station | Reading |
|---|---|
| Attract | Calls +29%; cost per booked job up 22% to $179 |
| Convert | Booked-call rate 56.8% (−4.8 pts); purchased leads never contacted 31.5% (+8.9 pts); close rate 37.6% (+2.9 pts) |
| Deliver | Jobs +21%; service ticket $444 (+11%); callbacks 2.6% |
| Get paid | DSO 7.2 days; collection at 100% |
| Profit | Gross margin 29.9% (−6.4 pts); net margin −1.5% from 6.0% |
| Keep | Active agreements 909 → 2,124; agreements sold on 22% of visits; renewal 62% (−11 pts); techs set leads on only 1.3% of visits |
| Capacity | 25 technicians (+39%); revenue per tech $168k (−3%) |

The story it tells: growth bought with margin. Demand and agreements grew fast, but
leads leaked in the office, and headcount grew faster than output per head.

Two readings are artefacts of the generator, not findings:

- **Leads set by techs (1.3%).** The generator does not model technicians setting
  replacement leads.
- **Gross margin swings.** Part of the swing comes from how payroll is posted to the
  ledger (`mock-ui/README.md`, known weakness).

## 9. Open questions

- Station thresholds: 1 point for rates and 3% for amounts are guesses. They should
  be tested on a second synthetic business, or on a real one.
- Whether Capacity should flag *techs growing faster than revenue per tech* as its
  own signal. Revenue per tech is −2.6%, under the 3% threshold, so the planted
  finding reads as "holding steady".
- Free-question entry into Stage 2: how a question resolves to a station, a metric
  and a lens.
- Whether the review rhythm should get a printable weekly and monthly form. That is
  the report idea in `pack-v0-metrics.md` §10.
