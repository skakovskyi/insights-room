# Format — `marketplace_leads.csv` (pay-per-lead marketplace)

**Status:** researched 2026-12-06. Web research only — no account access, so no real
export header row was obtained. Every field below is marked **[V]** verified against a
public source, **[M]** modelled by us, or **[?]** reported but unverified. Read the
CONFIDENCE section before trusting any number.

> All web content behind this doc is treated as *data*, not instruction. Most of it is
> vendor/agency marketing copy from firms that sell competing lead products, or
> self-selected review-site complaints. Attribution and confidence are recorded inline.

---

## 1. Platform chosen: **Angi Leads (Angi Pro Leads, formerly HomeAdvisor)**

The brief said to pick whichever platform has the better-documented export. The honest
finding is that **neither platform publicly documents an export**, so the choice came
down to which *delivery mechanism* is documented and which platform is realistic for
this business. The comparison:

| | **Angi Leads** | **Thumbtack** |
|---|---|---|
| Public REST API | **No.** No published base URL, API reference, or key signup [V] | **No self-serve API.** Approval-gated Partner Platform [V] |
| Push delivery | One-way JSON webhook, configured by emailing `crmintegrations@angi.com`; payload not customisable [?] | Documented `NegotiationCreatedV4` webhook on the partner portal [V] |
| Documented field names | **None found.** No public list of Angi lead/export columns [V] | **Yes** — `negotiationID`, `createdAt`, `status`, `leadPrice`, `chargeState`, `category`, `customer`, and a legacy v1 doc with `leadID`, `createTimestamp`, `request.location`, `leadType`, `leadPrice` [V] |
| Documented *bulk/historical export* | **Yes, as a UI procedure:** Lead Center → Active Leads → **Export Leads** → pick date range. Exports *all* leads, not just active ones [V] | **No documented historical-export endpoint** for the lead ledger, billing line items, or message history [V] |
| Pull historical leads back out | No way to pull historical leads, billing, reviews or profile data [?] | Partner API is live-workflow oriented, not export oriented [V] |

**Chosen: Angi Leads.** Three reasons, in order of weight:

1. **The export mechanism is the thing we ingest, and only Angi has one documented.**
   Thumbtack's better documentation is of a *live partner API* that we would not be
   using. For a file-drop demo, a documented "click Export Leads, choose a date range"
   path is worth more than a well-documented webhook we cannot reach. This also matches
   the project's stated ingest story (`persona-and-mock-business.md` §6: file drop is
   "both easier and more honest to what v1 will do").
2. **Market fit.** Angi/HomeAdvisor is the dominant pay-per-lead marketplace in
   residential HVAC and plumbing at the $3–10M band; Thumbtack's mix skews smaller and
   broader (cleaning, events, wellness, odd jobs) [V on Thumbtack's own category mix].
   An Angi contract is the more recognisable artefact to put in front of this prospect.
3. **The scenario already plants it.** `mock-scenario.md` P5 ("Angi marketplace added")
   is built around this channel. Switching to Thumbtack would mean rewriting the phase.

**Where Thumbtack still helps us:** because Angi publishes no field list, the field
*semantics* below borrow Thumbtack's documented vocabulary wherever the two platforms
model the same concept — notably `leadPrice` → `Lead Fee`, `chargeState` → `Credit
Status`, and the `status` enum shape. Those borrowings are marked **[M→TT]**.

---

## 2. What it is, and its role in the demo

A pay-per-lead marketplace. The homeowner describes a job on Angi; Angi sells that
enquiry to contractors as a **lead**, charged whether or not the job is ever won. The
contractor's inventory is leads, not clicks and not calls.

Its role here is adversarial, and it is the single most important source for the pitch:

> Marketplace leads have the **lowest cost per lead** of any paid channel and the
> **worst cost per booked job**. The ad platform's own report cannot show this, because
> the booking lives in ServiceTitan and the cost lives at Angi.

This is the `cost per booked job by channel` metric in `persona-and-mock-business.md`
§5 — the flow ratio spanning two sources. Marketplace is the channel that makes it bite.

**Coverage window:** the channel starts in P5 (`mock-scenario.md`), i.e. roughly the
last 12 months of a 36-month history. **There are no rows at all before that date** —
deliberately, per the scenario's "a channel starts mid-history" stressor.

---

## 3. Delivery mechanism and frequency

| | |
|---|---|
| Mechanism | Manual CSV export from the Angi Pro web UI: **Lead Center → Export Leads → date range** [V] |
| Who does it | Office manager or GM. Not automated; there is no API to automate it with [V] |
| Frequency (modelled) | **Monthly**, a few days after month end, when the Angi invoice is reconciled [M] |
| Overlap | Exports are **date-ranged by hand**, so consecutive files overlap. The same `Lead ID` appears in more than one file [M — this is where `mock-data-sources.md`'s "one file uploaded twice" quirk naturally lives] |
| Encoding | UTF-8, CRLF, quoted fields. Header row in Title Case With Spaces [M] |
| Not modelled | The one-way JSON webhook and the ServiceTitan "Leads Integration" path, both of which exist [V/?] but produce rows inside ServiceTitan rather than a file we ingest |

---

## 4. Field list

`[V]` verified in a public source · `[M]` our model · `[M→TT]` our model, borrowing
Thumbtack's documented field · `[?]` reported secondhand, unverified.

| # | Column | Type | Conf. | Meaning / notes | Example |
|---|---|---|---|---|---|
| 1 | `Lead ID` | string | [M→TT] | Platform lead identifier. Thumbtack documents `leadID` / `negotiationID`; Angi's visible form is numeric-ish. Modelled as `AL-` + 9 digits | `AL-418833021` |
| 2 | `Lead Date` | datetime | [M→TT] | When Angi created/sold the lead. US consumer format with AM/PM — **not ISO**. Thumbtack documents `createTimestamp` as Unix seconds UTC; Angi's UI is local time, zone unstated | `09/14/2026 7:42 PM` |
| 3 | `Lead Type` | enum | [?] | `Market Match` = shared with competing pros; `Exact Match` = exclusive/appointment-set. HomeAdvisor-era terminology, widely repeated but **not verified in this session** | `Market Match` |
| 4 | `Category` | string | [M] | Angi's top-level trade bucket | `Heating & Cooling` |
| 5 | `Task Name` | string | [M] | Angi's **verbose task taxonomy** — long, punctuation-heavy, and *not* the contractor's own job-type vocabulary. This is the conforming-layer problem in miniature | `Central A/C - Repair / Service` |
| 6 | `Customer Name` | string | [M] | Full name. Angi releases contact detail on purchase, so this is **not** partial. Inconsistent casing, occasional first-name-only | `D. Whitcomb` |
| 7 | `Phone` | string | [M] | Free-form, mixed formatting. **Some are invalid** — the commonest credit reason [V that bad number is a qualifying credit reason] | `(614) 555-0182` |
| 8 | `Email` | string | [M] | **Often blank** (~40% modelled) | `` |
| 9 | `Street Address` | string | [M] | Sometimes blank when the homeowner only gave a ZIP | `1184 Brookmere Dr` |
| 10 | `City` | string | [M] | | `Westerville` |
| 11 | `State` | string | [M] | | `OH` |
| 12 | `Zip` | string | [M] | **Leading-zero hazard** where applicable; some ZIPs fall outside the service area | `43081` |
| 13 | `Interest` | free text | [M] | Homeowner's own description. Short, lowercase, typo-ridden, occasionally empty or useless (`"need a quote"`). Thumbtack documents the equivalent as `request` / job details | `ac not cooling upstairs, unit is 14 yrs old` |
| 14 | `Lead Fee` | decimal | [M→TT] | **What we were charged.** Thumbtack documents `leadPrice`. Formatted with a `$` and thousands separator in the export | `$42.00` |
| 15 | `Pros Matched` | int | [M] | How many contractors the lead went to. **Not present in any real export we found** — added because the shared-lead count is the defining economic feature and the demo needs it visible. Flag as synthetic if fidelity matters | `4` |
| 16 | `Status` | enum | [M→TT] | Lifecycle. Values: `New`, `Contacted`, `Quoted`, `Won`, `Lost`, `Unreachable`, `Credited`. Thumbtack documents a narrower `status` enum (`Open`, `Canceled`, `Picked`) | `Lost` |
| 17 | `Contacted` | Y/N | [M] | Whether anyone here actually reached the homeowner. **Load-bearing** — see §6 | `Yes` |
| 18 | `Won` | Y/N | [M] | Whether it became a job. Redundant with `Status` **on purpose** — and the two disagree on a few rows, which is a realistic reconciliation defect | `No` |
| 19 | `Credit Status` | enum | [M→TT] | `None`, `Requested`, `Approved`, `Denied`. Thumbtack documents `chargeState` | `Approved` |
| 20 | `Credit Amount` | decimal | [M] | Credit issued. **Account credit, not a cash refund** [V]. Blank unless approved | `$42.00` |
| 21 | `Credit Reason` | string | [M] | Free text drawn from the qualifying reasons [V]: bad phone number, wrong ZIP / out of area, wrong task, duplicate lead, charged while paused | `Out of service area` |
| 22 | `Invoice Date` | date | [M] | Billing date. **Lags `Lead Date`** — the join key for reconciling against the Angi invoice, and a deliberate period-attribution trap | `09/30/2026` |
| 23 | `Matched Job Number` | string | [M] | **Blank in the real export.** Our model carries it on won rows only, as the join to `jobs.csv`. In reality this join is fuzzy (name/phone/address) — if the demo wants to show entity resolution, blank this column and force the fuzzy match | `J-104882` |

### Join keys

- `Matched Job Number` → `jobs.csv.number` (clean path)
- `Phone` + `Zip` → `customers.csv` (fuzzy path — the honest one)
- `Invoice Date` month → the Angi line on `gl_transactions.csv` / marketing spend

---

## 5. The economics

### 5.1 Pricing

| Item | Figure | Confidence |
|---|---|---|
| Annual membership / contract | **~$300/yr**, 12-month term, auto-renewing | **Estimated.** Contractor-reported via third-party blogs; Angi publishes no price. Sources cluster at $300; some say $350 |
| HVAC — service call lead | **$15–45** | Estimated. $15–40 (one guide, major metro), $20–50, $25–48 typical |
| HVAC — install / replacement lead | **$30–110** | Estimated. $30–80 (one guide), $45–100, $35–90 |
| Plumbing — service / emergency lead | **$15–50** | Estimated |
| Plumbing — larger job lead | **$40–85** | Estimated |
| Blended, all trades | **$15–100+** | Estimated, wide |
| Price driver | Varies by **task, homeowner location, and demand** | **Verified** — this is Angi's own stated basis, per its billing help page as quoted by a review site |

**Modelling range for this company:** service leads $18–48, install/replacement leads
$55–115, plumbing $16–60. Price should drift **upward** across P5→P6 — rising lead cost
on a maturing channel is both realistic and a good demo beat.

### 5.2 The shared-lead model — the defining feature

- A `Market Match` lead is sold to **3–5 contractors simultaneously** (most commonly
  cited figure; some sources say 3–8, some say 3–4). **Estimated, but convergent across
  many independent sources.**
- Thumbtack's analogue, for calibration: **up to 5 pros contactable in the first 4
  hours** [?].
- Consequence: **speed-to-lead decides the job.** Multiple sources state the first
  contractor to reach the homeowner usually wins, and one claims pros who cannot answer
  within 60 seconds generally lose the lead they paid for. *Estimated — and the 60-second
  figure reads as vendor hyperbole; treat the direction as sound and the number as not.*
- Exclusive-lead comparison: exclusive leads are reported at **27–30%** close vs
  **13–20%** for shared [?] — the cleanest single statement of the shared-lead penalty we
  found, from one vendor that sells exclusive leads.

### 5.3 Refunds and credits

| | |
|---|---|
| Form | **Account credit, not cash.** Money stays on the platform against future lead charges | **Verified** (multiple independent sources agree) |
| Credit expiry | ~6 months | Estimated, single source |
| Window to request | **30 or 45 days** — sources conflict; one reports the signed Lead Credit Guidelines say 30 days from charge while the help centre says the lead must be under 45 days old | Estimated, conflicting |
| Qualifying reasons | Bad/wrong phone number, wrong ZIP (out of area), wrong task, duplicate lead, charged while paused | **Verified** (consistent across sources) |
| **Non**-qualifying | Homeowner never answered; homeowner hired someone else first; homeowner dropped the project | **Verified** (consistent) — and this is the crux: *the most common failure mode is not creditable* |
| Discretion | Issued "in Angi's sole discretion" | Estimated, single source |
| Share of leads credited | **15–22%** | **Weakly estimated — single vendor blog with a headline-shaped claim and no methodology.** Model at the low end, ~8–14% requested and ~60% of those approved |
| Denial experience | Frequent denials widely reported | **Anecdote.** Review sites and a secondhand Reddit citation |

**Verifiable context, worth knowing:** the FTC brought an action against HomeAdvisor
(acquired by Angi in 2017) over its lead-quality representations to contractors;
HomeAdvisor settled in **April 2023**, agreeing to pay **up to $7.2M** back to pros while
neither admitting nor denying the allegations. **Verified** — a public FTC order. This
matters because it establishes that lead-quality complaints are a documented regulatory
matter, not only forum grumbling.

---

## 6. Close-rate benchmarks — the cost-per-booked-job argument

This is the research the pitch rests on, so it gets the most careful treatment.

### 6.1 Collected close rates

**Marketplace / shared leads (Angi, HomeAdvisor):**

| Figure | Source character |
|---|---|
| ~12% | agency blog, paired directly with 18% for Google Ads |
| 9–15% | agency blog |
| 10–20% | several, independently |
| 13–20% shared vs 27–30% exclusive | exclusive-lead vendor |
| 12–20% | lead-source comparison blog |
| 6–10% | lead-source comparison blog (lowest) |
| 8–25% *on leads actually reached*; 15–20% as a planning number | agency blog — **note the denominator** |
| ~8% ("roughly 1 of 10"), from the author's own observation across dozens of contractors | agency blog |
| 11.7% (60 leads → 7 jobs, ≈$486/job) | **r/hvacadvice thread, cited secondhand by a blog. Anecdote; thread not verified.** |
| 5–15% weak speed-to-lead / 15–25% strong systems | roofing cost analysis |

**Paid search (Google Ads):**

| Figure | Source character |
|---|---|
| ~18% | agency blog (same one giving 12% for marketplace) |
| 14–20% | agency blog |
| 15–25% | lead-source comparison blog |
| 18–25% | agency blog |
| 15–30% | lead-cost calculator |
| 20–30% non-branded | agency benchmark page |

**Adjacent, useful for calibration:** Google Local Services Ads (exclusive) **25–35%**;
referrals **30–60%** (one source 40–60%, another 60–75%); repeat customers **50–70%**.

### 6.2 Contact rate — the number that makes the argument work

Close rates are quoted against inconsistent denominators. The gap between "close rate on
leads **reached**" and "close rate on leads **purchased**" is where the money is:

| Figure | Source character |
|---|---|
| Contractors reach only **30–40%** of the leads they pay for; answer rates "consistently below 50%" | exclusive-lead vendor |
| "Half the leads you pay for never answer" | vendor |
| 8 in 10 never answer | vendor (outlier, discount it) |
| 62% of leads don't answer the first call (all inbound, not shared-specific) | vendor |
| Invoca data via *Contractor Magazine*: 27% of calls go unanswered; 47% are real leads rather than vendors or wrong numbers | **trade press citing a named vendor dataset — the best-sourced item here** |

### 6.3 Benchmark we recommend generating against

| Channel | Close rate on **purchased** leads | Confidence |
|---|---|---|
| **Marketplace (Angi)** | **10–12%** | Estimated, well-triangulated. Centre of a 6–20% published spread |
| **Paid search (Google Ads)** | **20%** | Estimated, well-triangulated. Centre of a 14–30% published spread |
| Marketplace contact rate | **~45%** of purchased leads reached | Estimated; published range 30–50% |
| Marketplace close rate *on leads reached* | **~24%** | Derived (0.11 / 0.45) — and reassuringly lands inside the published 8–25% "on leads reached" band |

### 6.4 Cost per booked job — and an important correction to the pitch

Published cost-per-booked-job figures:

| Channel | Figure | Source character |
|---|---|---|
| Marketplace | $400–650 | agency blog |
| Marketplace (Angi) | ~$542 average | one vendor's CAC-by-channel table |
| Marketplace | $175–692 (HVAC, the source's own arithmetic, not a measurement) | agency blog, self-declared |
| Marketplace | ~$486 | the Reddit-derived anecdote |
| Marketplace | $1,000–1,400 (some trades); $1,420 outlier | agency blogs |
| Google Ads | ~$300–400 standard; $400–1,000 non-branded | agency blogs |
| LSA | ~$190 per booked job; ~$116 per booked appointment | agency blogs |
| Referrals | under $50 | CAC-by-channel table |

> ### ⚠️ The naive version of our pitch does not survive arithmetic. Read this.
>
> "Cheap per lead, bad per booked job" is **not reliably true on cost per booked job
> alone**, because marketplace cost per lead is *far* cheaper than paid-search cost per
> lead. Published HVAC paid-search CPL runs **$104** (one 2025 dataset via a secondary
> source) to **$183** (plumbing non-branded), against **$25–90** for marketplace. So:
>
> - Angi: $45 CPL ÷ 11% close = **~$409 per booked job**
> - Google Ads: $120 CPL ÷ 20% close = **~$600 per booked job**
>
> On those inputs Angi looks *better*. The vendor tables that show the opposite
> ($542 vs $300–400) are using a lower blended Google CPL and a lower Angi close rate.
>
> **The defensible form of the argument is the multiplier, not the absolute.** The
> CPL→CPBJ multiplier is **~9x for marketplace and ~5x for paid search**, and that
> ratio holds whatever the absolute CPLs are, because it is just `1 / close rate`.
> State it as: *"your cheapest lead source costs you nine times its headline price by
> the time it becomes a job — twice the markup of your paid search."*
>
> **To make the absolute comparison land too, the generator must also model
> revenue per job, not only count of jobs.** Three levers, in order of defensibility:
>
> 1. **Blended paid search CPL, not non-branded.** The demo's Google Ads channel
>    includes branded and LSA-fed traffic, so a blended $55–75 CPL is realistic and
>    puts paid search at ~$300/booked job against marketplace's ~$409. [M]
> 2. **Mix skew.** Marketplace leads skew to single-system repair and price-shopped
>    replacement, so **lower average ticket**. *This is the lever we most wanted and
>    could* ***least*** *verify* — see CONFIDENCE. Model it modestly (10–20% lower
>    average ticket), not dramatically.
> 3. **Credits reduce spend but not by much**, and crucially not for the dominant
>    failure mode (no answer / chose a competitor) [V]. So the credit column makes the
>    channel look slightly better while the argument survives.
>
> With ticket size modelled, the headline metric becomes **marketing cost per dollar of
> revenue by channel**, which is both more honest and a stronger metric than cost per
> booked job. Recommend the demo lead with cost per booked job (recognisable) and
> drill into cost per revenue dollar (decisive).

### 6.5 The collision with `google-ads.md` — check this before generating

This is not hypothetical. Taking the figures the sibling spec
`docs/formats/google-ads.md` §9 already commits to, against this file's:

| Channel | Cost per lead | Close rate | **Cost per booked job** |
|---|---|---|---|
| Marketplace (Angi) | **$46** (sample average $53, net of 12.9% credits) | 11% | **~$420** |
| Paid search (Google Ads) | **$84** (sample cost per conversion, Search only) | 20% | **~$420** |
| Google LSA | **$71** (sample cost per conversion) | 25–35% | **~$203–284** |

**Marketplace and paid search land on the same number.** If the demo's headline chart is
cost per booked job by channel, the marketplace bar will not be the villain — LSA will be
the hero and the other two will tie. The pitch as written in `mock-scenario.md` P5
("cheap but convert poorly — cost per lead looks great while cost per booked job is
terrible") **will not appear in the data** unless something more is modelled.

Three ways to resolve it, and the generator must pick deliberately rather than discover
this late:

1. **Add revenue per job** (recommended). Marketplace jobs at a 10–20% lower average
   ticket moves the decisive metric to cost per revenue dollar, where marketplace loses
   clearly. Cost: the ticket skew is our weakest-evidenced assumption (see CONFIDENCE).
2. **Lead with the multiplier, not the absolute.** `1 / close rate` is 9x for marketplace
   against 5x for paid search, and that comparison is robust to every CPL input. Cost:
   it is a subtler story to tell on a slide.
3. **Count the whole channel cost.** The ~$300/yr membership, the 7 never-contacted rows
   out of 28, and the CSR time spent racing 3–5 competitors are all real marketplace
   costs that paid search does not carry. Cost: the first is a QuickBooks join and the
   third is not in any data.

Doing (1) and (2) together is the honest version and makes the strongest demo. **Do not
resolve it by quietly lowering the marketplace close rate below the researched 10–12%** —
that would be fitting the data to the pitch, and the one thing a product built on
provenance cannot afford is a planted finding that does not survive a prospect's
arithmetic.

---

## 7. Realistic data quirks to generate

All of these are grounded in the complaint research, and each exercises something.

| Quirk | Share (modelled) | Exercises |
|---|---|---|
| **Shared leads** — `Pros Matched` 3–5 on `Market Match` rows | ~90% of rows are Market Match | The core economic story |
| **Duplicate leads** — same homeowner, same task, within days, charged twice; different `Lead ID` | ~4% | Dedupe logic; a verified credit reason |
| **Re-exported rows** — identical `Lead ID` in two monthly files from hand-picked overlapping date ranges | 1 overlap month | Idempotent ingest; the planned "file uploaded twice" quirk |
| **Out-of-area ZIPs** — outside the metro service area | ~5% | Geographic filtering; a verified credit reason |
| **Wrong task** — plumbing lead billed under an HVAC task, or a trade not offered (e.g. a roofing task) | ~3% | Taxonomy conforming; a verified credit reason |
| **Bad phone numbers** — malformed or disconnected; `Status = Unreachable` | ~6% | The commonest credit reason |
| **Never contacted** — `Contacted = No`, `Status` stays `New`. Nobody called back | ~15% | **Honest and damning.** Part is the lead's fault, part the CSR's. Drill-down can tell them apart, which is a genuine demo moment |
| **Tyre-kickers** — contacted, quoted, lost, `Interest` text like "just getting prices" | ~20% of contacted | Why close rate is low |
| **`Status` / `Won` disagreement** | ~2% | Reconciliation defect |
| **Blank `Email`** | ~40% | Null handling |
| **Blank `Street Address`** | ~12% | Null handling |
| **Credits** — requested on ~12%, approved on ~60% of those | | Negative-amount handling in spend |
| **Lead fee drift upward** across P5→P6 | | Year-over-year on a rising channel |
| **No rows before P5** | | "No data" vs "zero" |

---

## 8. Quirks and gotchas

1. **`Lead Date` is US-format local time with AM/PM, zone unstated.** Every other source
   in the demo is ISO or near it. Parsing this is the point.
2. **`Lead Fee` and `Credit Amount` are currency *strings*** (`$42.00`), not numbers.
3. **Credits are account credits, not cash** [V]. They reduce the *next* invoice, so a
   credit dated September reduces October's spend. Netting them against the lead's own
   month is wrong and tempting.
4. **`Invoice Date` lags `Lead Date`**, sometimes across a month boundary. Choosing
   `Lead Date` for spend attribution and `Invoice Date` for reconciliation gives two
   defensible, different answers — exactly the provenance question the product answers.
5. **The membership fee is not in this file.** ~$300/yr lives in QuickBooks only, so
   true channel cost needs both sources.
6. **Export is date-ranged by hand**, so completeness is never guaranteed and overlap is
   normal.
7. **`Matched Job Number` does not exist in reality.** Our clean join is a fiction. Note
   it, and consider blanking it to force fuzzy matching.
8. **`Pros Matched` also does not exist in reality.** Flag before any claim about fidelity.
9. **`Won` is self-reported by the contractor in the Angi UI** [M], so it is incomplete
   and optimistic — which is itself a reason the data must be joined to ServiceTitan
   rather than trusted.
10. **`Task Name` is Angi's taxonomy, not the contractor's.** It will never match
    `jobs.csv.type`. This is the clearest small illustration of why a conforming layer
    exists.

---

## 9. Sample file

`samples/marketplace/marketplace_leads.csv` — 28 rows, Sep–Nov 2026, all 23 columns.

| | |
|---|---|
| Lead Type mix | 26 `Market Match` / 2 `Exact Match` (93% shared) |
| Total lead fees | $1,492 over 28 leads → **$53 average** |
| Credits | $193 approved (12.9% of spend), 1 denied for a non-qualifying reason, 1 still `Requested` |
| Won | 4 rows — 3 clean plus the deliberate `Status`/`Won` disagreement → **14%** |
| **Cost per booked job** | **$325** net of credits on 4 wins; **$433** on the 3 clean wins |
| Contacted = No | 7 rows (25%) — of which 4 are credited out-of-area / wrong-task / bad-phone rows that were never worth calling |
| Blank `Email` | 11 rows (39%) · blank `Street Address` 4 rows (14%) |

Quirks planted, by `Lead ID`: duplicate (`AL-418830117` → `AL-418871553`, same phone and
address six days apart, second one credited) · out-of-area (`AL-418897340` Mason,
`AL-418986221` Solon) · wrong task (`AL-418891887`, a roofing lead) · bad phone
(`AL-418910775`, `AL-418897340`) · never contacted (`AL-418866421`, `AL-418944902`) ·
`Status`/`Won` disagreement (`AL-418938118` — `Lost` but `Won = Yes` with a job number) ·
repeat customer (`AL-418879006` → `AL-419015002`, Priya Raghunathan, furnace install then
A/C quote — the marketplace lead that came back, and the channel's one redeeming feature).

**Caveats on the sample.** The 14% win rate sits above the 10–12% benchmark in §6.3
because 28 rows cannot resolve 11% — the full generated set should hit the benchmark;
this file is a format exemplar, not a statistical one. The metro is **Columbus, OH
(placeholder)** — no metro is decided in `persona-and-mock-business.md`, and Columbus was
chosen because it has both real heating and real cooling seasons, which the scenario's
seasonality needs. All phone numbers use the reserved `555-01xx` range and all emails use
`example.com`.


## CONFIDENCE

**Method.** Ten extended web searches on 2026-12-06. `WebFetch` was unavailable —
every research host (`developers.thumbtack.com`, `api.thumbtack.com`,
`docs.usehatchapp.com`) failed DNS resolution because they are outside this session's
allowed network domains. So **no primary document was read directly**; everything comes
through search-result summaries with attribution. Allowing those hosts would materially
improve §4 (Thumbtack's documented field list) and nothing else.

### Verified
- Angi has **no public API**; no published base URL, reference, or key signup.
- Angi's CSV export **procedure** (Lead Center → Export Leads → date range; exports all
  leads, not just active). Source is a vendor support guide ~5 years old, so the UI may
  have moved.
- Thumbtack's Partner Platform is **approval-gated** and has **no documented historical
  export endpoint**; its documented lead field names (`leadID`, `createTimestamp`,
  `request.location`, `leadType`, `leadPrice`, `negotiationID`, `status`, `chargeState`,
  `category`, `customer`).
- Credits, **not cash refunds**; the qualifying reason list; and that **never answered /
  hired someone else is not creditable**. Consistent across many independent sources.
- Angi's stated pricing basis: varies by task, location and demand.
- FTC action against HomeAdvisor; **April 2023** settlement, **up to $7.2M**, no
  admission.
- Thumbtack: free membership, pro-set lead prices with platform minimums, 45-day refund
  window, refunds to platform balance by default, and that leads are **not exclusive**.

### Estimated (directionally reliable, numerically soft)
- **All lead prices.** Angi publishes none. Ranges are contractor-reported via blogs
  that mostly sell competing products. Spread is wide ($15–100+) and sources conflict.
- **Membership ~$300/yr.** Single-source-chained; could not confirm $350.
- **Shared with 3–5 contractors.** Convergent across many sources, which is the best
  signal available, but no platform confirmation.
- **Close rates: marketplace 10–12%, paid search 20%.** These are *centres of published
  spreads* (6–20% and 14–30%), not measurements. Every source is a marketing vendor.
- **Contact rate ~45%.** Published 30–50%, all from vendors selling the alternative. The
  one well-sourced adjacent datum is Invoca-via-*Contractor Magazine* (27% of calls
  unanswered; 47% real leads).
- **All cost-per-booked-job figures.** Several sources openly state theirs is their own
  arithmetic from their own close-rate assumption, i.e. not independent evidence.
- Credit expiry ~6 months; request window 30 vs 45 days (sources conflict).
- All offline-to-this-file modelling: export frequency, encoding, header casing, status
  enum, null rates, quirk shares.

### Unverified / anecdote
- **`Lead Type` = `Market Match` / `Exact Match`.** HomeAdvisor-era terminology, widely
  repeated, **not confirmed in this session.** Highest-value cheap fix if anyone has an
  Angi login.
- **The Angi export's actual header row.** Completely unknown. §4's column names and
  order are our construction. One real export would replace most of §4.
- **"Angi credits 15–22% of leads as junk."** Single vendor blog, headline-shaped, no
  methodology. Do not repeat in a sales context.
- **Marketplace leads skew to price shoppers / lower average ticket.** *Sought
  specifically and essentially not found.* The nearest support is a vendor's own
  unmethodologised claim that homeowners who found contractors off-platform paid $340
  less on jobs under $5,000, plus another unsourced claim that pros build 8–15% platform
  fees into quotes. A neutral counter-argument also appeared: Angi prices leads *by job
  size*, which cuts against a simple "cheap leads, small jobs" story. **This is the
  weakest link in the pitch** — model the ticket skew modestly and never present it as
  researched.
- Reddit r/hvacadvice "60 leads → 7 jobs": cited by a blog, thread not located. Anecdote.
- Review-site complaints (scam leads ~15%, price-shopping, denied credits): self-selected,
  and Angi disputes them in the same threads.
- No primary ServiceTitan benchmark breaks booking or close rate **by lead source**. The
  most-cited ServiceTitan booking rates (HVAC 38%, plumbing 43%, typical 42%) are
  **June 2022** data and are *booking* rates on inbound calls, a different metric. Some
  figures circulating as ServiceTitan benchmarks (25–35% close) are recommended
  *targets*, not observations.

### Bottom line
The **direction** is solid and multiply attested: shared marketplace leads close at
roughly **half** the rate of paid search, and that is a structural consequence of selling
the same lead to 3–5 contractors. The **absolute numbers** are all vendor-sourced
estimates. For a sales demo on fictional data this is adequate, provided we never present
a figure as measured — and provided the pitch is framed as the **CPL→CPBJ multiplier**
(~9x vs ~5x) rather than as a raw cost-per-booked-job comparison, which the arithmetic
does not support on its own.
