# Format spec — `google_ads_daily`

Daily campaign performance from **Google Ads** (paid search). One of the four
marketing exports in `docs/mock-data-sources.md` §4.

> **Read this with `google-lsa.md`.** Google Ads and Google Local Services Ads are
> two different products with two different billing units. Paid search is billed
> **per click**; LSA is billed **per lead**. They share the Google Ads account and
> the Google Ads API, and an LSA campaign appears as a row in *this* file, but
> nothing else about them is the same. Conflating them is the single most common
> error in home-services marketing reporting — and a thing our product should get
> visibly right.

---

## 1. What it is and its role in the demo

Google Ads is the paid-search channel: the company bids on queries like
`furnace repair charlotte` and pays when someone clicks. This file is the **cost
side** of the paid-search story.

Its role:

- It is the only source of **marketing spend by campaign by day**. ServiceTitan
  knows revenue; CallRail knows which call came from which campaign; neither knows
  what the click cost.
- Joined to CallRail (`source`/`campaign`) and then to ServiceTitan jobs, it
  produces **cost per booked job by campaign** — the metric named in
  `mock-data-sources.md` as the one none of their systems can produce.
- Its `conversions` column is deliberately *not* the same number as booked jobs.
  Google counts a conversion when a call lasts >N seconds or a form submits.
  ServiceTitan counts a job when a CSR books it. The gap between
  `metrics.conversions` and booked jobs attributed to the same campaign is a real
  and explainable discrepancy, and a good drill-down.

## 2. Delivery mechanism

There are two genuinely different shapes. Both are described; one is recommended.

### 2.1 Option A — Google Ads API (GAQL) → flattened rows  ← **RECOMMENDED**

Google Ads has no "download" endpoint. You issue a **GAQL** (Google Ads Query
Language) query against `GoogleAdsService.SearchStream` and get protobuf/JSON rows
back. For daily campaign performance the query is:

```sql
SELECT
  customer.id,
  customer.descriptive_name,
  customer.currency_code,
  customer.time_zone,
  segments.date,
  campaign.id,
  campaign.name,
  campaign.status,
  campaign.advertising_channel_type,
  campaign_budget.amount_micros,
  metrics.impressions,
  metrics.clicks,
  metrics.ctr,
  metrics.average_cpc,
  metrics.cost_micros,
  metrics.conversions,
  metrics.all_conversions,
  metrics.cost_per_conversion,
  metrics.conversions_from_interactions_rate,
  metrics.search_impression_share
FROM campaign
WHERE segments.date BETWEEN '2026-12-01' AND '2026-12-04'
```

Properties:

- **snake_case dotted field paths**, stable across releases within a version.
- Metrics are **segmented by whatever segment fields you select** — selecting
  `segments.date` is what makes this a *daily* report. Drop it and you get one
  summed row per campaign.
- **No title rows, no total rows, no blank lines.** Every row is data.
- Money is in **micros** (§5). This is the characteristic fingerprint of Google
  Ads API data.
- Versioned: `v23`–`v26` are current as of this writing; field availability
  differs slightly between versions. This spec is written against **v26**.

### 2.2 Option B — Google Ads UI report download (CSV)

In the Google Ads web UI, a statistics table or a Report Editor report can be
downloaded. Verified properties:

- Available formats: **Excel CSV, CSV, TSV, PDF, XLSX, XML, Google Sheets**; the
  Reports page can also email CSV on a schedule.
- Column headers are **human-readable and abbreviated** — `Impressions` is rendered
  as **`Impr.`**; `Cost` is documented as "the total spend for all interactions".
- **Money is in plain account currency**, formatted for the locale — `291.14`, or
  with a currency symbol and thousands separators depending on the export flavour.
  *No micros anywhere.*
- Report Editor **drops rows with zero clicks and zero impressions**, so the total
  row will not equal the sum of visible rows.
- When a segment makes a column's sum meaningless, the summary cell renders as
  **`--`** rather than a number.

Practitioner-knowledge layout (see CONFIDENCE — the exact strings are **not**
verified from Google documentation):

```
"Daily campaign report"                       <- report title row
"Dec 1, 2026 - Dec 4, 2026"                   <- date range row
                                              <- blank line
Day,Campaign,Campaign state,Campaign type,Budget,Impr.,Clicks,CTR,Avg. CPC,Cost,Conversions,Cost / conv.,Conv. rate,Search impr. share
"Dec 1, 2026","Search | HVAC | Heating Repair | CLT",Enabled,Search,320.00,487,31,6.37%,9.39,291.14,2.00,145.57,6.45%,74.21%
...
Total: all campaigns,,,,,,10126,80,...,1013.95,...
```

### 2.3 Recommendation: **Option A (API shape), as CSV**

Reasons:

1. **It preserves the micros quirk.** Micros are the thing that makes Google Ads
   data recognisably Google Ads data, and the brief is right that getting it wrong
   is an instant tell. The UI export erases it.
2. **It is what an analytics platform actually ingests.** Nobody builds a
   production marketing warehouse on hand-downloaded CSVs; they build it on the
   API. A demo whose Google Ads data looks like an API pull looks like a product,
   not a spreadsheet exercise.
3. **It is unambiguous.** No locale-dependent number formatting, no `--`, no
   dropped zero rows, no title rows to skip, no `6.37%`-as-a-string.
4. The mess budget is better spent elsewhere. `mock-data-sources.md` already lists
   nine deliberate data problems; adding "parse a title row" teaches the demo
   audience nothing about the product.

**If you later want the messy-upload flavour**, emit a *second* variant of the same
days in Option B shape (title rows, `Impr.`, `6.37%` strings, a `Total:` row) and
use it as the "customer emailed us a CSV" artefact. The spec above is complete
enough to generate it. Don't make it the primary.

We therefore deliver `google_ads_daily.csv` with **exact GAQL field paths as column
headers**. A pipeline that lands GAQL results into a table does exactly this.

## 3. Frequency and grain

| Property | Value |
|---|---|
| Grain | one row per **campaign × day** |
| Natural key | (`customer.id`, `campaign.id`, `segments.date`) |
| Frequency | pulled daily, usually for a trailing window |
| Expected rows | 7 campaigns × ~1,095 days ≈ **7,700 rows** for the 3-year span |
| Binding | event (daily) |

**Restatement is real.** Google revises recent days — conversions arrive late
(a call on the 1st can be attributed on the 3rd), and invalid-click credits are
applied retroactively. A pull for day D taken on D+1 will not equal a pull for
day D taken on D+30. Production pipelines re-pull a trailing 30-day window daily.
For the mock, generate the settled values; if you want the restatement behaviour,
it belongs in a second version of recent days rather than in the base file.

## 4. Field list

Types are the **Google Ads API types** (`INT64`, `DOUBLE`, `STRING`, `DATE`, enum).

### Account / dimension fields

| Column | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `customer.id` | INT64 | no | Google Ads customer ID, digits only (the UI shows it as `481-233-9057`) | `4812339057` |
| `customer.descriptive_name` | STRING | yes | Account name as set in Google Ads | `Comfort Ridge Home Services` |
| `customer.currency_code` | STRING | no | ISO 4217. **Immutable** once the account is created. Determines what a micro is a millionth *of* | `USD` |
| `customer.time_zone` | STRING | no | IANA timezone ID. **Immutable.** This is what `segments.date` is expressed in | `America/New_York` |
| `segments.date` | DATE | no | The date the metrics apply to. Format **`yyyy-MM-dd`** | `2026-12-01` |
| `campaign.id` | INT64 | no | Stable campaign identifier. Use this for joins, never the name | `20418837712` |
| `campaign.name` | STRING | no | Free text, advertiser-chosen, **renameable in place** | `Search \| HVAC \| Heating Repair \| CLT` |
| `campaign.status` | ENUM | no | `ENABLED` / `PAUSED` / `REMOVED` (also `UNSPECIFIED`, `UNKNOWN`) | `ENABLED` |
| `campaign.advertising_channel_type` | ENUM | no | See §4.1 | `SEARCH` |
| `campaign_budget.amount_micros` | INT64 | yes | Daily budget **in micros** | `320000000` (= $320.00) |

### Metrics

| Column | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `metrics.impressions` | INT64 | no | Times the ad appeared | `487` |
| `metrics.clicks` | INT64 | no | Clicks received | `31` |
| `metrics.ctr` | DOUBLE | no | `clicks / impressions`, as a **fraction, not a percent** | `0.063655` |
| `metrics.average_cpc` | DOUBLE | no | Total click cost / clicks — **returned in micros** despite the DOUBLE type and the missing `_micros` suffix (§5.2) | `9391613` (= $9.39) |
| `metrics.cost_micros` | INT64 | no | Sum of CPC and CPM cost for the period, **in micros** | `291140000` (= $291.14) |
| `metrics.conversions` | DOUBLE | no | Conversions from actions with `include_in_conversions_metric = true`. **Fractional** — Google splits credit across touchpoints | `2.00` |
| `metrics.all_conversions` | DOUBLE | no | All conversions regardless of `include_in_conversions_metric`. **Always ≥ `conversions`** | `3.00` |
| `metrics.cost_per_conversion` | DOUBLE | yes | Cost / conversions, **in micros** (§5.2). Absent/empty when conversions = 0 | `145570000` (= $145.57) |
| `metrics.conversions_from_interactions_rate` | DOUBLE | no | `conversions / interactions`, a **fraction** | `0.064516` |
| `metrics.search_impression_share` | DOUBLE | yes | Impressions received / impressions eligible. **Reported only in 0.1–1.0; anything below 0.1 comes back as `0.0999`.** Empty for non-search channels | `0.7421` |

### 4.1 `campaign.advertising_channel_type` — full enum

`UNSPECIFIED`(0), `UNKNOWN`(1), `SEARCH`(2), `DISPLAY`(3), `SHOPPING`(4),
`HOTEL`(5), `VIDEO`(6), `MULTI_CHANNEL`(7), `LOCAL`(8), `SMART`(9),
`PERFORMANCE_MAX`(10), **`LOCAL_SERVICES`(11)**, `TRAVEL`(13), `DEMAND_GEN`(14).

`12` is absent from the enum — do not invent it.

Our mock uses `SEARCH` and `LOCAL_SERVICES` only.

### 4.2 Useful fields we deliberately omit

`ad_group.name` (adds a grain the demo doesn't use), `segments.device`,
`segments.ad_network_type`, `metrics.phone_calls` / `metrics.phone_impressions` /
`metrics.phone_through_rate` (offline call-extension metrics — tempting for a
home-services demo, but CallRail is our call source of truth and two call counts
that disagree is mess we did not budget for), `metrics.invalid_clicks`,
`metrics.conversions_value` (requires conversion values we are not modelling in
Ads; revenue lives in ServiceTitan).

If you add an ad-group grain later, note that **`campaign` and `ad_group` are
separate resources** — you query `FROM ad_group`, and the campaign fields come
along as attributed resource fields.

## 5. The micros issue — read this before generating a single row

### 5.1 The rule

> **One million micros = one unit of the account's currency.**

The account's currency is `customer.currency_code`. For a USD account,
`cost_micros = 291140000` means **$291.14**. To get currency, divide by
1,000,000. Micros exist so that money is an exact `int64` and never a float.

**Fields in this file that are micros:**

| Column | Micros? | Type |
|---|---|---|
| `metrics.cost_micros` | **YES** | INT64 |
| `campaign_budget.amount_micros` | **YES** | INT64 |
| `metrics.average_cpc` | **YES** (§5.2) | DOUBLE |
| `metrics.cost_per_conversion` | **YES** (§5.2) | DOUBLE |
| `metrics.impressions`, `metrics.clicks` | no — plain counts | INT64 |
| `metrics.conversions`, `metrics.all_conversions` | no — plain counts | DOUBLE |
| `metrics.ctr`, `metrics.conversions_from_interactions_rate`, `metrics.search_impression_share` | no — **fractions in 0–1**, not percents | DOUBLE |

### 5.2 The trap inside the trap

The naming convention is that money fields carry a **`_micros` suffix** — and
mostly they do. But several money-valued *metrics* **do not carry the suffix and
are typed `DOUBLE`, while still being returned in micros**:

- `metrics.average_cpc`
- `metrics.average_cpm`
- `metrics.average_cpv`
- `metrics.cost_per_conversion`
- `metrics.cost_per_all_conversions`

So "divide the `_micros` fields by a million" is **not** a sufficient rule.
`average_cpc` has no suffix, is a float, and still needs dividing. This is the
single most frequently reported Google Ads API confusion ("why is my average CPC
9,391,613?").

See CONFIDENCE: the micros nature of `cost_micros` and `amount_micros` is
**documented**; the micros nature of the suffix-less DOUBLE money metrics is
confirmed by Google's own Ads API support staff on the developer forum but is
**not stated on the field reference pages**, which simply list them as DOUBLE.

### 5.3 Generation rules

1. Model spend as **cents or dollars**, then emit
   `cost_micros = round(dollars * 1_000_000)`.
2. `cost_micros` is an **integer**. Never write `291140000.0`, never write
   `2.9114e8`, never write it quoted.
3. Micros values for a business this size land in the **1e7–1e9** range per
   campaign-day. A `cost_micros` of `291` or `291.14` is the instant tell.
4. Because real costs are whole cents, real `cost_micros` values are **always
   multiples of 10,000** at the campaign-day grain for a USD account. `291140000`
   ✓. `291143271` ✗ — that is a generator that multiplied a float by a million
   without rounding to cents first.
5. Derive, don't invent: `ctr = clicks/impressions`,
   `average_cpc = round(cost_micros/clicks)`,
   `cost_per_conversion = round(cost_micros/conversions)`,
   `conversions_from_interactions_rate = conversions/clicks`. If these don't tie,
   the file is wrong in a way anyone who has read a Google Ads report will see.
6. `average_cpc` and `cost_per_conversion` are micros, so they are also large
   integers. `9391613` ✓. `9.39` ✗.
7. Guard the zero cases: `clicks = 0` → `ctr = 0`, `average_cpc = 0`;
   `conversions = 0` → `cost_per_conversion` **empty**, not `0`.

## 6. Dates and timezones

- `segments.date` is **`yyyy-MM-dd`**, no time component, no timezone suffix.
- The date is expressed in the **account's timezone** (`customer.time_zone`), set
  when the account is created and **immutable** thereafter. There is no way to ask
  for a different timezone in a GAQL query; a report pulled from an account is
  always in that account's timezone.
- Consequence for us: Google Ads days, CallRail days (CallRail timestamps carry
  their own timezone), and ServiceTitan days are **three independently-defined
  calendars**. For one metro on `America/New_York` they agree, which is why the
  mock uses a single-metro, single-timezone business. If a second timezone ever
  enters the scenario, the daily joins stop being exact and that must be a
  deliberate choice, not an accident.
- Related segments, if ever needed: `segments.week` (Monday-anchored, formatted
  `yyyy-MM-dd`), `segments.month` and `segments.quarter` (first-day-anchored,
  also `yyyy-MM-dd`), `segments.hour` (integer 0–23),
  `segments.day_of_week` (enum, `MONDAY`…).
- **Attribution date ≠ interaction date.** `metrics.conversions` on
  `segments.date` is attributed to the date of the *click*, not the date of the
  conversion. There is a parallel family (`metrics.conversions_by_conversion_date`)
  that does the opposite. We use click-date throughout; say so, because a
  conversion count that lags spend by a day or two is otherwise read as a bug.

## 7. Campaign structure for a residential HVAC + plumbing contractor

The structure below follows what home-services PPC practitioners actually
recommend: **one campaign per core service line**, split by repair vs. replacement
and emergency vs. scheduled, plus a cheap brand campaign — **not** one campaign per
season. Seasonality is expressed through budget and bid changes against a stable
campaign set, which is also what makes year-over-year comparison possible.

| `campaign.id` | `campaign.name` | Channel | Role | Seasonal shape |
|---|---|---|---|---|
| 20418837712 | `Search \| HVAC \| Heating Repair \| CLT` | SEARCH | no-heat emergency, highest intent | Nov–Feb peak, near-zero Jun–Aug |
| 20418837713 | `Search \| HVAC \| AC Repair \| CLT` | SEARCH | no-cool emergency | Jun–Sep peak, near-zero Dec–Feb |
| 20418837714 | `Search \| HVAC \| System Replacement \| CLT` | SEARCH | install/replace, highest ticket, highest CPC and CPA | shoulder-heavy (Apr–May, Sep–Oct), plus peak-season failures |
| 20418837715 | `Search \| PLM \| Drain & Sewer \| CLT` | SEARCH | drain cleaning, sewer | flattest of the set; holiday spikes |
| 20418837716 | `Search \| PLM \| Water Heater \| CLT` | SEARCH | repair + replace | mild winter lift |
| 20418837717 | `Search \| Brand \| Comfort Ridge \| CLT` | SEARCH | brand defence — cheap clicks, very high CTR and CVR | tracks total demand |
| 21663094488 | `Local Services - Charlotte` | **LOCAL_SERVICES** | LSA — see §8 and `google-lsa.md` | tracks total demand |

Naming notes:

- The `Trade | Service | Metro` pipe convention is a common agency house style and
  is useful to us because it is **parseable** — a real analytics platform has to
  decide whether to parse campaign names or make the user map them, and a
  structured naming convention lets the demo show both paths.
- `campaign.name` is renameable. `mock-data-sources.md` already plants "job types
  spelled three ways across the period"; a **campaign rename mid-history** is the
  same lesson in the marketing data, and the fix is to join on `campaign.id`.
  Recommended plant: rename `Search | HVAC | AC Repair | CLT` from an earlier
  `HVAC - AC Repair` around the P3/P4 boundary.
- Per the scenario (`mock-scenario.md`), the `LOCAL_SERVICES` campaign should
  **not exist before month 7** (P2 is when LSA is switched on). Rows for it simply
  start mid-history.
- A `PERFORMANCE_MAX` campaign would be realistic for P5–P6 but adds a channel
  whose reporting is deliberately opaque; omitted unless the demo wants that
  argument.

## 8. The `LOCAL_SERVICES` row — the two-products seam

An LSA campaign **does appear in Google Ads campaign reporting** with
`advertising_channel_type = LOCAL_SERVICES`, and its `metrics.cost_micros` is
populated. That is why there is an LSA row in this file at all.

But it is a **pay-per-lead** campaign, so the click-based metrics mean nothing:

- `metrics.cost_micros` — **real**. This is the LSA spend.
- `metrics.conversions` — we model as the **count of charged leads** that day.
- `metrics.impressions` — real; LSA units get far more impressions per dollar than
  search because the ad unit sits at the top of local results.
- `metrics.clicks`, `metrics.ctr`, `metrics.average_cpc` — emitted as **`0`**.
  There is no meaningful cost-per-click for a pay-per-lead product.
- `metrics.search_impression_share` — **empty**.

**This is the trap the demo should spring.** Anyone who sums `metrics.cost_micros`
and divides by `metrics.clicks` across the whole file gets a blended CPC that is
nonsense, because one campaign has cost and no clicks. Any correct implementation
has to segment by `advertising_channel_type`. We should make sure the product does,
and make sure the demo shows it.

**Cross-source tie (deliberate, and worth preserving):** for each day,
`metrics.cost_micros` on the `LOCAL_SERVICES` row = 1,000,000 × the sum of
`ls_api.lead_price` over charged leads for that day in `lsa_leads.csv`, and
`metrics.conversions` = the count of those leads. In the sample files this holds
exactly. Keep it holding — a demo that can reconcile LSA spend to LSA leads is
showing something real.

Caveat, marked: whether Google's LSA campaign cost is **gross of credits or net of
them** is not documented, and practitioners report LSA cost in Google Ads
disagreeing with the Local Services UI. **Our convention: the daily
`LOCAL_SERVICES` cost is GROSS** — credits land later and are not back-dated out of
the daily cost row. See `google-lsa.md` §6 for why that is the more interesting
choice.

## 9. Generation benchmarks

Published home-services PPC benchmarks, with verification marked. **All of these
are vendor/agency publications, not Google.** They are the best available class of
source — agencies publish them from real aggregated accounts — but they disagree
with each other, define "lead" differently, and have a commercial interest in the
numbers. Treat them as a plausible range, not truth.

### Verified (published, multiple independent sources agreeing)

| Metric | Value | Source quality |
|---|---|---|
| HVAC average CPC | **$9.12 – $9.68** | LocaliQ/WordStream-derived, two sources agree; $9.68 AC, $9.30 heating |
| Plumbing average CPC | **~$10.49** | single source, but consistent with "plumbing > HVAC" across sources |
| Home services average CTR | **6.37%** | WordStream 2025 home-services report |
| Plumbing CTR | **4.97%** | WordStream 2025 **and** LocaliQ agree on the same figure |
| HVAC (AC) CTR | **6.43%**; HVAC heating **5.97%** | LocaliQ, 3,211 campaigns |
| HVAC conversion rate | **6.5%** (highest of any industry) / **6.56%** | First Page Sage (121 accounts) and a second dataset |
| Plumbing conversion rate | **7.63%** | single source |
| HVAC cost per lead | **~$104** | 816 contractors |

### Estimated (reasoned from the above; not published as such)

| Metric | Value | Reasoning |
|---|---|---|
| Emergency/repair conversion rate | **10–12%** | one benchmark splits out HVAC Emergency at 10.8% CVR / $10.88 CPC and Plumbing Emergency at 12.2% / $9.69 — plausible, single source |
| Install/replacement CPA | **$120–190** | reported $123.46 HVAC install, $127.74 AC, $129.02 plumbing; replacement campaigns run higher |
| Brand campaign CPC | **$2–4** | not published for this trade; brand CPC is universally a fraction of generic |
| Brand campaign CTR | **12–18%** | not published for this trade; brand CTR is universally multiples of generic |
| Peak-season CPC uplift | **×1.15 – ×1.35** | *not published.* Seasonal CPC variation in this trade is widely asserted and nowhere quantified. Our choice |
| Off-season CPC | **×0.80 – ×0.90** | same — our choice |
| Cold-snap / heat-wave day | **×1.6 – ×2.5 impressions**, budget-capped, impression share collapses | our choice; the mechanism (demand spike → budget cap → impression share falls) is real and is the most legible seasonal signal we can put in the data |
| Search impression share | **55–75%** generic, **88–94%** brand | our choice. Must drop sharply on budget-capped days |
| Monthly paid-search spend | **$20–25k** for a $5M shop | our choice, ≈5% of revenue; at $9–10 CPC that buys ~2,200 clicks and ~165 leads/month, which is consistent with the job volume implied by `mock-scenario.md` |

### Sample-file arithmetic check

The four days in `samples/google-ads/google_ads_daily.csv`:

| | Search non-brand | Search brand | Search total | LSA |
|---|---|---|---|---|
| Spend | $2,841.00 | $187.68 | $3,028.68 | $1,770.00 |
| Impressions | 5,271 | 467 | 5,738 | 18,368 |
| Clicks | 278 | 66 | 344 | 0 |
| CPC | **$10.22** | **$2.84** | $8.80 | n/a |
| CTR | **5.27%** | **14.13%** | 6.00% | n/a |
| Conversions | 27.00 | 9.00 | 36.00 | 25.00 |
| CVR | **9.7%** | 13.6% | 10.5% | n/a |
| Cost per conversion | **$105.22** | $20.85 | $84.13 | $70.80 |

How this lines up with §9:

- **Non-brand CPC $10.22** sits inside the verified $9.12–$10.49 band. The
  brand-inclusive blend is $8.80, which is *below* the band — correct, because
  published benchmarks are non-brand-weighted. Report non-brand CPC when comparing
  to benchmarks, and say which you mean.
- **Non-brand cost per conversion $105.22** lands on the verified HVAC CPL
  figure of ~$104 almost exactly. That was not forced; it falls out of CPC × 1/CVR.
- **Non-brand CVR 9.7%** is above the 6.5% annual HVAC benchmark, deliberately:
  these are four **December heating-peak days** weighted toward no-heat emergency
  intent, where the 10–12% emergency figure applies. **A generator must not hold
  9.7% across the whole year** — the annual blend should land near 7–8%, with
  shoulder months well under it.
- **Non-brand CTR 5.27%** sits between the verified plumbing figure (4.97%) and
  the HVAC figures (5.97–6.43%), which is right for a mixed-trade account.
- Do not read the `ALL` row of this file as a rate. Blending the LSA row into any
  click-based metric is exactly the error described in §8.

## 10. Quirks and gotchas

1. **Micros.** §5. Including the suffix-less DOUBLE money metrics.
2. **Rates are fractions, not percents.** `ctr = 0.063655`, not `6.37` and not
   `"6.37%"`. The UI export does the opposite, which is a second reason not to
   mix the two shapes.
3. **`conversions` is fractional.** `2.00`, `1.33`, `0.50` are all legitimate.
   A column of pure integers looks synthetic.
4. **`all_conversions ≥ conversions`**, always. They are frequently equal.
5. **`search_impression_share` is clamped.** Below 0.1 it is reported as exactly
   `0.0999`. If a budget-capped day should have 4% share, write `0.0999`. This is
   an extremely specific tell and it is free to get right.
6. **Zero-cost and zero-impression days are omitted** by some report paths, so a
   paused campaign has *no row* rather than a zero row. Our off-season AC campaign
   should go to **no rows at all** for part of the summer rather than to rows of
   zeros, if we pause it — decide which and be consistent.
7. **Segmenting changes totals.** Adding a segment can make `cost_micros` diverge
   from the unsegmented total, because some cost cannot be attributed to a segment
   value. We only use `segments.date`, which is safe, but the general warning
   explains why two Google Ads reports of the same period legitimately disagree.
8. **Recent days are not final.** §3.
9. **`campaign.name` is mutable; `campaign.id` is not.** Join on the ID.
10. **`customer.id` has no dashes in the API** and dashes in the UI
    (`481-233-9057`). Pick one and be consistent; we use digits.
11. **`LOCAL_SERVICES` rows break blended click metrics.** §8.
12. **Currency and timezone are immutable account properties.** A mock that
    changes either mid-history is impossible.
13. **UI exports carry title rows, a date-range row, a `Total:` row, `--` cells,
    and locale-formatted numbers.** If a UI-shaped variant is ever generated, all
    five must be present or it is neither shape.
14. **Daily spend legitimately exceeds the daily budget.** Google overdelivers on
    high-demand days and averages out over the month, up to a documented ceiling
    of **2× the daily budget** on any one day. So `cost_micros >
    campaign_budget.amount_micros` is *not* a bug — a file where spend never once
    exceeds budget looks synthetic. Cap the generator at 2×, and make a capped
    campaign land just *under* budget (`319920000` against a `320000000` budget)
    rather than exactly on it; exact equality is rarer than near-misses.
15. **`campaign_budget.amount_micros` is empty on the `LOCAL_SERVICES` row.** LSA
    budgets are set inside the Local Services product, historically as a *weekly*
    figure, and do not map onto a Google Ads daily campaign budget. Rather than
    assert a mapping we could not verify, the field is left null — which is also
    what makes `cost_micros` the only trustworthy LSA cost number in this file.
    Marked as a convention, not a documented fact.

## 11. Sample file

`samples/google-ads/google_ads_daily.csv` — 28 rows: 7 campaigns × 4 days
(2026-12-01 … 2026-12-04, Tue–Fri), Charlotte NC metro, `America/New_York`, USD.

What is modelled in it:

- Winter peak: heating repair is the largest line; AC repair is nearly dormant
  (5–7 clicks/day against heating's 31–33).
- **2026-12-03 is a cold snap**, and the way it shows up is the point. The
  heating-repair campaign is **budget-capped**: it spends $319.92 against a $320
  daily budget, and because it is capped, Google throttles serving — so
  impressions rise only modestly (487 → 611) and **clicks do not rise at all**
  (31 → 31). Meanwhile competition pushes `average_cpc` up from $9.39 to $10.32.
  The signal is `search_impression_share`, which **collapses from 0.7421 to
  0.1402**: eligible demand roughly quintupled and the account captured 14% of it.

  This is the honest mechanic, and it is a better demo moment than a spend spike
  would be — *"on the single biggest demand day of your year you were invisible for
  86% of it, and you can't see that in any of your systems."* A naive generator
  would have raised impressions and clicks together and produced a cheap-CPC
  cold-snap day, which is backwards.
- 2026-12-04 is the tail of the snap: still capped at $319.84, share recovering to
  0.2615.
- Brand campaign at ~$2.84 CPC and ~14% CTR against non-brand at ~$10.22 and
  ~5.3%.
- Three campaigns **overdeliver** past their daily budget on 2026-12-03
  (System Replacement $191.68 on a $160 budget, Drain $124.92 on $110, Water
  Heater $99.63 on $95). This is real Google behaviour, not an error — see §10.14.
- The `LOCAL_SERVICES` row: real cost, zero clicks, zero CTR, empty impression
  share, **empty `campaign_budget.amount_micros`** (§10.15).
- Every derived column ties to its inputs; all `cost_micros` are multiples of
  10,000; no campaign exceeds 2× its daily budget.

**Placeholders to reconcile with the rest of the mock** (chosen here because the
scenario docs don't fix them): company name `Comfort Ridge Home Services`, metro
Charlotte NC / `America/New_York`, `customer.id` `4812339057`, and the campaign
IDs. If `persona-and-mock-business.md` settles on another metro or name, these
change and the `| CLT` suffix goes with them.

## CONFIDENCE

**Network constraint, stated plainly.** `developers.google.com`,
`developers.google.cn`, `support.google.com` and every general web host tested
**do not resolve from this sandbox** — only `github.com`, `raw.githubusercontent.com`
and `pypi.org` do. This session also cannot be moved to an environment with wider
network access. So no official Google page was read directly. Two substitutes were
used instead, and the first is very strong:

1. **Google's own generated API type definitions**, fetched from
   `raw.githubusercontent.com/googleads/google-ads-python` (v26). These are
   generated from Google's protos and carry the **verbatim field documentation**.
   For field names, types, nullability (proto3 `optional`) and enum members this
   is *equivalent to* the official reference, not weaker than it.
2. **WebSearch result summaries**, which did reach and quote `developers.google.com`
   and `support.google.com` content, plus Google's own developer-forum threads.
   Quoted fragments, not full pages.

| Claim | Confidence | Basis |
|---|---|---|
| Field names, types, enum members, descriptions in §4, §4.1 | **High** | Google's generated v26 type definitions, read directly |
| `segments.date` is `yyyy-MM-dd` and means "date to which metrics apply" | **High** | verbatim proto docstring |
| `customer.time_zone` / `currency_code` exist and are immutable | **High** | verbatim proto docstring ("Immutable.") |
| 1,000,000 micros = 1 currency unit; `cost_micros` and `amount_micros` are micros | **High** | official `Money` type reference and `campaign_budget` field page, via search quotes; universally corroborated |
| `search_impression_share` clamps below 0.1 to `0.0999` | **High** | verbatim proto docstring |
| `conversions` is fractional; `all_conversions ≥ conversions` | **High** | verbatim proto docstrings |
| `average_cpc` / `cost_per_conversion` are DOUBLE **and in micros** | **Medium-High** | Google Ads API support staff state it on the developer forum; the field reference lists them only as DOUBLE and the proto docstrings do not mention micros. Widely corroborated by third-party integrations. **This is the one micros claim not nailed to a doc page** |
| Reports use the account timezone, not a query-specified one | **Medium-High** | Google Ads API support staff on the forum; no current official page reached |
| Segmenting can make `cost_micros` diverge from unsegmented totals | **Medium** | multiple forum threads incl. a staff reply; mechanism is well understood |
| `LOCAL_SERVICES` = enum value 11 | **High** | generated enum, read directly |
| LSA campaigns appear in Google Ads campaign reporting with populated cost | **Medium-High** | `Campaign.LocalServicesCampaignSettings` exists in the campaign resource; forum threads discuss LSA cost in Google Ads reporting. The **exact** behaviour of `clicks`/`ctr` on those rows is **UNVERIFIED** — our `0` is a reasoned convention, flagged in §8 |
| Whether LSA campaign cost is gross or net of credits | **Unverified** | not documented; practitioners report discrepancies. Our gross convention is a stated choice |
| UI export: `Impr.` abbreviation, format list, `--` summary cells, zero-row dropping | **Medium-High** | quoted from `support.google.com` pages via search |
| Daily spend may exceed the daily budget by up to 2× (§10.14) | **Medium-High** | long-standing documented Google Ads behaviour; not re-verified in this session because `support.google.com` was unreachable |
| UI export: exact header strings, title/date-range/`Total:` row layout, date formatting | **Low / practitioner knowledge** | **not verified from any source.** Flagged inline in §2.2. If a UI-shaped variant matters, export one real CSV and overwrite that section |
| HVAC/plumbing CPC, CTR, CVR, CPL benchmarks marked "verified" | **Medium** | published agency/vendor benchmarks, several cross-agreeing (notably plumbing CTR 4.97% from two sources). Not Google data; vendor-published; definitions of "lead" vary |
| Seasonal uplift multipliers, brand-campaign figures, impression-share bands, budget level | **Our choice** | marked "estimated" in §9. Directionally defensible, not published |
| Campaign structure in §7 | **Medium** | agency guides consistently recommend per-service-line campaigns and explicitly warn against per-season campaigns. Vendor sources; the *pattern* is well corroborated, the specific names are ours |

**What to re-verify first** if network access opens up, in order:
1. `metrics.average_cpc` micros, on the v26 field reference page.
2. One real UI CSV export, to replace §2.2's practitioner-knowledge layout.
3. `clicks`/`ctr` behaviour on a real `LOCAL_SERVICES` campaign row.
