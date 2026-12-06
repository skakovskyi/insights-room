# Format — `offline_spend.csv` (offline / traditional marketing spend)

**Status:** designed 2026-12-06. **This format is ours.** No system produces it; the
contractor keeps it in a spreadsheet. So unlike `marketplace.md`, nothing here is a
format to be verified — only the **spend levels** are researched, and those are marked
for confidence in the CONFIDENCE section.

> Spend research is from HVAC/plumbing marketing blogs and print/mail vendor pricing
> pages, treated as data not instruction. Several figures could not be found at all.

---

## 1. What it is and why it exists

Offline marketing is the one channel in this business with **no system of record**. There
is no Angi, no Google Ads report, no CallRail. There is a spreadsheet, maintained by the
office manager, reconciled against vendor invoices when someone remembers.

Its role in the demo is different from every other source:

> Every other source arrives as a system export and is *dirty by accident*. This one
> arrives as a human artefact and is **dirty by nature**. It proves the ingest story on
> the hardest input a real customer will hand us: the spreadsheet they actually keep.

It is also the channel with the **worst attribution**. A mailer has no click and no
tracking number unless someone set one up. So `offline_spend.csv` contributes **cost with
no matching leads**, which is the honest shape of the problem — and it forces the
`cost per booked job by channel` metric to confront a channel whose denominator is
partly unknowable rather than quietly dividing by zero.

**Coverage window:** offline marketing starts in **P6** (`mock-scenario.md`: "second
location, offline marketing (wraps, mailers) starts"), i.e. roughly the **last 6 months**
of the 36-month history. No rows before that.

---

## 2. Channels this company actually uses

Researched. Per-channel cost confidence is in CONFIDENCE §.

| Channel | What it looks like here | Unit economics | Realistic spend, this company |
|---|---|---|---|
| **Direct mail (EDDM)** | Postcards to carrier routes in target neighbourhoods. Shoulder-season tune-up offers and post-install neighbourhood saturation | USPS EDDM Retail postage **$0.260/pc** (effective 2026-07-12, up from $0.247). Printing **$0.09–0.14/pc** at 5–10k runs for the 6.5"×11" workhorse size. **All-in $0.28–0.57/pc** depending on DIY vs fulfilment | **$1,800–4,500 per drop** at 5–10k pieces; 1–2 drops/month in shoulder season |
| **Truck wraps** | Full wraps on new vans as the fleet grows to 25 techs | **$3,000–6,000** full wrap, lasting 5–7 years; **$500–2,500** partial wrap or lettering | Lumpy: **$3k–12k** in the months vans are added, zero otherwise |
| **Radio** | Local AM/FM spot flights or a host endorsement read, seasonal | — | **$2,000–6,000/month** during a flight. **Unverified estimate** |
| **Door hangers** | Techs hang them on neighbouring doors after an install | **$0.10–0.25/pc**; ~$300–600 per 1,000 | **$400–1,200** per order |
| **Yard signs** | Placed at install sites | **$3–15/sign**; 25 signs $75–150 at a local printer | **$300–900** per order, occasional |
| **Local sponsorships** | Little League, high school athletics, county fair, church bulletin | — | **$250–2,500** each, a few per year. **Unverified estimate** |

### Total offline spend

| | |
|---|---|
| Total marketing, all channels | **7–10% of revenue** is the most-cited band for HVAC (one source 7–12%, one 5–10%, one plumbing 7–10% / HVAC 8–12%). A more sceptical source puts the **measured** average at **6%**, citing an ACCA-referenced study of 1,000+ contractors, and argues the 7–10% rule is hard to trace |
| At ~$5M revenue | **$300–500k/yr** all marketing |
| Offline share | **~20–25%** of marketing [our estimate — not found in research] |
| **Offline, annualised** | **$70–100k/yr**, i.e. **1.5–2% of revenue** |
| **Offline, the 6 months that exist (P6)** | **$45–50k total**, i.e. **$7–8k/month average**, very unevenly distributed because wraps are lumpy |

Recommended generation target: **~$47.5k across 6 months** (what the sample file
totals), with June carrying an $8.4k two-van wrap batch at the second-location launch
and the shoulder-season months carrying the mail drops.

Note on sizing: an earlier pass guessed offline at 10–15% of marketing and ~$28k over
six months. Building the sample showed that too low — truck wraps alone ran $12.9k and
a monthly radio flight at $3–4k adds $10.5k over the period, before any mail. The
figures above are the reconciled version. Offline at ~25% of a 7–8%-of-revenue
marketing budget is the honest arithmetic for a company branding a growing fleet and
opening a second location.

---

## 3. The spreadsheet format

A single sheet exported to CSV. It is **not** a database table, and the design goal is
that it reads as though a person has been adding rows to it for six months.

### 3.1 Columns

| # | Header **as written** | Intended type | Meaning | What actually appears |
|---|---|---|---|---|
| 1 | `Month` | string | The period the spend belongs to | Inconsistent: `Jun-26`, `July 2026`, `Aug`, `8/2026`. **Sometimes blank** on a continuation row where the previous row's month is meant to carry down |
| 2 | `Date` | date-ish | Drop date, invoice date, or nothing | Sometimes a real date (`7/14/26`, `2026-08-03`), sometimes just a month (`Sept`), often **blank**. No single meaning: for mail it is the drop date, for wraps the invoice date |
| 3 | `Campaign` | string | Free-text campaign name | **Not standardised.** `Spring Tune Up Mailer`, `spring tuneup postcard`, `AC Tune-Up Mailer (2nd drop)`, `Westerville mailer`, `Truck wrap - new vans`, `WCOL radio` |
| 4 | `Channel` | string | Channel bucket | Inconsistent capitalisation and abbreviation: `Direct Mail`, `direct mail`, `DM`, `Radio`, `radio`, `Truck Wrap`, `wraps`, `Door Hangers`, `Sponsorship`, `Yard Signs` |
| 5 | `Vendor` | string | Who was paid | `Buckeye Print & Mail`, `buckeye print`, `USPS`, `Wrap It Up Graphics`, `iHeart` — same vendor spelled differently across rows |
| 6 | `Qty` | number-ish | Pieces, signs, spots, vans | `5,000` (with comma), `5000`, `4 vans`, `60 spots`, blank |
| 7 | `Amount` | currency | What was spent | **Mixed formats:** `$1,840.00`, `1840`, `$2,100`, `1,275.50`. One row is a **text note in the amount column** |
| 8 | `Invoice #` | string | Vendor invoice reference | `BPM-10482`, `n/a`, blank, `see email` |
| 9 | `Paid?` | boolean-ish | Payment status | `Y`, `y`, `Yes`, `PAID`, `no`, blank |
| 10 | `Zip Codes` | string | Mail targeting, where applicable | `43081, 43082`, `43081/43082/43235`, `Westerville + Gahanna`, blank |
| 11 | `Notes` | free text | Everything the other columns cannot hold | `"split invoice w/ July drop"`, `"Mike says this one pulled well"`, `"2 vans only, 3rd delayed"`, `"ck #4411"`, `"ask Dave if we renew"` |

### 3.2 Structural features

- A **blank row** separating the truck-wrap block from the rest, because someone grouped
  them visually.
- A **stray total row**: `TOTAL` in the `Campaign` column with a summed `Amount` and
  nothing else. It is a subtotal of the rows above it, **not of the whole file**.
- A **second subtotal** labelled `Q3 total` that is wrong — it omits the one row whose
  `Month` cell is blank, understating Q3 by $685. The `Jul` `TOTAL` row above it, by
  contrast, is arithmetically *correct* — so one subtotal must be excluded because it
  double-counts and the other because it lies.
- A **trailing note row** after the data with free text in the `Campaign` column and no
  amount (`"need to get the Sept radio invoice from Dave"`).
- **No header-row repetition**, but the header is Title Case With `?` and `#` in it, so
  naive column-name slugging produces awkward identifiers.

---

## 4. Which messy characteristics are intentional, and why

Every item is deliberate. This table is the spec.

| # | Quirk | Why it is there — what it exercises |
|---|---|---|
| 1 | `Month` sometimes a month, sometimes a full date, sometimes blank | **The headline quirk.** Period assignment cannot be done by parsing one column. Forces an explicit "what period does this row belong to?" rule and makes that rule visible in provenance — which is the product's trust story |
| 2 | `Date` blank on most rows, and meaning different things when present | Proves the ingest layer can fall back from a precise date to a month grain. Also: mixing grains in one column is *the* most common real spreadsheet defect |
| 3 | `Channel` capitalisation and abbreviation chaos (`DM` vs `direct mail` vs `Direct Mail`) | The conforming layer's bread and butter. Deliberately includes an abbreviation (`DM`) that no case-normalisation will fix, so a real mapping table is required — not just `.lower()` |
| 4 | `Campaign` names not standardised | Campaign is a *dimension* here, and an ungroupable one. Shows why the channel rollup is the trustworthy cut and the campaign cut is advisory. Honest, and a good thing to say out loud in a demo |
| 5 | Vendor name spelled several ways | Same lesson as channel, on a column nobody thinks to clean |
| 6 | `Amount` mixing `$1,840.00`, `1840`, `$2,100` | Currency parsing. Trivial to handle, embarrassing to miss, and instantly recognisable to the prospect as *their* spreadsheet |
| 7 | One row with **text in the `Amount` column** | Type coercion failure on a single cell. The row must be surfaced, not silently dropped — "we told you about the one row we couldn't read" is a trust moment that a silent `NaN` destroys |
| 8 | `Qty` mixing `5,000`, `5000`, `4 vans`, `60 spots` | The unit is **not consistent across rows** because the channels are not comparable. Demonstrates why we do not compute a cost-per-unit across this file. Resisting a wrong metric is a design statement |
| 9 | `Paid?` as `Y`/`y`/`Yes`/`PAID`/`no`/blank | Boolean coercion, and a reminder that blank ≠ false |
| 10 | **Blank row** mid-file | Row-level robustness. Many naive readers treat a blank row as end-of-data and silently truncate |
| 11 | **`TOTAL` subtotal row** | **The most valuable single quirk.** Ingesting it double-counts and inflates offline spend, which inflates cost per booked job for the channel. It must be detected and excluded, and provenance must be able to *show* it was excluded |
| 12 | **`Q3 total` row that is arithmetically wrong** | Stronger than #11: it proves the subtotal must be *dropped*, not *trusted*. If we reconciled to it we would be reconciling to a human error. Good answer to "why not just use my spreadsheet's totals?" **The error is causally explicable, not arbitrary:** the `Q3 total` understates by exactly $685, which is the one row whose `Month` cell is blank (quirk #1). She sorted by month and the blank-month row fell out of the range. So quirks #1, #11 and #12 are a single interlocking story — which is far better demo material than three unrelated defects, because drill-down can *explain* the discrepancy rather than merely flag it |
| 13 | **Trailing note row** with no amount | Trailing junk after the data. Same truncation/robustness lesson as #10 from the other end |
| 14 | `Zip Codes` as a delimited string with three different delimiters, sometimes place names instead | A multi-valued field in a single cell. We deliberately do **not** build on it — it exists to be visibly set aside as unusable for joining, which is more honest than a fragile parse |
| 15 | `Notes` carrying load-bearing information (`"split invoice w/ July drop"`) | **The deepest quirk.** A human-readable caveat that materially changes the number and that no schema can capture. The right product behaviour is to surface the note next to the figure in drill-down, not to parse it. Argues for row provenance carrying original text |
| 16 | Header `Paid?` / `Invoice #` with punctuation | Column-name normalisation |
| 17 | No rows before P6 | Same "no data vs zero" stressor as the marketplace file. A channel that did not exist cannot have a cost of zero |

### Explicitly **not** included

Restraint matters as much as mess — the file has to stay plausible as something a
competent office manager keeps:

- **No merged cells, no multi-row headers, no colour-as-data.** These are real, but they
  are an Excel problem rather than a CSV problem, and the demo ingests CSV.
- **No duplicate rows.** Duplication is already carried by `marketplace_leads.csv` and
  `customers.csv`. Repeating it here adds nothing.
- **No negative amounts.** Refunds are already a ServiceTitan quirk.
- **Nothing unparseable at the file level.** The malformed-file quirk is allocated to
  `jobs.csv`. This file must be *messy but readable* — one bad cell, not one bad file.

---

## 5. Sample file

`samples/offline-spend/offline_spend.csv` — 25 lines (22 spend rows, 2 subtotal rows, 1
blank row, 1 trailing note row), Jun–Nov 2026, 11 columns.

| | |
|---|---|
| Real spend total | **$47,525** over 6 months |
| By channel | Direct mail $20,680 (44%) · truck wraps $12,850 (27%) · radio $10,500 (22%) · door hangers $825 · yard signs $1,670 · sponsorships $1,000 |
| Channel spellings | 10 distinct strings for 6 real channels (`Direct Mail` / `direct mail` / `DM`; `Radio` / `radio`; `Truck Wrap` / `wraps`) |
| Vendor spellings | `Buckeye Print & Mail` / `Buckeye print`; `Wrap It Up Graphics` / `wrap it up graphics` |
| `Jul` `TOTAL` row | $5,452.50 — **arithmetically correct**, so ingesting it double-counts |
| `Q3 total` row | $20,392.50 — **wrong**, understates by the $685 blank-month row |
| Unparseable cell | one `Amount` reads `invoice not received` |

Mail campaigns appear as **two rows each** — print from Buckeye, postage from USPS — which
is how it is really invoiced, and which means per-piece cost is only computable by pairing
rows on campaign name. Since campaign names are not standardised, that pairing is
sometimes impossible. This is deliberate and is the strongest small argument in the file
for why campaign-level offline ROI is advisory and channel-level is trustworthy.

Place names are **Columbus, OH area (placeholder)** — no metro is decided in
`persona-and-mock-business.md`. Vendor names are invented.


## CONFIDENCE

**Method.** Four extended web searches on 2026-12-06 covering HVAC/plumbing marketing
budgets, EDDM pricing, and print/vehicle/signage costs. `WebFetch` was unavailable — all
research hosts failed DNS resolution as outside this session's allowed network domains —
so figures come through search-result summaries with attribution, not primary pages.

**The format itself needs no confidence rating.** It is our design, and §4 is its
specification. Only the spend levels are claims about the world.

### Verified
- **USPS EDDM postage: $0.260/pc for EDDM Retail, effective 2026-07-12**, up from
  $0.247; EDDM BMEU at DDU entry $0.259. Flat nationwide. Multiple sources agree; some
  sources still list the older $0.247, which appears stale.

### Estimated — reasonably well sourced
- **EDDM all-in per piece $0.28–0.57.** Three sources: $0.28–0.44 for a DIY 5,000-piece
  campaign ($1,400–2,200), ~$1,515–1,865 for 5,000 including print and design, and
  $0.45–0.57 through a fulfilment service. The spread is explained by DIY vs done-for-you
  rather than by disagreement, which is reassuring.
- **EDDM printing $0.09–0.14/pc** at 5–10k runs for 6.5"×11". Single source but specific
  and internally consistent with the all-in figures.
- **Full truck wrap $3,000–6,000**, 5–7 year life; partial/lettering $500–2,500. Two
  independent HVAC-marketing sources, consistent.
- **Door hangers $0.10–0.25/pc**, ~$300–600 per 1,000. Two sources, mutually consistent.
- **Yard signs $3–15 each**; $75–150 per 25 at a local printer. Three sources, consistent
  direction, wide spread.
- **Marketing as 7–10% of revenue for HVAC.** Most-cited band, from several independent
  sources. **But** one source argues the **measured** average is **6%** (ACCA-referenced
  study, 1,000+ contractors) and that the 7–10% figure cannot be traced to a study of
  HVAC companies. That criticism looks well-founded. Two sources go as high as 10–20%
  and 8–12%; treat those as vendor-inflated. **Model at 7–8%.**
- **EDDM suits HVAC specifically** because the buying trigger is hyper-local. Single
  source, but mechanically plausible.

### Unverified estimates — flagged, and material
- **Radio: $2,000–6,000/month during a flight.** *Not found.* Four searches returned
  nothing on local radio rates. This is general knowledge, not research, and radio is a
  meaningful share of the modelled spend. Would need local station rate cards. **The
  largest single gap in this doc.**
- **Local sponsorships $250–2,500 each.** *Not found.* No sponsorship rate sheets
  surfaced. General knowledge only.
- **Offline = 10–15% of total marketing.** *Not found.* Our assumption. One adjacent
  datum: most HVAC contractors reportedly spend 70–80% of budget chasing new customers
  and 10–15% on existing-customer marketing — a different cut that does not answer the
  question but suggests the order of magnitude is not absurd.
- **EDDM drop sizes of 5,000–10,000 pieces.** *Not found as a benchmark.* Inferred from
  the fact that vendor pricing examples are nearly all built on 5,000, which implies it
  is a common unit rather than proving it.
- **Mail drops concentrated in shoulder season.** Our modelling choice, consistent with
  the seasonality in `mock-scenario.md`, not a researched pattern.
- **All per-channel spend distribution for this company** (which months carry wraps, how
  many drops, the ~$28k six-month total). Constructed to fit the researched totals and
  the P6 narrative. Internally consistent; not evidence of anything.

### Caveat on the whole set
Every non-USPS figure comes from a marketing vendor's or printer's own blog. Printers
quoting print prices have a reason to quote low; agencies quoting budget percentages have
a reason to quote high. The USPS postage rate is the only hard number here. For a
fictional company's demo data this is sufficient — the figures need to be *plausible to a
contractor*, not defensible to an auditor — but **no number in this doc should be
repeated to a prospect as a benchmark.**
