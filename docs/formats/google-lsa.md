# Format spec — `lsa_leads`

Lead-level data from **Google Local Services Ads (LSA)**. One of the four marketing
exports in `docs/mock-data-sources.md` §4.

> **Read this with `google-ads.md`.** LSA is not paid search. Paid search sells
> **clicks**; LSA sells **leads**. There is no CPC, no CTR, no keyword, no ad copy
> and no landing page. The unit of this file is **one lead, charged or not** — and
> the lead is the thing that costs money.

---

## 1. What it is and its role in the demo

Local Services Ads is Google's **pay-per-lead** product for licensed trades. The
contractor passes a background check and licence verification, earns the "Google
Guaranteed" badge, sets a weekly budget, and Google charges **per lead** — a phone
call, a message, or a booking — at a category- and market-specific price. The
advertiser can **dispute** leads they believe were invalid and get **credited**.

Its role in the demo:

- It is the **second marketing economics model**, and it exists in the data
  specifically so the platform has to handle more than one. `mock-data-sources.md`
  says it out loud: *"unit is leads, not clicks."* A dashboard that assumes
  clicks → leads → jobs cannot describe this channel at all.
- It is the engine of the **P2 narrative** in `mock-scenario.md`: LSA switches on,
  lead volume jumps, cost per lead starts low and climbs, and the business
  discovers it is *"paying for leads you can't service."* That story needs
  lead-level data with timestamps, because the insight is about **leads arriving
  faster than capacity**, which only shows up at lead grain.
- Disputes and credits (§6) mean **gross spend ≠ net spend**, with a lag. That is a
  genuine, defensible reason for a marketing cost number to be restated, and it is
  far more interesting than a rounding difference.
- `lead_status` carries the advertiser's own outcome (`BOOKED`, `DECLINED`,
  `EXPIRED`), which both **duplicates and contradicts** ServiceTitan. Google thinks
  11 of 25 leads were booked; ServiceTitan knows which jobs actually exist. That
  disagreement is a drill-down.

## 2. Delivery mechanism

This is the part most people get wrong, so it is worth being precise. There are
**two** LSA data interfaces, one current and one deprecated, and **neither one alone
gives you what an analytics platform needs.**

### 2.1 The current interface — Google Ads API, `local_services_lead`

LSA data now lives **inside the Google Ads API**, queried with GAQL like any other
resource:

```sql
SELECT
  local_services_lead.id,
  local_services_lead.category_id,
  local_services_lead.service_id,
  local_services_lead.lead_type,
  local_services_lead.lead_status,
  local_services_lead.creation_date_time,
  local_services_lead.locale,
  local_services_lead.lead_charged,
  local_services_lead.lead_feedback_submitted,
  local_services_lead.campaign,
  local_services_lead.contact_details.phone_number,
  local_services_lead.contact_details.phone_number_extension,
  local_services_lead.contact_details.consumer_name,
  local_services_lead.credit_details.credit_state,
  local_services_lead.credit_details.credit_state_last_update_date_time,
  local_services_lead.note.edit_date_time,
  local_services_lead.note.description
FROM local_services_lead
WHERE local_services_lead.creation_date_time
      BETWEEN '2026-12-01 00:00:00' AND '2026-12-04 23:59:59'
```

A companion resource, `local_services_lead_conversation`, holds the individual
touches appended to a lead (`EMAIL`, `MESSAGE`, `PHONE_CALL`, `SMS`), with
`participant_type` of `ADVERTISER` or `CONSUMER` — that is where call duration and
recording links live. We do not model conversations.

**The critical limitation:**

> **`local_services_lead` has NO lead price and NO charge amount.**

It has exactly one monetary fact: `lead_charged`, a **boolean**. There is no
`lead_price`, no `cost_micros`, no currency. The field list is complete and short
(§4) and there is nothing resembling an amount in it. The only place LSA money
appears in the Google Ads API is **campaign-level `metrics.cost_micros` on the
`LOCAL_SERVICES` campaign** (see `google-ads.md` §8).

Practitioners have raised this on Google's developer forum; the answer has been
that the per-lead monetisation detail did not survive the migration, along with
some consumer contact detail.

### 2.2 The deprecated interface — Local Services API `detailedLeadReports`

Before the migration there was a standalone API at
`https://localservices.googleapis.com/v1/detailedLeadReports:search`, taking a
`query` parameter (e.g. `manager_customer_id`). Google's reporting guide now marks
it **deprecated** and directs you to the Google Ads API.

It is worth documenting anyway, because **it is the only interface that ever
exposed per-lead price**, and because an analytics vendor integrating LSA today
still has to source price from somewhere. Its `DetailedLeadReport` schema — *"A
Detailed Lead Report of a lead identified by their lead id and contains consumer,
account, monetization, and lead data"* — is, verbatim from the API discovery
document:

| Field | Type | Description (verbatim) |
|---|---|---|
| `googleAdsLeadId` | int64 (string) | Unique identifier of a Detailed Lead Report |
| `leadId` | int64 (string) | **Deprecated** in favor of `google_ads_lead_id` |
| `accountId` | int64 (string) | Identifies account that received the lead |
| `businessName` | string | Business name associated to the account |
| `leadCategory` | string | Lead category (e.g. hvac, plumber) |
| `leadType` | enum | `LEAD_TYPE_UNSPECIFIED` / `MESSAGE` / `PHONE_CALL` / `BOOKING` |
| `leadCreationTimestamp` | RFC3339 | Timestamp of when the lead was created |
| **`leadPrice`** | **double** | **Price of the lead (available only after it has been charged)** |
| **`chargeStatus`** | **enum** | `CHARGE_STATUS_UNSPECIFIED` / `CHARGED` / `NOT_CHARGED` |
| **`disputeStatus`** | **string** | **Dispute status related to the lead** |
| `currencyCode` | string | Currency code |
| `geo` | string | Location of the associated account's **home city** |
| `timezone` | TimeZone | Timezone of the provider associated to a lead (IANA) |
| `phoneLead` | object | `chargedCallTimestamp`, `chargedConnectedCallDurationSeconds`, `consumerPhoneNumber` |
| `messageLead` | object | `consumerPhoneNumber`, `customerName`, `jobType`, `postalCode` |
| `bookingLead` | object | `bookingAppointmentTimestamp`, `consumerEmail`, `consumerPhoneNumber`, `customerName`, `jobType` |
| `aggregatorInfo` | object | aggregator-specific info |

Note `leadPrice` is a **plain `double` in account currency — not micros.** This is
a real and useful contrast with the Google Ads API: *the same company's two APIs
represent money two different ways.*

There is also an `AccountReport` resource at account/period grain, with
`currentPeriodChargedLeads`, `currentPeriodTotalCost` (double, account currency),
`currentPeriodPhoneCalls`, `currentPeriodConnectedPhoneCalls`,
`averageWeeklyBudget`, `phoneLeadResponsiveness`, `averageFiveStarRating` and
`totalReview`. Two of those are genuinely interesting for this trade —
`phoneLeadResponsiveness` (*"total connected calls from charged phone leads divided
by total calls received"*, trailing 90 days) and the review fields — but they are
account-grain, not lead-grain, and we do not model them.

### 2.3 The LSA lead inbox (UI)

The Local Services UI has a **lead inbox** where leads appear with their charge, and
where disputes are filed (select lead → Dispute → reason → notes). Reports live
under Menu → Reports. Lead-inbox data is **up to 30 minutes stale**. We did not
verify whether the inbox offers a CSV download of leads with charges, or what its
columns are — see CONFIDENCE.

### 2.4 Recommendation: **CSV at lead grain, GAQL field names, plus three
provenance-tagged price columns**

CSV rather than JSON. The `local_services_lead` API response *is* nested
(`contact_details`, `note`, `credit_details` are sub-messages), and a JSON sample
would be a faithful rendering of one API call. But:

1. The nesting is **one level deep and never repeated** — no arrays. It flattens to
   dotted column names without losing anything, which is exactly what a pipeline
   landing GAQL results into a table does.
2. Every other file in the mock is CSV, including the three sibling marketing
   exports. Making one of four marketing files JSON would make the demo about file
   formats instead of about lead economics.
3. `mock-data-sources.md` already specifies `lsa_leads.csv`.

So: **one row per lead**, headers are the **exact GAQL field paths**.

The three fields the analytics product cannot do without — price, charge status,
dispute status — are **not available from the current API**. Rather than invent
Google Ads field names for them or silently drop cost-per-lead from the demo, they
are carried under an unmistakable `ls_api.` prefix:

| Column | Provenance |
|---|---|
| `local_services_lead.*` | Google Ads API `local_services_lead` resource — **current, supported** |
| `ls_api.*` | legacy `localservices` v1 `detailedLeadReports` — **deprecated**, names are that API's own |

The prefix is the documentation. Anyone reading the header can see that this file is
a **conformed union of two systems**, which is both honest and what a real LSA
integration actually is. To get a pure, strictly-current-API file, drop the four
`ls_api.*` columns — and lose cost per lead.

## 3. Frequency and grain

| Property | Value |
|---|---|
| Grain | one row per **lead** |
| Natural key | `local_services_lead.id` |
| Frequency | pulled daily; leads are near-real-time (inbox up to 30 min stale) |
| Expected rows | ~5–9 leads/day once LSA is live ⇒ **~5,000–6,000 rows** over the 30 months from P2 onward |
| Binding | event |
| Starts | **month 7** of the 3-year span (P2) — no rows before that |

**Rows mutate after creation.** This is a state-carrying event file, and five
columns move after the row first appears:

| Column | Moves when |
|---|---|
| `lead_status` | advertiser opens it (`NEW`→`ACTIVE`), books it (`→BOOKED`), declines it, it expires, or it is disabled |
| `credit_details.credit_state` | a dispute is filed (`→PENDING`) and settled (`→CREDITED`) |
| `credit_details.credit_state_last_update_date_time` | same |
| `note.*` | advertiser adds or edits a note — *editing resets the timestamp* |
| `lead_feedback_submitted` | advertiser submits feedback |

A daily pull is therefore a **snapshot of mutable records**, not an append-only log.
A lead created on the 3rd can change on the 11th. Either the pipeline re-pulls a
trailing window and upserts on `local_services_lead.id`, or the history is wrong.
Worth making the generator emit the **settled** state, and worth noting in the
concept model that this source is event-bound but state-carrying — the same shape
as `memberships.csv` in `mock-data-sources.md`.

## 4. Field list

### From the Google Ads API (`local_services_lead`) — current and supported

All fields are **output-only**. "Null?" reflects proto3 `optional`.

| Column | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `local_services_lead.id` | INT64 | no | Lead ID. Resource name is `customers/{cid}/localServicesLeads/{id}` | `8820145501` |
| `local_services_lead.category_id` | STRING | no | Service **category**, in Google's `xcat:` taxonomy | `xcat:service_area_business_hvac` |
| `local_services_lead.service_id` | STRING | no | **Service within** the category. Docs' own example: `buyer_agent` / `seller_agent` for the real-estate category | `furnace_repair` |
| `local_services_lead.lead_type` | ENUM | no | §5.1 | `PHONE_CALL` |
| `local_services_lead.lead_status` | ENUM | no | §5.2 | `BOOKED` |
| `local_services_lead.creation_date_time` | STRING | no | When LSA created the lead. **`"YYYY-MM-DD HH:MM:SS"`, in the Google Ads account's timezone.** A string, not a timestamp type; no offset, no `T`, no `Z` | `2026-12-01 07:42:18` |
| `local_services_lead.locale` | STRING | no | Language of the provider linked to the lead | `en_US` |
| `local_services_lead.lead_charged` | BOOL | no | **True if the advertiser was charged for the lead.** The *only* monetary fact in this resource | `TRUE` |
| `local_services_lead.lead_feedback_submitted` | BOOL | no | True if the advertiser submitted feedback | `TRUE` |
| `local_services_lead.campaign` | STRING | **yes** | Resource name of the associated campaign. Joins to `campaign.id` in `google_ads_daily` | `customers/4812339057/campaigns/21663094488` |
| `local_services_lead.contact_details.phone_number` | STRING | no | Consumer phone in **E.164**. May be a real number **or a tracking number** | `+17045550142` |
| `local_services_lead.contact_details.phone_number_extension` | STRING | yes | **Populated only when `phone_number` is a tracking number.** Typically 3–4 digits, and *required to reach the consumer* | `017` |
| `local_services_lead.contact_details.consumer_name` | STRING | yes | Consumer name — **only if they supplied it via a Message or Booking form.** Empty for phone leads | `Dana Whitfield` |
| `local_services_lead.credit_details.credit_state` | ENUM | **yes** | §5.3. Whole `credit_details` message is `optional` — **absent when no credit was ever filed** | `CREDITED` |
| `local_services_lead.credit_details.credit_state_last_update_date_time` | STRING | yes | When credit state last changed. `"YYYY-MM-DD HH:MM:SS"`, account timezone | `2026-12-09 03:11:27` |
| `local_services_lead.note.edit_date_time` | STRING | yes | When the note was last edited. `note` is `optional` | `2026-12-01 08:05:11` |
| `local_services_lead.note.description` | STRING | yes | Free-text note the advertiser added | `No heat, 2-story Ballantyne. Booked 11a window.` |

### From the legacy Local Services API — the cost columns

| Column | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `ls_api.lead_price` | DOUBLE | **yes** | **Price of the lead, in account currency — NOT micros.** Verbatim: *"available only after it has been charged"*, so **empty whenever `lead_charged = FALSE`** | `74.00` |
| `ls_api.currency_code` | STRING | no | ISO 4217 | `USD` |
| `ls_api.charge_status` | ENUM | no | `CHARGED` / `NOT_CHARGED` / `CHARGE_STATUS_UNSPECIFIED`. Redundant with `lead_charged` **by design** — see §7.5 | `CHARGED` |
| `ls_api.dispute_status` | STRING | yes | Dispute status. **Typed as a bare `string` with no enum in the schema** — values are undocumented. §6.3 | `DISPUTE_APPROVED` |
| `ls_api.geo` | STRING | no | *"Location of the associated account's home city"* — **the contractor's city, not the consumer's.** §7.4 | `Charlotte, NC` |

### Fields that do not exist — do not invent them

Repeatedly assumed, genuinely absent:

- **a per-lead price in the Google Ads API** (§2.1)
- **the consumer's address, city or ZIP** — except `messageLead.postalCode` on
  *message* leads in the legacy API only (§7.4)
- **a lead source, keyword or search term** — LSA exposes no query data at all
- **a job value, revenue or won/lost flag** — `lead_status = BOOKED` is as far as
  it goes; revenue lives in ServiceTitan
- **a technician, CSR or appointment** — nothing links a lead to who handled it
- **call duration or recording** on the lead itself — those are on
  `local_services_lead_conversation` / legacy `phoneLead`
- **a dispute reason** — the reason is chosen in the UI and is **not** returned by
  either API. Our sample carries reasons in `note.description`, which is where a
  real contractor would put them, and §6.4 explains why that is the right modelling
  choice rather than a cheat

## 5. Enums

### 5.1 `lead_type` — `LocalServicesLeadTypeEnum.LeadType`

| Value | N | Meaning |
|---|---|---|
| `UNSPECIFIED` | 0 | not specified — never emit |
| `UNKNOWN` | 1 | return-value only, newer value this version can't name |
| `MESSAGE` | 2 | Message lead |
| `PHONE_CALL` | 3 | Lead created by phone call |
| `BOOKING` | 4 | Booking lead |
| `COUPON` | 5 | Coupon lead |

The legacy API's `leadType` had only `MESSAGE` / `PHONE_CALL` / `BOOKING` —
`COUPON` is newer. We emit `PHONE_CALL`, `MESSAGE`, `BOOKING`; `COUPON` is a
promotional mechanic this business does not run.

### 5.2 `lead_status` — `LocalServicesLeadStatusEnum.LeadStatus`

| Value | N | Meaning (verbatim) |
|---|---|---|
| `UNSPECIFIED` | 0 | Not specified |
| `UNKNOWN` | 1 | Used for return value only |
| `NEW` | 2 | New lead which hasn't yet been seen by advertiser |
| `ACTIVE` | 3 | Lead that thas been interacted by advertiser *(sic — typo is Google's)* |
| `BOOKED` | 4 | Lead has been booked |
| `DECLINED` | 5 | Lead was declined by advertiser |
| `EXPIRED` | 6 | Lead has expired due to inactivity |
| `DISABLED` | 7 | **Disabled due to spam or dispute** |
| `CONSUMER_DECLINED` | 8 | Consumer declined the lead |
| `WIPED_OUT` | 9 | Personally Identifiable Information of the lead is wiped out |

Two of these carry real weight:

- **`DISABLED` is the status of a disputed lead.** Google's own description ties
  spam and disputes to this value. It is the status-side marker of the dispute
  mechanism — see §6.2.
- **`WIPED_OUT` is a data-retention state.** PII is scrubbed from older leads, so
  `contact_details.phone_number` and `consumer_name` go empty on old rows **while
  the row itself survives**. Any 3-year LSA history is *expected* to have blank
  contact detail at the old end. §7.6.

### 5.3 `credit_details.credit_state` — `LocalServicesCreditStateEnum.CreditState`

| Value | N | Meaning (verbatim) |
|---|---|---|
| `UNSPECIFIED` | 0 | Not specified |
| `UNKNOWN` | 1 | Used for return value only |
| `PENDING` | 2 | **A credit has been filed and is being processed by Ads backend, but has not been applied to the account yet** |
| `CREDITED` | 3 | **The credit has been issued to the Ads account** |

**There are only two real values, and there is no rejected state.** §6.3.

### 5.4 Category and service IDs

`category_id` uses Google's `xcat:` taxonomy. Two values are confirmed verbatim
from Google's own field documentation as examples:
`xcat:service_area_business_hvac` and
`xcat:service_area_business_real_estate_agent`.

| Trade | `category_id` | Confidence |
|---|---|---|
| HVAC | `xcat:service_area_business_hvac` | **verified** — Google's own example |
| Plumbing | `xcat:service_area_business_plumber` | **inferred** from the pattern + the legacy field's *"(e.g. hvac, plumber)"* |

`service_id` values are **NOT verified** for these trades. The only documented
examples are `buyer_agent` / `seller_agent` for real estate, which establishes the
*shape* — a bare lowercase snake_case token, no `xcat:` prefix — but not our
values. The sample uses plausible tokens and they should be treated as placeholders:

`furnace_repair`, `furnace_maintenance`, `heating_system_replacement`,
`ac_repair`, `thermostat_repair`, `drain_clog`, `water_heater_repair`,
`water_heater_replacement`, `pipe_repair`, `faucet_repair`.

If real values ever matter, they come from querying a live LSA account or from the
`local_services_ids` table in Google's codes-and-formats reference, which this
sandbox could not reach.

## 6. The dispute and credit mechanism — the heart of this file

### 6.1 How it works commercially

LSA's promise is that you pay only for leads related to your business and the
services you offer. When a charged lead is bad — spam, a solicitation, a wrong
number, outside the service area, a duplicate — the contractor **disputes** it and
Google **credits** the charge back.

Verified mechanics:

- **30-day window.** Charged leads can be disputed **within 30 days** of receipt.
  Credit requests for invalid leads are not considered after 30 days.
- **Filed in the lead inbox**: select the lead → Dispute → choose a reason → add
  notes.
- **Google reviews call recordings** before issuing a credit, to confirm an approved
  reason applies.
- **Processed within about a week**, and **all dispute decisions are final.**
- **A successful dispute is credited back** — *"U.S. and Canada only."* Our business
  is US, so credits apply.
- **Automated credits** began for all advertisers in **July 2024**: Google issues
  some credits itself without a dispute being filed, generally appearing **within
  30 days**. Secondary sources say the commonly auto-credited reasons are **wrong
  number / sales call (not a customer)**, **spam or bot (not human)**, and
  **duplicate lead (customer contacted you twice)**. Not available for health care,
  tax specialists, or EMEA.
- Dispute **categories** confirmed in Google's help content include
  **Solicitation**, **Spam**, and **Location not served**.

There is a genuine conflict in the sources on whether the **manual** dispute flow
still exists: Google's own help page still documents it, while several agency
sources from mid-2024 describe it as deprecated in favour of automated credits.
Flagged in CONFIDENCE. It does not change the data shape — a credit looks the same
however it was initiated — and it is a point in favour of modelling **some credits
with no dispute note at all** (§6.4).

### 6.2 How it appears in data — three signals, two systems

This is the answer to the brief's question, and it is worth stating precisely.
**There is no single "disputed" field.** A disputed-and-credited lead is identified
by a *combination*:

| Signal | Where | On a credited lead |
|---|---|---|
| **1. Credit state** | `local_services_lead.credit_details.credit_state` (Google Ads API) | `PENDING` → `CREDITED` |
| **2. Credit timestamp** | `...credit_details.credit_state_last_update_date_time` | when it last moved |
| **3. Lead status** | `local_services_lead.lead_status` | **`DISABLED`** — *"Disabled due to spam or dispute"* |
| **4. Dispute status** | `ls_api.dispute_status` (legacy API only) | non-default string |
| **(not a signal)** | `local_services_lead.lead_charged` | **stays `TRUE`** |

The modelling rules that follow:

1. **`credit_details` is absent entirely on a normal lead.** It is proto3
   `optional`. So the overwhelming majority of rows have **empty** `credit_state`
   and **empty** `credit_state_last_update_date_time` — not `UNSPECIFIED`, not
   `NOT_CREDITED`. A file where every row has a credit state is wrong.
2. **`lead_charged` does NOT flip to `FALSE` when a lead is credited.** The charge
   genuinely happened; the credit is a separate, later accounting event. This is
   **inferred** from the field's own wording — *"True if the advertiser was charged
   for the lead"* — and from the fact that `credit_details` exists as a separate
   message at all. If the boolean flipped, the credit message would be redundant.
   **Marked as inferred, and it is the single most consequential inference in this
   spec**, because it determines whether net spend is computable (§6.5).
3. **`ls_api.lead_price` stays populated.** Price is the amount charged, not the
   amount retained.
4. **`lead_status` goes to `DISABLED`.** This is the only status value whose
   documented meaning mentions disputes, and it makes a disputed lead visible even
   in a strictly-current-API extract with no `ls_api.*` columns.
5. **There is a settlement lag.** `credit_state_last_update_date_time` is days
   after `creation_date_time` — about a week for a decision, up to 30 for an
   automated credit. In the sample: a lead created 12-02 is `CREDITED` on 12-09; a
   lead created 12-03 is still `PENDING` on 12-05.

### 6.3 The `PENDING` / `CREDITED` asymmetry — a real trap

`CreditState` has **`PENDING` and `CREDITED` and nothing else.** There is no
`REJECTED`, no `DENIED`, no `DECLINED`.

So **a rejected dispute is invisible in this field.** It does not become
`REJECTED`; the credit state is simply never set, or the lead sits in `PENDING` and
stops moving. Combined with "all dispute decisions are final", that means:

- You **cannot** compute a dispute *success* rate from `credit_state` alone. You can
  compute a credit rate.
- A long-stale `PENDING` is ambiguous: still processing, or quietly rejected.
- `lead_status = DISABLED` with **no** `credit_details` is a plausible real
  combination — flagged as spam, never credited.

A platform that reports "dispute approval rate" off this field is making something
up. Ours should say "credited leads" and mean it.

Separately, `ls_api.dispute_status` is typed as a **bare `string`** in the legacy
schema, with a one-line description and **no enum**. Its possible values are
genuinely undocumented. The sample uses `NOT_DISPUTED` / `DISPUTE_PENDING` /
`DISPUTE_APPROVED`, which are **our invention** and clearly marked as such — see
CONFIDENCE. A generator should feel free to change them; what must not change is
that `credit_state` is the authoritative signal and `dispute_status` is the
deprecated echo of it.

There is also a **third** credit concept not to confuse with disputes:
`LocalServicesLeadCreditIssuanceDecisionEnum.CreditIssuanceDecision`
(`SUCCESS_NOT_REACHED_THRESHOLD`, `SUCCESS_REACHED_THRESHOLD`,
`FAIL_OVER_THRESHOLD`, `FAIL_NOT_ELIGIBLE`) describes **bonus credit** issuance
against a provider cap — a promotional mechanic, not lead disputes. It is not a
field on `local_services_lead`. Do not use it.

### 6.4 Dispute reasons: where we put them, and why

Neither API returns the dispute reason. Rather than invent a field, the sample puts
the reason in **`note.description`** — the advertiser's own free-text note:

> `Solicitation - duct cleaning reseller, not a customer.`
> `Wrong number - caller wanted an auto shop.`
> `Duplicate - same consumer called 12/03, already charged.`

This is right for three reasons: it is a real field with a real purpose; it is
exactly what a contractor disputing a lead actually types; and it makes the reason
**unstructured**, which is honest — the reason is not available as data, and a
platform wanting to report on dispute reasons would have to classify free text or
ask the user. That is a more truthful demo than a tidy `dispute_reason` enum.

Because automated credits are issued without the advertiser filing anything, a
realistic generator should also emit **some credited leads with no note at all**.
Suggested mix: ~⅔ with a note (advertiser-initiated), ~⅓ without (auto-credited).
The sample's three credits all carry notes, which slightly over-represents the
manual path — acceptable in 29 rows, wrong at scale.

### 6.5 Net spend — the formula the demo needs

```
gross_lsa_spend(period) = Σ ls_api.lead_price  WHERE lead_charged = TRUE
credits_settled(period) = Σ ls_api.lead_price  WHERE lead_charged = TRUE
                                                 AND credit_state = 'CREDITED'
credits_pending(period) = Σ ls_api.lead_price  WHERE lead_charged = TRUE
                                                 AND credit_state = 'PENDING'
net_lsa_spend(period)   = gross - credits_settled
true_cost_per_lead      = net_lsa_spend / count(lead_charged = TRUE
                                                AND credit_state IS NULL)
```

Three things make this a good demo:

1. **Credits are attributed by lead date, settled later.** So `net_lsa_spend` for
   December is **not final in December**. A legitimate restatement of a marketing
   cost number, with a documented cause.
2. **The denominator is arguable.** Do credited leads count as leads? Commercially
   no — you weren't supposed to pay for them and they produced nothing. So the
   honest cost per lead divides net spend by *non-credited* charged leads, which is
   **higher** than the naive figure. In the sample: naive $1,770/25 = **$70.80**;
   honest $1,670/22 = **$75.91**. A 7% difference the contractor's own systems
   cannot produce.
3. **It ties to the other file.** See §8.

## 7. Dates, timezones and other conventions

1. **Timestamps are strings in `"YYYY-MM-DD HH:MM:SS"`, in the Google Ads account's
   timezone.** This is verbatim from the field documentation and applies to
   `creation_date_time`, `credit_state_last_update_date_time` and
   `note.edit_date_time`. **No `T` separator, no `Z`, no offset, no sub-seconds.**
   Not ISO 8601. `2026-12-01 07:42:18` ✓. `2026-12-01T07:42:18Z` ✗.
   The legacy API used RFC3339 instead, which is the other half of the two-APIs,
   two-conventions story.
2. **There is no date column.** Daily aggregation requires truncating
   `creation_date_time`, in the account timezone. Which matters because an
   11:30pm lead is tomorrow's lead in a different timezone, and LSA leads cluster
   in evenings and early mornings in this trade.
3. **Timezone is a property of the Google Ads account**, immutable, and the same
   one governing `segments.date` in `google_ads_daily`. One metro,
   `America/New_York`.
4. **Geo is the contractor's city, not the consumer's.** `ls_api.geo` is verbatim
   *"Location of the associated account's home city"* — it is `Charlotte, NC` on
   every row and tells you nothing about where the job is. **The consumer's
   location is not in LSA lead data**, except `postalCode` on *message* leads in
   the legacy API. Any "LSA leads by ZIP" analysis has to come from matching the
   phone number into ServiceTitan — which is itself a good demo of why conformed
   entities matter.
5. **`lead_charged` and `ls_api.charge_status` are redundant on purpose.** They come
   from two systems and say the same thing. Keeping both is realistic (a conformed
   union keeps both and reconciles them) and it gives the demo a free consistency
   check. They must **never** disagree in generated data.
6. **PII expires.** Old leads go `WIPED_OUT` with blank `phone_number` and
   `consumer_name`. For a 3-year history, consider wiping contact detail on leads
   older than ~18 months. This is realistic *and* it is the right-shaped obstacle:
   the phone number is the join key to CallRail and ServiceTitan, so attribution
   coverage legitimately **decays with age**. That is a much better reason for
   missing attribution than randomness.
7. **`campaign` is `optional`** and was added later than the rest of the resource.
   On a 3-year history it is reasonable for early rows to have it **empty** —
   another realistic reason an early-period join fails.
8. **Phone numbers are E.164**, `+1` prefixed, no punctuation. They may be tracking
   numbers, in which case `phone_number_extension` is populated **and required to
   reach the consumer** — so an extension present means the bare number will not
   match a CallRail record cleanly.
9. **`consumer_name` is empty on phone leads.** Verbatim: it is populated *"if
   consumer provided name from Message or Booking form"*. A file where phone leads
   have names is wrong, and this is a cheap, specific tell to get right.

## 8. Cross-source consistency with `google_ads_daily`

The LSA campaign appears in both files and the two must agree:

| In `lsa_leads.csv` | In `google_ads_daily.csv` |
|---|---|
| `Σ ls_api.lead_price` where `lead_charged=TRUE`, grouped by date of `creation_date_time` | `metrics.cost_micros ÷ 1,000,000` on the `LOCAL_SERVICES` row for that date |
| `count(lead_charged=TRUE)` by date | `metrics.conversions` on that row |
| `local_services_lead.campaign` | `customers/{customer.id}/campaigns/{campaign.id}` |

In the sample files this holds **exactly** for all four days:

| Date | Charged leads | Σ price | `cost_micros` | `conversions` |
|---|---|---|---|---|
| 2026-12-01 | 5 | $326.00 | `326000000` | 5.00 |
| 2026-12-02 | 6 | $415.00 | `415000000` | 6.00 |
| 2026-12-03 | 8 | $607.00 | `607000000` | 8.00 |
| 2026-12-04 | 6 | $422.00 | `422000000` | 6.00 |
| **Total** | **25** | **$1,770.00** | `1770000000` | **25.00** |

**The Google Ads figure is GROSS of credits.** Credits are not back-dated out of
the daily campaign cost row. Marked as a convention, not a documented fact —
whether Google nets credits into LSA campaign cost is undocumented, and
practitioners report LSA cost in Google Ads disagreeing with the Local Services UI.

Gross is the better choice for us regardless: it means **net LSA spend is only
computable by joining the two files**, which is precisely the kind of thing the
platform exists to do and none of the contractor's systems can.

## 9. Service structure for a residential HVAC + plumbing contractor

LSA has no campaign structure to speak of — one `LOCAL_SERVICES` campaign, with
**category bids** underneath (the Google Ads API exposes
`Campaign.LocalServicesCampaignSettings` with per-category bids). The structure
lives in `category_id` × `service_id`.

| Category | Services | Share of leads | Seasonality |
|---|---|---|---|
| `xcat:service_area_business_hvac` | `furnace_repair`, `furnace_maintenance`, `heating_system_replacement` | ~45% in winter | Nov–Feb |
| | `ac_repair`, `ac_installation` | ~45% in summer | Jun–Sep |
| | `thermostat_repair`, `duct_repair` | ~5% | flat |
| `xcat:service_area_business_plumber` | `drain_clog` | ~15% | flattest; holiday spikes |
| | `water_heater_repair`, `water_heater_replacement` | ~10% | winter lift |
| | `pipe_repair`, `faucet_repair`, `toilet_repair` | ~8% | flat; freeze events |

Target overall mix ≈ **60% HVAC / 40% plumbing**, swinging to ~70/30 at the
seasonal peaks. Lead-type mix (**estimated**, §10): **~70% `PHONE_CALL`, ~22%
`MESSAGE`, ~8% `BOOKING`** — this trade is phone-dominated because the job is
usually urgent. `BOOKING` leads price highest (the consumer has already picked a
slot) and book best.

## 10. Generation benchmarks

As with paid search, **every one of these is vendor- or agency-published, not
Google.** They disagree with one another and the publishers have an interest in the
numbers. Treat them as a range.

### Verified (published; multiple sources where noted)

| Metric | Value | Source quality |
|---|---|---|
| LSA cost per lead, HVAC | **$51** | SearchLight, Feb 2026, **888 contractors** — the largest sample found |
| LSA cost per lead, plumbing | **$57** | same dataset |
| Same, other sources | HVAC **$80** / plumbing **$69** (Media Captain 2025); HVAC **$76.45** / plumbing **$56.90** (99 Calls Q1 2026) | smaller samples, materially higher for HVAC |
| Rising trend | HVAC **$59**, plumbing **$71** by Jun 2026; account average **$53 → $62.56** Feb→Jun | single source, but the *direction* is corroborated and matches the P2 narrative |
| **LSA book rate, HVAC** | **44.0%** | SearchLight, 888 contractors |
| **LSA book rate, plumbing** | **44.5%** | same |
| Average ticket from LSA | HVAC **$2,110**, plumbing **$1,714** | same |
| Cost per booked job | ≈ **$116** HVAC, **$128** plumbing | derived from CPL ÷ book rate, same dataset |
| LSA CPL vs paid search | LSA materially cheaper per lead ($51–80 vs $104–167) | consistent across every source |
| Dispute window | **30 days**; decisions final; ~1 week to process | Google help content |
| Automated credits | from **July 2024**; within ~30 days; not for health care, tax, EMEA | Google help content |

The **44% book rate is the most useful single number here** — it is from the largest
sample, both trades agree, and it is directly checkable against ServiceTitan in the
mock.

### Estimated / our choice

| Metric | Value | Reasoning |
|---|---|---|
| **Dispute / credit rate** | **8–12% of charged leads** | **NOT PUBLISHED.** No source found gives an LSA dispute rate for any trade — searched directly and found nothing. Agency commentary consistently treats disputing as routine and describes a "dispute credit cycle", and Google built automated credits for it, which implies a non-trivial rate. 8–12% is **our estimate**, chosen to be visible in the data without being implausible. **Flag it to anyone who asks.** |
| Credit settlement lag | **5–12 days** manual, up to 30 auto | from "processed within about a week" + "generally within 30 days" |
| Share of credits still `PENDING` at any cutoff | **~⅓** | our choice; makes the restatement visible |
| Uncharged leads as share of all lead rows | **~12%** | our choice. Short/unconnected calls and expired messages that generate a row but no charge |
| Lead-type mix | 70 / 22 / 8 `PHONE_CALL` / `MESSAGE` / `BOOKING` | our choice; phone dominance in this trade is universally asserted, never quantified |
| Lead price range | **$38–$125** | our choice, bracketing the $51–80 published CPL. `BOOKING` leads at the top, off-season `ac_repair` at the bottom |
| Peak-season price uplift | **×1.2 – ×1.4** | our choice. LSA prices are auction-set and rise with demand |
| Lead volume | **5–9/day** at maturity | our choice, ≈190/month; at ~$60 that is ~$11k/month, ~2.7% of $5M revenue |
| Daily arrival pattern | bimodal — 06:00–09:00 and 16:00–20:00 | our choice; matches no-heat / no-cool discovery times |
| `WIPED_OUT` threshold | leads older than ~18 months | our choice; retention period not verified |

### Sample-file figures

29 rows, 2026-12-01 … 2026-12-04:

| Metric | Value | Against benchmark |
|---|---|---|
| Lead rows | 29 | — |
| Charged | 25 (86%) | 4 uncharged = 13.8%, just over our 12% estimate |
| Gross charges | $1,770.00 | — |
| **Naive CPL** (gross ÷ charged) | **$70.80** | above SearchLight's $51 HVAC / $57 plumbing; inside the $69–80 range of the other sources. Justified: **December heating peak, Charlotte**, where emergency no-heat leads price at the top |
| **Honest CPL** (net ÷ non-credited) | **$75.91** | §6.5 |
| Credited | 2 leads, $100.00 | — |
| Pending credit | 1 lead, $76.00 | — |
| **Credit/dispute rate** | **3/25 = 12.0%** | top of our **estimated** 8–12% band — deliberately, so it is visible in 29 rows. **At scale use ~9%** |
| Net settled spend | $1,670.00 | — |
| `BOOKED` | 11 of 25 charged = **44.0%** | **lands exactly on the verified 44.0% HVAC book rate.** Not forced — it is what a realistic status mix produces |
| Cost per booked job | $151.82 | above the derived $116–128; follows from the elevated peak-season CPL. Annual blend should land near $125 |
| HVAC / plumbing split | 18 / 11 = 62/38 | close to the 60/40 target; winter weighting pulls it toward HVAC, as intended |
| Lead types | 21 `PHONE_CALL` / 6 `MESSAGE` / 2 `BOOKING` | 72/21/7 — matches the 70/22/8 target |

## 11. Quirks and gotchas

1. **No price in the current API.** §2.1. The biggest one.
2. **`lead_price` is a plain double in dollars, not micros** — the opposite
   convention to the Google Ads API in the sibling file. Both are correct for their
   own API.
3. **`lead_price` is empty when not charged**, verbatim *"available only after it
   has been charged"*. Never `0.00`.
4. **`credit_details` is absent on most rows**, not `UNSPECIFIED`. §6.2.1.
5. **`lead_charged` stays TRUE on credited leads.** §6.2.2. **Inferred.**
6. **No `REJECTED` credit state.** §6.3. A failed dispute is invisible.
7. **`ls_api.dispute_status` has no documented enum.** §6.3. Our values are
   invented.
8. **`lead_status = DISABLED` means spam *or* dispute** — the two are not
   distinguishable from the status alone.
9. **Timestamps are non-ISO strings in account-local time.** §7.1.
10. **No date column** — truncate the timestamp. §7.2.
11. **`geo` is the contractor's city, not the consumer's.** §7.4.
12. **`consumer_name` is empty on phone leads.** §7.9.
13. **`phone_number` may be a tracking number**, and then
    `phone_number_extension` is required to reach the consumer. §7.8.
14. **Rows mutate after creation** — upsert on `id`, don't append. §3.
15. **`WIPED_OUT` blanks PII on old leads** while keeping the row. §7.6.
16. **`campaign` is optional and was added late** — reasonable to be empty on early
    history. §7.7.
17. **`lead_status` is Google's opinion, not ServiceTitan's.** Google's `BOOKED`
    count and ServiceTitan's job count for the same leads will differ — the CSR
    books in ServiceTitan and doesn't always go back to mark the LSA lead. Expect
    Google to **undercount**. This is a feature.
18. **Lead-grain data is not aggregatable to the Google Ads cost row without the
    credit rules.** §8.
19. **`ACTIVE`'s documented description contains a typo** (*"Lead that thas been
    interacted by advertiser"*). Harmless, but it is a reminder that these strings
    are Google's, not ours.
20. **LSA leads are not clicks and have no CTR, CPC, keyword or search term.** If
    any downstream metric blends LSA into a click-based rate, it is wrong.

## 12. Sample file

`samples/google-lsa/lsa_leads.csv` — **29 rows**, 2026-12-01 … 2026-12-04,
Charlotte NC metro, `America/New_York`, USD, campaign
`customers/4812339057/campaigns/21663094488`.

What is modelled in it:

- **Three disputed leads**, each a different shape:
  - `8820149215` — solicitation (a duct-cleaning reseller), created 12-02,
    `DISABLED`, **`CREDITED`** on 12-09 (7-day settle), $49.00
  - `8820153889` — wrong number, created 12-03, `DISABLED`, **`PENDING`** as of
    12-05, $76.00 — *the one that makes December's net spend non-final*
  - `8820158009` — duplicate consumer, created 12-04, `DISABLED`, **`CREDITED`**
    on 12-11, $51.00
  - All three keep `lead_charged = TRUE` and a populated `lead_price`.
- **Four uncharged leads** (`lead_charged = FALSE`, `charge_status = NOT_CHARGED`,
  **empty** `lead_price`) — short calls and expired messages.
- **Empty `credit_state` on the other 25 rows**, not a sentinel value.
- The **cold snap of 12-03** visible as lead volume (8 charged vs 5–6) *and* price
  ($76–97 for heating leads vs $71–78 on normal days) — the same event that
  budget-caps the paid-search campaign in the sibling file.
- **`consumer_name` empty on every `PHONE_CALL` row**, populated on all `MESSAGE`
  and `BOOKING` rows.
- **Three tracking numbers** with `phone_number_extension` (`017`, `042`, `108`).
- Notes carrying dispute reasons, a declined-lead reason (*"Commercial property -
  we do residential only"*), an out-of-area reason, and booking detail.
- Status spread across `NEW`, `ACTIVE`, `BOOKED`, `DECLINED`, `EXPIRED`,
  `DISABLED`, `CONSUMER_DECLINED`.
- Charges reconciling **exactly** to the `LOCAL_SERVICES` row in
  `google_ads_daily.csv` (§8).

Deliberately **not** in the 29 rows, because the window is 4 days and they need
history: `WIPED_OUT` leads, empty `campaign`, auto-credits with no note. All three
belong in the full 30-month generation — see §7.6, §7.7, §6.4.

**Placeholders** shared with `google-ads.md`: company name, Charlotte NC metro,
`customer.id` `4812339057`, campaign ID `21663094488`, and all `service_id`
values (§5.4). Phone numbers use the reserved `555` exchange and are not real.

## CONFIDENCE

**Network constraint, stated plainly.** `developers.google.com`,
`support.google.com` and every general web host tested **do not resolve from this
sandbox** — only `github.com`, `raw.githubusercontent.com` and `pypi.org` do, and
this session cannot be moved to a wider-network environment. No official Google
page was read directly. Three substitutes were used, and the first two are strong:

1. **Google's own generated Google Ads API type definitions** (v26), from
   `raw.githubusercontent.com/googleads/google-ads-python`. Generated from Google's
   protos, carrying **verbatim field documentation and complete enums**. For the
   `local_services_lead` field list this is *equivalent to* the official reference.
2. **Google's own Local Services API v1 discovery document**, extracted from the
   `google-api-python-client` wheel on PyPI
   (`googleapiclient/discovery_cache/documents/localservices.v1.json`, revision
   **20241202**). This is the machine-readable schema Google publishes for that
   API — the source of the verbatim `DetailedLeadReport` table in §2.2, including
   `leadPrice`, `chargeStatus` and `disputeStatus`. **This is why the per-lead
   price question could be answered authoritatively rather than guessed.**
3. **WebSearch result summaries**, which did reach and quote
   `developers.google.com` and `support.google.com` content plus Google's developer
   forum. Quoted fragments, not full pages.

| Claim | Confidence | Basis |
|---|---|---|
| `local_services_lead` field names, types, nullability, descriptions (§4) | **High** | Google's generated v26 type definitions, read directly |
| `LeadType`, `LeadStatus`, `CreditState` enum members and their descriptions (§5) | **High** | generated enums, read directly; all members and ordinals |
| **`local_services_lead` has no price / charge-amount field** | **High** | complete field list read directly — there is no such field. Corroborated by developer-forum reports of exactly this gap after the migration |
| Timestamps are `"YYYY-MM-DD HH:MM:SS"` in the account's timezone | **High** | verbatim proto docstring, repeated on all three timestamp fields |
| `contact_details.consumer_name` only populated from Message/Booking forms | **High** | verbatim proto docstring |
| `phone_number_extension` only populated for tracking numbers, and required to reach the consumer | **High** | verbatim proto docstring |
| `credit_details`, `note`, `campaign` are `optional` (absent, not sentinel) | **High** | proto3 `optional` in the generated code |
| `lead_status = DISABLED` means *"Disabled due to spam or dispute"* | **High** | verbatim enum docstring |
| `CreditState` has **only** `PENDING` and `CREDITED` — no rejected state | **High** | complete enum read directly |
| `WIPED_OUT` = PII scrubbed | **High** | verbatim enum docstring |
| Legacy `DetailedLeadReport` schema incl. `leadPrice` (double), `chargeStatus` enum, `disputeStatus` (bare string), `geo` = account's home city, and the `phoneLead`/`messageLead`/`bookingLead` sub-objects (§2.2) | **High** | Google's own published v1 discovery document, read directly, revision 20241202 |
| `leadPrice` is in account currency, not micros | **High** | typed `number`/`double` with a `currencyCode` sibling in that schema; no micros convention anywhere in it |
| `detailedLeadReports` is **deprecated** in favour of the Google Ads API | **High** | Google's LSA reporting guide, quoted via search; corroborated by developer-forum threads |
| `xcat:service_area_business_hvac` | **High** | Google's own example in the `category_id` docstring |
| `xcat:service_area_business_plumber` | **Medium (inferred)** | pattern + legacy field's *"(e.g. hvac, plumber)"*. Not seen verbatim |
| **All `service_id` values** | **Low — placeholders** | only `buyer_agent`/`seller_agent` (real estate) are documented. Ours are plausible, unverified. §5.4 |
| 30-day dispute window; decisions final; ~1 week to process; call recordings reviewed; credits US/Canada only; dispute filed from the lead inbox | **Medium-High** | quoted from `support.google.com` LSA help pages via search |
| Dispute categories include Solicitation, Spam, Location not served | **Medium** | quoted from Google help content; list is likely incomplete |
| Automated credits from July 2024; ~30 days; excluded verticals/regions | **Medium** | quoted from Google help content |
| Auto-credit reasons (wrong number/sales call, spam/bot, duplicate) | **Medium** | secondary agency sources, not Google |
| Whether the **manual** dispute flow still exists | **Conflicting** | Google's help page still documents it; several mid-2024 agency sources call it deprecated. **Unresolved.** Does not affect data shape (§6.1) |
| **`lead_charged` stays TRUE on a credited lead** | **Inferred — flagged** | not documented either way. Follows from the field's wording and from `credit_details` existing as a separate message. **The most consequential inference here** (§6.2.2) — it is what makes net spend computable. If it turns out false, §6.5 inverts |
| `ls_api.dispute_status` values (`NOT_DISPUTED`/`DISPUTE_PENDING`/`DISPUTE_APPROVED`) | **Invented** | schema gives type `string` and no enum. Clearly marked; change freely (§6.3) |
| Whether Google Ads LSA campaign cost is gross or net of credits | **Unverified** | undocumented; practitioners report LSA cost disagreeing between Google Ads and the Local Services UI. Our gross convention is a stated choice (§8) |
| Whether the LSA lead inbox offers a CSV download, and its columns | **Unverified** | not found. §2.3 |
| LSA CPL $51/$57, **book rate 44.0%/44.5%**, average ticket, cost per booked job | **Medium** | vendor-published (SearchLight, 888 contractors — largest sample found). Not Google. Other vendors report materially higher HVAC CPL |
| CPL rising trend through 2026 | **Medium-Low** | single vendor; direction corroborated, magnitude not |
| **Dispute / credit rate 8–12%** | **Our estimate — NOT PUBLISHED** | searched directly for an LSA dispute rate and **found none for any trade**. Inferred only from agency commentary treating disputes as routine and from Google having automated them. **Say so if challenged** |
| Credit settlement lag, pending share, uncharged share, lead-type mix, price range, seasonal uplift, volume, arrival pattern, `WIPED_OUT` threshold | **Our choice** | marked "estimated" in §10 |
| Service mix and seasonality in §9 | **Our choice** | consistent with the trade; the LSA-specific split is not published |

**What to re-verify first** if network access opens up, in order:
1. **Whether `lead_charged` stays TRUE after a credit** — the one inference the
   net-spend formula depends on.
2. **Real `service_id` values** for HVAC and plumbing, from
   `developers.google.com/google-ads/api/data/codes-formats#local_services_ids`.
3. Whether the manual dispute flow still exists, and the current full reason list.
4. Whether Google Ads LSA campaign cost is gross or net of credits.
5. Any published LSA dispute rate — the one benchmark with no source at all.
