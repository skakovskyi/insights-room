# Persona and Mock Business

**Status:** draft · figures below are general-knowledge estimates and need validating
against real conversations, not treated as researched.

---

## 1. Vertical: residential home services

HVAC, plumbing, electrical, roofing. The reason this works isn't only that they're
non-technical — it's **structural**, and it's the actual wedge:

A home services business of any size runs on several systems that don't talk:

| System | Typical | Holds |
|---|---|---|
| Field service management | ServiceTitan, Housecall Pro, Jobber, FieldEdge | jobs, invoices, techs, customers |
| Call tracking | CallRail (near-universal) | calls, source attribution, recordings |
| Ad platforms | Google Ads, Local Services Ads, Meta | spend by campaign |
| Accounting | QuickBooks, almost always | P&L, payroll, costs |
| Memberships | often inside FSM, sometimes separate | service agreements |

Each has its own reports. **None can answer a question spanning two of them.** So the
offer isn't "analytics for HVAC" — it's:

> **the numbers your software can't give you, because they span systems.**

Cost per booked job by channel needs call tracking + FSM. True job profitability
needs FSM + QuickBooks. Member lifetime value needs agreements + job history. These
are the questions owners actually care about and literally cannot get today.

That's also a direct match for the architecture: multi-source ingest with a
conforming clean layer, and row provenance to answer *"why doesn't this match
QuickBooks?"* — which in a business that distrusts dashboards is what earns trust.

## 2. Size: I'd move the floor up

Your logic — $1k/month has to be affordable — is right, but affordability isn't the
binding constraint. **Pain is.**

| Revenue | Shape | Verdict |
|---|---|---|
| < $2M | 4–6 trucks, owner still in the field, lives in FSM's built-in reports | Too small. $12k/yr against ~10% margins is 10–25% of profit — they'd feel it, and the decision is the owner's gut |
| **$3–10M** | 15–40 trucks, a GM or ops manager who isn't the owner, $150–500k/yr marketing spend, 3–4 disconnected systems, someone doing it in spreadsheets | **Target.** $12k/yr is a rounding error against the marketing budget, and the pain is someone's actual job |
| $20M+ / PE-backed | has an analyst or a BI tool | Different sale (§4) |

Two things change above ~$3M that matter more than budget:

**There's a buyer who isn't the owner.** A GM or ops manager whose job includes
knowing these numbers, who is currently doing it by hand. That person becomes your
champion, and they can articulate the pain. Below that size you're selling to an
owner's intuition.

**Marketing spend is large enough that attribution has real money attached.** At
$300k/yr of ad spend, a 15% misallocation is $45k — which makes $12k obviously worth
it. At $1M revenue the ad budget might be $60k and the argument is much weaker.

So: **$3–10M revenue, 15–40 field techs, no in-house analyst but someone doing it
manually.**

## 3. Seasonality is a product requirement, not a detail

HVAC especially is wildly seasonal — summer cooling, winter heating, dead shoulder
seasons. Consequence:

**Month-over-month comparison is meaningless to them. Year-over-year is everything.**
June vs. May tells you nothing; June vs. last June is the whole conversation.

So `compare` in a View isn't a nicety for this persona — it's the primary way every
number gets read, and "same period last year" has to be first-class. That falls out
of the persona and it's cheap to honour early.

## 4. The "backup analytics for large operators" idea

Worth parking rather than pursuing. Two problems:

**Nobody buys redundancy as redundancy.** The intelligence-agency analogy works for
institutions with mandates to duplicate; a business buys a second tool because it
does something the first can't, not for overlap. The pitch that *does* work on them
is "your analyst spends most of their time on data plumbing, we remove that" — a
real pitch, but a different one.

**They'll probe what you don't have yet.** A company with an analyst asks about SLA,
security posture, roadmap, and reference customers. Save them for when those answers
exist.

## 5. Mock business

Deliberately mid-range of the target, so it reads as recognisable to anyone in the
band.

```
~$5M revenue · residential HVAC + plumbing · one metro, two locations
25 field techs · 3 CSRs · GM who is not the owner
```

Revenue mix — the mix matters because the economics differ sharply across it:

| Line | Share | Character |
|---|---|---|
| Service / repair | ~45% | high volume, low ticket, where agreements get sold |
| Replacement / install | ~40% | low volume, high ticket, drives the revenue line |
| Maintenance agreements | ~15% | recurring, the retention story |

### Sources (four — enough to prove the conforming layer, not absurd)

1. **FSM export** — jobs, invoices, job type, tech, customer, timestamps
2. **CallRail export** — calls, source/campaign, duration, booked flag
3. **Google Ads export** — spend by campaign by day
4. **QuickBooks export** — P&L lines, payroll

### Metrics (= the offer, implemented = Pack v0)

Chosen to be what a GM actually asks, and to exercise the model's range:

| Metric | Exercises |
|---|---|
| Revenue by job line | flow, SUM |
| Average ticket by job line / by tech | ratio, mergeable `{revenue, jobs}` |
| **Cost per booked job by channel** | **flow ratio spanning two sources** — the moment no system of theirs can match |
| Booked call rate | ratio `{booked, calls}`, the CSR coaching metric |
| Revenue per tech per day | flow + dimension, the tech coaching metric |
| **Active agreements** | **stock metric** |
| **Agreement member months** | the §5.9 case, on real-feeling data |
| Agreement attach rate on service calls | ratio across job lines |
| Gross margin by job line | spans FSM + QuickBooks |
| Callback / warranty rate by tech | ratio, quality signal |

Note the coherence: this set naturally needs flow, stock, ratios with mergeable
state, cross-source joins, and member months. The persona exercises the model we
designed without being contrived to.

### Deliberate mess in the mock data

Per the meta plan — pristine data can't demonstrate the differentiators. All of
these are realistic for this vertical:

- Job types spelled inconsistently across the period ("AC Repair", "A/C repair", "ac-repair")
- Tech names entered differently in FSM vs. payroll
- CallRail attribution missing or `unknown` on a chunk of calls
- Duplicate customer records
- One day's FSM export arrives malformed
- One file uploaded twice
- A handful of invoices with negative amounts (refunds) that shouldn't count as revenue

## 6. Open

- **Validate the size band [R]** — my margin and ad-spend figures are general
  knowledge, not research. The first few conversations will say whether $3–10M is
  right or whether the floor is higher still.
- **Which FSM to target first [R]** — ServiceTitan dominates the upper band and has
  an API; the cheaper tools are CSV-export-only. This decides whether the demo's
  ingest story is "scheduled API pull" or "file drop", and file drop is both easier
  and more honest to what v1 will do.
- **Whether to niche to HVAC only [R]** — one trade makes the Pack sharper and the
  sales message tighter; multi-trade widens the list. Probably start HVAC-only and
  widen once the Pack is proven.
