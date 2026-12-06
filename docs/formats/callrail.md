# CallRail — data format reference

**Scope:** `calls`, `form_submissions`, plus a note on text/SMS.
**Purpose:** generate convincing mock data for a fictional ~$5M/yr residential HVAC + plumbing
company (25 field techs, 3 years of history) in a single US metro.

> **Research constraint — read this first.** This spec was assembled from web search result
> content only. Direct page fetches (`WebFetch`) were blocked by this sandbox's network policy:
> `apidocs.callrail.com`, `support.callrail.com`, `fivetran.com` and `docs.supermetrics.com` all
> failed DNS resolution. Every field name below therefore comes from search-result excerpts of
> CallRail's own docs, CallRail support articles, or third-party connector schemas — not from a
> live read of the API reference or a real account export. See **CONFIDENCE** at the end for a
> per-claim breakdown. To make these hosts fetchable, they would need to be added to the
> session's network allowlist.

---

## 1. What CallRail is, and its role in this stack

CallRail is a call-tracking and lead-attribution product. It is close to universal in residential
HVAC/plumbing, and it does three jobs for a company this size:

1. **Rents tracking phone numbers.** Each marketing channel gets its own number. The number the
   customer dials tells CallRail where the lead came from. Numbers forward to the company's real
   lines, so the CSR experience is unchanged.
2. **Does dynamic number insertion (DNI) on the website.** A small JS snippet swaps the displayed
   phone number per visitor, drawing from a *pool* of numbers. Because the swap is tied to a
   browser session, CallRail can attach that visitor's referrer / UTMs / `gclid` to the call.
3. **Captures web form submissions** via the same JS, so forms carry the same attribution context
   as calls, and both land in one activity log.

Where it sits relative to the rest of the stack:

| System | Owns |
|---|---|
| Google Ads / LSA / Bing | spend, impressions, clicks |
| CallRail | **the lead event and its marketing source** |
| ServiceTitan (or similar FSM) | customer, job, appointment, invoice, revenue, technician |

CallRail is the *only* place the marketing source of a phone lead exists. ServiceTitan is the only
place revenue exists. Joining them is the central problem — see §5.

**Plan sensitivity matters for mock realism.** Several fields exist only on higher CallRail tiers
(Conversation Intelligence / Premium CI, Voice Assist). A $5M residential shop plausibly sits on a
mid tier, so the mock should show transcription-derived fields as *sparsely populated or absent*
rather than uniformly filled. Default to: no transcripts, no auto lead scoring, `lead_status` and
`tags` set **by humans**.

---

## 2. Delivery mechanisms

### 2.1 REST API v3 (recommended for our mock)

- Base: `https://api.callrail.com/v3/`
- Calls: `GET /v3/a/{account_id}/calls.json`
- Single call: `GET /v3/a/{account_id}/calls/{call_id}.json`
- Form submissions: `GET /v3/a/{account_id}/form_submissions.json`
- Text messages: `GET /v3/a/{account_id}/text-messages.json`
- Auth: API key in the `Authorization` header (`Token token="..."`).
- Paginated. CallRail's docs recommend *relative* pagination for the calls list endpoint.
- A `fields=` query parameter selects which fields come back (comma-separated). This is the single
  biggest practical gotcha — see §7.
- Rate/usage tiers exist (a free band of roughly 0–1,500 calls/month, paid above that).

**Response envelope** (list endpoints) wraps rows in a named array alongside pagination metadata:

```json
{ "page": 1, "per_page": 100, "total_pages": 4, "total_records": 318, "calls": [ ... ] }
```

Form submissions use the key `form_submissions`.

### 2.2 Webhooks

CallRail can POST a call or form-submission payload to an endpoint in near real time. Payload shape
is close to the API object. Requests are signed (an HMAC in a `Signature` header). Useful for a
real integration; not the right thing to model a 3-year backfill on.

### 2.3 CSV exports

Two different things, often conflated:

- **Call Log export (per company, ad hoc).** From the Call Log UI: *Edit Columns* to choose fields,
  then export as Excel / "Excel, All Columns" / "Excel, with transcriptions" / Print. The Excel
  variants prepend a **cover sheet listing the filters applied** — so the data does not start on
  row 1 of sheet 1. Column *selection and order are account-configurable*, and CallRail has
  re-ordered the default columns at least once, breaking downstream spreadsheets.
- **Account-level export (whole account, monthly, admin-only).** Separate exports for phone calls,
  form submissions, leads, text messages, and call recordings. Delivered as an **emailed `.zip`**
  containing a monthly breakdown. Can take hours to days for a large account. This is the route
  people use before CallRail's **25-month retention** window drops their history.

### 2.4 ELT connectors

Fivetran, Airbyte, Supermetrics, Windsor.ai, Funnel, Adverity, NinjaCat and others ship CallRail
connectors. **Do not treat their column names as CallRail's.** Each renames and reshapes:

- Fivetran uses singular table names (`call`, `summarized_call`, `form_submission`) and historically
  *omitted* `source` from the calls table entirely — a Fivetran community thread records the gap and
  a later fix; broader call attribution fields (`call_type`, `medium`, `utm_*`) were still marked
  "planned" in that thread.
- Airbyte reads text-message *conversations* using `last_message_at` as its incremental cursor.
- Mindcloud's wrapper converts everything to camelCase (`businessPhoneNumber`, `customerCity`).

### 2.5 Recommendation for our mock

**Generate the API v3 JSON shape as canonical, and derive a flattened CSV from it.**

Reasons:
1. API field names are documented and stable snake_case. CSV column names/order are per-account UI
   settings, so there is no single "correct" CSV header to mimic.
2. The API carries **real types** — `true`/`false`, integers, and `null`. The null-vs-empty-string
   distinction is load-bearing for us: our whole unattributed-call story (§4.3) depends on being
   able to tell "CallRail does not know the source" from "the source is the string Direct". CSV
   flattens both to an empty cell.
3. `tags` is an array and `milestones` is a nested object. CSV cannot represent either without a
   lossy convention.
4. An analytics platform ingesting CallRail will realistically pull the API (directly or via
   Fivetran/Airbyte, which themselves pull the API).

The sample directory therefore ships **both**: `calls.json` / `form_submissions.json` (canonical)
and `calls.csv` / `form_submissions.csv` (the flattened view, for demos and eyeballing).

### 2.6 Frequency

| Mechanism | Realistic cadence |
|---|---|
| Webhook | seconds after call ends |
| API poll | every 5–15 min incremental; nightly full-day reconcile |
| Fivetran/Airbyte | 15 min – 6 h sync |
| Account-level CSV | monthly, manual |

Reconciliation matters: `lead_status`, `value`, `tags` and `note` are **mutable after the fact**
(a manager reviews calls days later). A row fetched at T+5min is not final. For a 3-year backfill,
treat every record as final; for live-feel demos, show a few records edited after creation.

---

## 3. `calls` — field reference

Types: `str`, `int`, `float`, `bool`, `obj`, `arr`. "Nullable" = realistically appears as `null`.
Most of the attribution block is nullable *together*.

### 3.1 Identity & plumbing

| Field | Type | Nullable | Meaning | Example |
|---|---|---|---|---|
| `id` | str | no | Call ID. 3-letter prefix + 32 lowercase hex. | `CALc05292ee74613ccc513d1e07d8510a9b` |
| `company_id` | str | no | Owning company. `COM` + 32 hex. | `COM3a7e55b9c1d24f8e9a0b7c6d5e4f3a21` |
| `company_name` | str | no | Company label. | `Triangle Comfort Heating, Cooling & Plumbing` |
| `company_time_zone` | str | yes | IANA zone configured on the company. | `America/New_York` |
| `person_id` | str | yes | CallRail's identity for the caller, stable across calls. **The closest thing to a customer key.** | `PER575c2f…` |
| `tracker_id` | str | yes | The tracker (number / pool) that received the call. `TRK` + 32 hex. | `TRKa5070e…` |

CallRail's documented ID prefixes: `ACC` account, `COM` company, `CAL` call, `TRK` tracker,
`USR` user. (`PER` for `person_id` and `FOR` for form submissions are **inferred** by analogy.)

### 3.2 Phone numbers

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `customer_phone_number` | str | no | Caller's number, **E.164** (`+19195552318`). The de-facto join key to the FSM. |
| `formatted_customer_phone_number` | str | no | Display form, `(919) 555-2318`. |
| `tracking_phone_number` | str | no | The CallRail number dialed, E.164. |
| `formatted_tracking_phone_number` | str | no | `(919) 555-0142`. |
| `business_phone_number` | str | yes | The real line the tracking number forwarded to. |

Every `*_phone_number` has a `formatted_*` twin. CallRail ships both raw and display variants for
most display-relevant fields (`formatted_duration`, `formatted_value`, `formatted_customer_name`,
`formatted_customer_location`, `formatted_tracking_source`,
`formatted_customer_name_or_phone_number`). Harmless, but it inflates the row and trips people into
joining on the formatted string.

### 3.3 Caller identity

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `customer_name` | str | **often null** | Caller ID name, or a name typed by a CSR, or edited later. |
| `customer_city` / `customer_state` / `customer_country` | str | yes | Derived from the number's exchange — **where the number was issued, not where the caller is.** |
| `first_call` | bool | no | `true` if this is this caller's first call to this company. |
| `prior_calls` | int | no | Count of earlier calls from this caller. `0` on a first call. |
| `total_calls` | int | no | `prior_calls + 1`. |

So yes — **first-time vs repeat caller is a first-class field**, two ways (`first_call`,
`prior_calls`). Both are computed on the caller's phone number within a company.

`customer_name` is the field people hope will solve the FSM join. It will not: on an inbound cold
call from a mobile it is frequently `null` or a carrier CNAM string, and when present it may be a
billing name, not the homeowner.

### 3.4 Call mechanics

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `direction` | str | no | `inbound` \| `outbound`. For our business, overwhelmingly `inbound`. |
| `duration` | int | no | **Seconds.** `0` for a missed call. |
| `formatted_duration` | str | no | `m:ss`, e.g. `6:07`. (Some connectors redefine this as an integer — do not trust connector docs here.) |
| `answered` | bool | no | `true` answered, `false` not. |
| `answer_status` | str | no | `answered` \| `missed` \| `voicemail`. |
| `voicemail` | bool | no | `true` if the call ended in voicemail. |
| `start_time` | str | no | ISO 8601 **with offset, in the company's local time** (§3.7). |
| `created_at` | str | no | Record creation. |
| `agent_email` | str | yes | Email of the CallRail user who answered. |
| `device_type` | str | yes | `mobile` \| `desktop`. **Only for session (website-pool) trackers.** |
| `recording` | str | yes | URL to the recording API endpoint. |
| `recording_player` | str | yes | Shareable player URL. |
| `recording_duration` | int | yes | Seconds of audio. |

**Answered / missed / voicemail is a three-state thing, not a boolean.** CallRail's rule: a call
unanswered for ~15 seconds that does *not* reach a detected voicemail system is **Missed**; if a
voicemail on the destination number *is* detected, it is **Voicemail**. So do **not** derive
voicemail from `answered == false`. Model all three of `answered`, `answer_status` and `voicemail`
and keep them consistent:

| answer_status | answered | voicemail | duration |
|---|---|---|---|
| `answered` | `true` | `false` | > 0 |
| `missed` | `false` | `false` | `0` |
| `voicemail` | `false` | `true` | > 0 (message length) |

There is also a `call_type` filter/enum whose documented values **mix direction with status** —
`first_call`, `missed`, `abandoned`, `voicemails`, `inbound`, `outbound`, `voice_assist`. It is a
filter vocabulary, not a clean status column. Prefer `answer_status`.

### 3.5 Attribution

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `source` | str | **yes — this is the big one** | The marketing source. See §4. |
| `source_name` | str | yes | **Name of the tracker**, not the source. e.g. `Website pool`, `Google Ads - Search`. |
| `formatted_tracking_source` | str | yes | Display form of the tracker name. |
| `medium` | str | yes | `cpc`, `organic`, `direct`, `referral`, `direct_mail`, `lsa`, `paid_social`, … |
| `campaign` | str | yes | Campaign name. |
| `keywords` | str | yes | Search keyword, where available. |
| `referring_url` | str | yes | Full referrer URL. |
| `referrer_domain` | str | yes | Host of the referrer. |
| `landing_page_url` | str | yes | First page of the session, query string intact. |
| `last_requested_url` | str | yes | Last page viewed before calling. |
| `gclid` | str | yes | Google click ID, from the landing-page query. **Session trackers only.** |
| `fbclid` | str | yes | Meta click ID. Same caveat. |
| `msclkid` | str | yes | Microsoft click ID. Same caveat. |
| `utm_source` / `utm_medium` / `utm_campaign` / `utm_term` / `utm_content` | str | yes | Raw UTMs parsed off the landing page. |
| `milestones` | obj | yes | Multi-touch attribution block (§4.4). |

**`source_name` ≠ `source`.** `source_name` is the tracker's label. For a source tracker
("Google Ads - Search") it happens to look like a source. For a website pool it is literally
`Website pool` for every call, attributed or not. Anyone who reaches for `source_name` because
`source` is null will file a third of their calls under "Website pool".

**`source` has the medium baked into the string.** CallRail emits values like `Google Ads` and
`Google Organic`, not `google` + `cpc`. So `source` and `utm_source` are *different vocabularies*
and will not join. CallRail's paid/organic classification: if `utm_medium` contains `ppc`, `cpc`,
`paid_social`, `paid` or `_ad`, or a click ID is present, it's paid; otherwise it defaults to
organic.

### 3.6 Qualification, value, annotation

| Field | Type | Nullable | Meaning |
|---|---|---|---|
| `lead_status` | str | yes | `good_lead` \| `not_a_lead` \| `previously_marked_good_lead` \| `null`. |
| `good_lead_call_id` | str | yes | The call at which this caller first became a good lead. |
| `good_lead_call_time` | str | yes | When that happened. |
| `value` | float | yes | Call value in account currency. |
| `formatted_value` | str | no | `$289.00`, or **`--` when unset** — not an empty string. |
| `tags` | arr[str] | no | `[]` when none. **Free text, account-defined.** |
| `note` | str | yes | Free-text CSR note. |

`lead_status`, `value`, `note`, `customer_name` and `tags` are all **writable** via the Update Call
endpoint, and editable in the UI. There is an `append_tags` flag controlling whether a write adds
to or replaces existing tags.

#### Is there a "booked" concept?

**Not as a first-class field.** This is important for our model. What exists:

- **`tags`** — free text. A shop that cares about booking rate creates its own tag, typically
  literally `Booked Appointment` or `Booked`. Names like "qualified lead", "booked appointment",
  "existing customer" appear in third-party setup guides as *recommended examples*, not built-ins.
- **`lead_status`** — a three-state lead/not-lead judgement, *not* a booking flag. A price shopper
  who never books is still a `good_lead`.
- **Keypad Scoring** — the CSR presses keys during or after the call to score it as a lead, add a
  tag, and record a value. **Manual.**
- **Conversion Signals** (Premium Conversation Intelligence) — AI reads the transcript and detects
  outcomes. The scheduling template emits **Booked / Not Booked / Requested**, and a fired signal
  can auto-apply tags, values and lead qualification. **This is the only automatic booked flag, and
  it is plan-gated.**
- **Lead Score** (Premium CI / Voice Assist) — rates completed calls Very Good / Good / Fair /
  Poor / Very Poor. Requires a completed call. Separate from `lead_status`; the newer labels do not
  map onto the older `good_lead` / `not_a_lead` values, which look like legacy API-level names.
- **Voice Assist** applies system tags with a reserved prefix, e.g. `Voice Assist - Lead Qualified`,
  `Voice Assist - Lead Disqualified`, `Voice Assist - Schedule request`.

**Implication for generation:** model "booked" as a **tag**, applied **manually and
inconsistently** — not a column, not universally present. Realistically 10–20% of genuinely booked
calls will be missing the tag because the CSR forgot. That inconsistency is a feature of the demo,
not a bug: it is exactly why an analytics platform is worth buying.

### 3.7 Dates and timezones

`start_time` is ISO 8601 **in the company's configured timezone, with a UTC offset** —
*not* UTC. Millisecond precision. A CallRail community manager confirmed the shape on a real
payload: `"start_time": "2017-01-24T11:27:48.119-05:00"` (`.119` = ms, `-05:00` = offset).

```
YYYY-MM-DDTHH:MM:SS.mmm±HH:MM
```

Consequences to model:

- **The offset changes with DST.** Same company, `-04:00` in October and `-05:00` in November. Our
  samples deliberately straddle the 2026-11-01 US DST boundary so any parser that assumes a fixed
  offset breaks on the sample.
- **Not every timestamp uses this convention.** `created_at` on *companies* and `event_date` inside
  `milestones` are documented as **UTC**. Do not assume one rule per payload.
- `company_time_zone` carries the IANA zone — but is reportedly **plan-gated via the API** (null on
  lower tiers), so you cannot rely on it to interpret the offset. Store the offset.
- Storage advice for our platform: keep the original string, plus a derived UTC instant, plus the
  local wall-clock. Hour-of-day analysis ("after-hours missed calls") needs local time; joining to
  FSM jobs needs UTC.

### 3.8 Trackers and tracking numbers

One company has **many** tracking numbers. Two tracker types:

- **Source tracker** — one number per traffic source. Google Ads gets one, LSA one, the Google
  Business Profile one, the truck wrap one, the Valpak insert one. A call to it carries that
  tracker's **configured** source settings; there is no web session involved, so `gclid`,
  `device_type`, `landing_page_url` and `referring_url` are **null by design**.
- **Session tracker** — a **pool** of numbers rotated among website visitors so each call maps to
  one visitor session. This is what yields real session attribution. `pool_size` is configurable
  (a wrapper reports a 4–50 range; guides suggest peak-hourly-visitors ÷ 4, floor of 4; 4–10 is
  typical). Each pool number is billed separately, which caps how large shops size them.

**Realistic tracker set for a $5M HVAC+plumbing shop (what the samples use):**

| Tracker | Type | Number | `source` emitted |
|---|---|---|---|
| Google Ads - Search | source | +1 919 555 0142 | `Google Ads` |
| Google Local Services Ads | source | +1 919 555 0171 | `Google Local Services Ads` |
| Google Business Profile | source | +1 919 555 0188 | `Google My Business` |
| Microsoft Ads - Search | source | +1 984 555 0164 | `Bing Ads` |
| Valpak Direct Mail - Q4 | source | +1 919 555 0159 | `Valpak` |
| Truck Wraps & Yard Signs | source | +1 919 555 0133 | `Offline` |
| Website pool | session (8 numbers) | +1 984 555 0201…0208 | varies / `null` |

Metro: Raleigh–Durham, NC. Area codes **919** and **984** (genuine overlay pair for that metro).
All subscriber numbers use the `555-01xx` reserved-fictional block where plausible.

**Pool exhaustion is a real generator constraint.** With 8 pool numbers, two simultaneous visitors
can be served the same number, and attribution gets mis-assigned. More commonly, a number is
re-issued to a new visitor before the old one calls — so the call is attributed to the *wrong*
session. Sprinkling a couple of plausibly-wrong attributions into 3 years of data is more honest
than perfect data. Also: if someone hard-codes a pool number on a page or hands it out offline,
calls arrive with **no session at all** — the single largest source of unattributed calls.

---

## 4. Unattributed / direct calls — the exact representation

This has a precise answer and it is **two different things**, which we must not collapse.

### 4.1 No session at all → `source` is null, UI shows "Unknown"

A call to a **session/pool** number where CallRail has no matching visitor session. Causes CallRail
documents: the pool number was hard-coded on the page (bypassing the DNI swap), the number was
shared offline (yard sign, truck, mailer, a customer's fridge magnet), or the pool is too small for
traffic volume.

- The Call Log UI renders **"Unknown Source"**.
- In the API, the attribution block is **null** — `source`, `medium`, `campaign`, `keywords`,
  `referring_url`, `landing_page_url`, `gclid`, `device_type` all `null`.
- `source_name` is **still populated** with the tracker name — literally `Website pool`. A
  practitioner's ETL writeup found *32 of 34* unattributable calls in a 30-day window came back as
  `source_name: "Website pool"`.

> There is a `Direct` string and there is a null. "Unknown" is **a UI label, not a stored value.**
> We should not emit the literal string `"Unknown"` as `source`. (Confidence: *inferred* — see
> CONFIDENCE. The UI label and the null attribution block are documented separately; that the API
> stores null rather than a sentinel string is an inference from the UI label plus the
> `source_name: "Website pool"` observation.)

### 4.2 Session exists but is unrecognizable → `source` is the literal string `Direct`

CallRail's attribution docs: when a source is not recognised and no usable UTM parameter is found,
it **defaults to `Direct`, or the referrer domain if one is available**. So:

- `source` = `"Direct"` (capital D, a real stored string)
- `medium` = `"direct"`
- `landing_page_url` **is** populated — they did browse the site
- `referring_url` is null

### 4.3 The distinction, and why it matters to us

| Case | `source` | `source_name` | `landing_page_url` | UI |
|---|---|---|---|---|
| No session | `null` | `Website pool` | `null` | "Unknown Source" |
| Session, no identifiable origin | `"Direct"` | `Website pool` | populated | "Direct" |
| Source tracker (offline channel) | configured, e.g. `Offline` | tracker name | `null` | the source |
| Session, identified | `Google Ads` etc. | `Website pool` | populated | the source |

Two different failure modes that look the same to a naive query. As the practitioner writeup put
it: *"CallRail doesn't know"* and *"we didn't ask"* are indistinguishable downstream unless you
keep the null/`Direct` difference. **Our mock must preserve it.** A dashboard that lumps them is
wrong in a way a prospect will recognise.

Note also that **`Direct` absorbs calls that originated elsewhere** — offline, dark social, a
word-of-mouth referral where the customer searched the brand name. Treat `Direct` as "attribution
failed", not as a channel.

### 4.4 `milestones` — first-touch vs last-touch

Multi-touch attribution lives in a nested `milestones` object, returned on
*Listing All Calls* / *Retrieving a Single Call* **only when `milestones` is requested via field
selection**, and included automatically in call and form-submission **webhook** events.

Milestone keys: **`first_touch`**, **`lead_creation`**, **`qualified`**, and **`last_touch`**
(last-touch was added later, in 2023). Each holds a touchpoint with its own
`event_date` (**UTC**), `source`, `medium`, `campaign`, `keywords`, referrer and landing page.

CallRail's models built on these:

| Model | Credit |
|---|---|
| First Touch | 100% to the first engagement |
| Lead Creation | 100% to the last touch before the call/text/form |
| 50/50 | split between first touch and lead creation |
| Qualified | 100% to the last touch before the lead was scored qualified |
| W-Shaped | split across first touch, lead creation, qualified |

Terminology is genuinely inconsistent across CallRail's own materials: one place calls
*Lead Creation* "last touch", another calls *Qualified* "last touch". Pin to the key names, not the
prose. First Touch and Last Touch are also available as **Call Log columns** and are included in
Call Log / Lead Attribution Report exports.

**For generation:** for a single-session first-time caller — the common HVAC case — `first_touch`,
`lead_creation` and `last_touch` are all **the same touchpoint**. Multi-touch divergence should
appear only for the minority who researched over days (system-replacement shoppers, not no-cool
emergencies). `qualified` should be null wherever `lead_status` isn't `good_lead`.

### 4.5 Self-Reported Attribution

On qualifying plans CallRail reads the transcript and assigns a source from a list, or marks the
call **"no attribution found"**. A *third* representation of unattributed. Plan-gated; our mock
company should **not** have it on — but worth knowing it exists, because a prospect on Premium CI
will have a fourth source column.

---

## 5. The ServiceTitan linkage question

**Our team's belief was: there is no foreign key; attribution must be reconstructed by matching the
caller's phone number to a customer record plus a time window.**

### Verdict: correct, with two refinements.

**(a) CallRail does have a native ServiceTitan integration.** It is a real, marketed partnership —
CallRail is listed in the ServiceTitan marketplace, and the two companies announced the partnership
in August 2024 aimed squarely at home-services contractors.

**(b) It is a one-way push *into* ServiceTitan.** CallRail posts call details and attribution data
to ServiceTitan's **`ExternalCallAttributions`** endpoint (ServiceTitan Public API V2, intended for
external call-tracking software). Calls then surface on ServiceTitan's Marketing page / Marketing
Pro dashboard. The documented payload is web-session attribution **based on last touch**:

- landing page URL and referrer URL
- click IDs: `gclid`, `fbclid`, `msclkid`
- `utm_source`, `utm_medium`, `utm_campaign`

**(c) Nothing documented comes back.** No source — CallRail's, ServiceTitan's, or the ServiceTitan
marketplace listing — describes a ServiceTitan job ID, booked flag, or job revenue being written
onto the CallRail call record. Searching CallRail's API surface for an external-CRM-ID field turns
up nothing. The documented pattern runs the **other** direction: CallRail's call `id` gets stored
*in* the CRM. GoHighLevel's integration has a `callrail_id` text field; Nutshell's has
`callrail_id`; the Salesforce field list sends CallRail's `person_id` and `tags` outward. The
writable fields on a CallRail call are `customer_name`, `note`, `lead_status`, `value`, `tags` — a
job ID could be *stuffed* into `note` or `tags` by a custom build, but nothing documents that
happening natively.

**Two dissenting sources, both weak.** One agency blog claims revenue recorded in ServiceTitan is
"directly tied back to the original marketing touchpoint in CallRail"; one integration vendor's
tutorial claims job outcomes return "via webhook". Neither is CallRail or ServiceTitan
documentation, both sell integration services, and neither names a field. The vendor's webhook
claim most likely describes **their own custom middleware**, not the native integration. Treat both
as unverified.

**(d) Even inside ServiceTitan the link is not automatic.** This is the refinement that strengthens
our thesis rather than weakening it:

- Matching is on the **contact**: an inbound call syncs to ServiceTitan and matches an existing
  contact, or **creates a new one**. So the same homeowner can end up duplicated.
- ServiceTitan's native lead-source attribution works on **DNIS** — the inbound number matched to
  `Campaign.DNIS`. The tracking number must be linked to a campaign in *both*
  Settings → Phones → Phone Numbers *and* Settings → Operations → Campaigns, or attribution breaks
  silently.
- **Lead-to-job conversion is explicit.** `ConvertLead` must be called through the lead record; it
  **does not happen automatically when a job is booked from the same call.** So even a perfectly
  synced call can sit beside a booked job with nothing connecting them.
- ServiceTitan has a configurable **Marketing Attribution Window** ("Use Marketing Window" toggle
  plus a lookback). Where multiple jobs fall inside the window, each inherits the campaign and
  attribution of the **first** job in that window. Length is configurable, not a fixed default.
  (A third-party adapter uses 90 days — that is *their* choice, not a ServiceTitan default.)
- Installing a third-party DNI script alongside ServiceTitan's own DNI **conflicts**; they must not
  both run on the same site.

### What this means for our data model

1. **Generate no FK.** No `servicetitan_job_id`, no `booked_job_id`, no external-CRM column on the
   call record. Adding one would make our demo data unrealistically clean and would quietly misrep
   the product's value.
2. **The join key is `customer_phone_number` (E.164) + a time window.** Secondary keys:
   `person_id` (stable per caller within CallRail, so it dedupes the *CallRail* side but means
   nothing to ServiceTitan), and `customer_name` where present.
3. **Make the join imperfect on purpose.** Suggested shares for generation — all **estimates**,
   reasoned from the mechanics above, not measured:

   | Case | Share of inbound calls | Why |
   |---|---|---|
   | Clean match: phone matches exactly one FSM customer, job within window | ~55% | the happy path |
   | No job at all (genuinely didn't book) | ~25% | price shoppers, out-of-area, wrong number, spam |
   | Phone matches a customer but **no job in the window** | ~8% | billing question, rescheduling, status check |
   | **Ambiguous**: phone matches, but 2+ jobs in the window | ~5% | multi-unit landlords, repeat emergencies |
   | **Unmatchable**: number never appears in the FSM | ~5% | called from a work/mobile number, booked under a spouse's number, duplicate contact created |
   | Matches the **wrong** customer | ~2% | recycled number, or a contact duplicate |

4. **Model the window explicitly, and make it ragged.** Most bookings happen on the call (minutes).
   But a system-replacement lead calls in March and buys in June. Suggested gap distribution for
   calls that do convert: ~70% same day, ~15% 1–7 days, ~10% 8–45 days, ~5% 46–180 days. This is
   why a fixed 24-hour join window under-reports high-ticket work — a genuinely good insight to
   surface in a demo.
5. **Duplicate FSM customers are part of the story.** The integration creates a contact when it
   can't match one, so the mock FSM data should contain a few near-duplicate customers that only
   phone-number matching reveals.
6. **Treat `Booked Appointment` tagging and the FSM job as independent, imperfectly-agreeing
   signals.** Calls tagged booked with no job (CSR optimism, cancellation) and jobs with no tagged
   call (CSR forgot) should both exist. Reconciling them is precisely the analytics product.

---

## 6. `form_submissions` — field reference

Same attribution machinery as calls, different event.

| Field | Type | Nullable | Meaning | Example |
|---|---|---|---|---|
| `id` | str | no | Submission ID. (`FOR` prefix is **inferred**.) | `FOR8d1a…` |
| `company_id` | str | no | Owning company. | `COM3a7e…` |
| `person_id` | str | yes | Caller/submitter identity, shared with calls. | `PER…` |
| `form_data` | obj | no | **All form fields and values, keyed by the form's own field names.** | see below |
| `form_url` | str | no | Page the form lives on. | `https://…/contact` |
| `landing_page_url` | str | yes | First page of the session, query string intact. | |
| `referrer` | str | yes | Referrer. | `https://www.google.com/` |
| `referring_url` | str | yes | Full referring URL. Overlaps `referrer`. | |
| `submitted_at` | str | no | ISO 8601 with offset, company-local (same rules as `start_time`). | `2026-11-06T19:37:14.882-05:00` |
| `first_form` | bool | no | First form submission from this person. | `true` |
| `customer_phone_number` | str | yes | **E.164**, parsed out of `form_data`. | `+19195552583` |
| `formatted_customer_phone_number` | str | yes | `(919) 555-2583` | |
| `customer_name` | str | yes | Name captured from the form. | |
| `formatted_customer_name` | str | yes | Display form. | |
| `customer_email` | str | yes | Email captured from the form. | |
| `source`, `medium`, `campaign`, `keywords` | str | yes | Same semantics and same null conventions as calls (§4). | |
| `gclid`, `fbclid`, `msclkid`, `utm_*` | str | yes | Same as calls. | |
| `milestones` | obj | yes | Same block as calls; last-touch auto-included in form webhooks. | |
| `lead_status`, `value`, `tags`, `note` | — | yes | Same qualification fields as calls. | |

**`form_data` is the authoritative payload and it is schema-less.** Keys are whatever the form's
inputs are named, so they differ per form and change whenever marketing edits the form. CallRail
then **parses a phone number out of `form_data`** and uses it to find-or-create a customer record,
promoting it to the top-level `customer_phone_number`. Name and email get promoted similarly.

Consequences:
- If a form has no phone field (newsletter signup), `customer_phone_number` is **null** and the
  submission **cannot be joined to an FSM job at all**. Generate some of these.
- The promoted value can be wrong — a mistyped or international number, or a phone typed into the
  "message" field.
- Three years of history means **the `form_data` key set drifts over time**. A realistic generator
  should rename a key or two partway through the history (`phone` → `phone_number`,
  adding `service_needed`). This is a genuine ingestion gotcha and makes the mock data credible.

Confirmed field list from CallRail's form-submission **webhook**: `id`, `company_id`, `form_data`,
`form_url`, `landing_page_url`, `referrer`, `submitted_at`, `referring_url`, `first_form`, `source`,
`keywords`, `campaign`, `medium`, `utm_source`, `utm_medium`, `utm_campaign`. Note that list omits
the `customer_*` fields that the API object has — the webhook and API shapes are close but **not
identical**.

`form_submissions` also supports write operations (updating a submission; creating one for a
company), so like calls it is **mutable after creation**.

---

## 7. Text / SMS — is it a separate export?

**Yes. CallRail does capture SMS, and it is a separate dataset — out of scope for `calls`.**

- API: `GET /v3/a/{account_id}/text-messages.json`, and
  `GET /v3/a/{account_id}/text-messages/{conversation_id}.json` for one thread.
- **The unit is a *conversation*, not a message.** A list row carries `id`, customer name and phone
  number, `state`, last-message time, and the **two most recent messages**. Full threads require
  the single-conversation endpoint. Messages are ordered **most recent first**.
- Airbyte's connector reads these conversations with **`last_message_at`** as its incremental
  cursor — which confirms conversation-level granularity, and means **a conversation row mutates**
  every time a new message arrives.
- The **account-level export** lists text messages as its own selectable dataset, alongside phone
  calls, form submissions, leads and call recordings.
- Older connectors (Domo) still point at the **v2** path `/a/{id}/text-messages.json`.

**Recommendation:** treat SMS as a distinct `text_conversations` entity if we model it at all, with
a nested or child `messages` collection — never as rows in `calls`. For this demo it is reasonable
to skip SMS or include a thin version; residential HVAC/plumbing does use texting (appointment
confirmations, "tech is on the way"), but inbound *lead* volume via SMS is small next to calls.
Note it is **mutable and conversation-grained**, which makes it the awkward one to warehouse.

---

## 8. Realistic distributions for generation

Sources are vendor and marketing blogs unless stated. **Benchmarks marked (B) have published
support; those marked (E) are my reasoned estimates with no benchmark found.** Say so in the demo
if asked.

### 8.1 Answered vs missed — **(B)**

Published inbound answer-rate benchmarks for home services: **~68% industry average**, **91%+ top
quartile**, **≤51% bottom quartile**.

A 25-tech, $5M shop with a real CSR team should sit **above** average:

| | Share of inbound calls |
|---|---|
| Answered | **72%** |
| Missed (rang out, no voicemail) | **19%** |
| Voicemail | **9%** |

Make it **seasonal and time-of-day dependent** — this is where the demo earns its keep:
- First heat wave / first freeze: volume spikes 2–3×, answer rate drops into the 50s.
- After-hours (before 7am, after 6pm, weekends): answer rate much lower, voicemail share much
  higher. Tag those `After Hours`.
- Monday mornings and the morning after a storm: worst answer rates of the year.

### 8.2 Booking rate — **(B)**

The best-sourced figure is ServiceTitan platform data (June 2022): **all trades ~42%**, **plumbing
43%** (highest), **electrical 41%**, **HVAC 38%**, garage door and water treatment 31%. Other
vendor figures: CallCap **46%**; one benchmark table **42%**; "strong" cited variously as 50–65%
and 62–70%; one vendor claims 80–88% top-quartile.

Two things to get right:

1. **Booking rate is measured on *answered* (or qualified) calls**, not total inbound. Sources
   routinely exclude spam, wrong numbers and out-of-area. Our platform should expose both
   denominators — the gap between them is itself an insight.
2. **It scales with company size.** One table runs from ~20–25% under 5 techs to **~55–60% at 25+
   techs**, and the ServiceTitan data shows the same gradient.

At 25 techs with a mixed HVAC+plumbing book:

| Metric | Value |
|---|---|
| Booked / **answered** call | **~55%** |
| Booked / **answered & qualified** (excl. spam, wrong number, out-of-area) | **~62%** |
| Booked / **all inbound** | **~40%** |

Vary by source — this is one of the most valuable demo insights, and it is **(E)**: LSA and GBP
callers are high-intent and book best (~60–65% of answered); paid search mid (~55%); `Direct` and
unattributed mid-low (~50%, a mix of existing customers and tyre-kickers); offline/direct-mail
lowest (~40–45%, coupon shoppers). Also: plumbing emergencies book higher than HVAC replacement
enquiries, and repeat callers book higher than first-timers.

### 8.3 Unattributed share — **(E), weakly supported**

**No reliable benchmark exists.** The one published figure found is CallRail's own co-marketing
claim that *one in five* calls generated by connected-TV campaigns don't appear in attribution —
CTV-specific, vendor-published, not a general baseline. CallRail's guidance is effectively
"measure it in your own account".

Reasoned estimate for a shop with a modest pool, a Google Business Profile, truck wraps and
mailers:

| | Share of all inbound calls |
|---|---|
| `source` = `null` (no session — "Unknown Source") | **~18%** |
| `source` = `"Direct"` (session, origin unidentifiable) | **~12%** |
| **Combined "attribution failed"** | **~30%** |

Mark this clearly as an estimate. The defensible range is roughly 20–35% combined; shops with
hard-coded numbers, undersized pools, or heavy offline spend run higher. The **null share should
rise over the 3-year history during busy seasons** (pool exhaustion) and should be *lower* for
source-tracker channels by construction (a source tracker always has its configured source).

### 8.4 Call duration — **(B), wide spread**

Published figures disagree sharply, and the disagreement is itself informative:

- HVAC-statistics vendor: routine service enquiry **5–7 min**, estimate scheduling **4–6 min**,
  repeat-customer scheduling **2–4 min**, emergency **5–8 min**.
- AI answering-service vendor, 962 real HVAC/plumbing calls: **median 58 seconds**, **93% under 3
  minutes**.
- Call-centre article: plumbing inbound **4–6 min**.

The 58-second median comes from an AI-receptionist vendor whose call mix is skewed to overflow and
after-hours, so it under-represents booking conversations; the 5–7 minute figures come from a
company selling CSR training, which may over-represent them. Both are vendor-published.

Model duration **conditional on outcome** — this reconciles the sources. Lognormal-ish, right-tailed:

| Segment | Suggested distribution (seconds) |
|---|---|
| Missed | `0` exactly |
| Voicemail | 25–90, median ~50 |
| Answered, **booked**, new customer | 180–480, median ~300 |
| Answered, **booked**, repeat customer | 100–260, median ~170 |
| Answered, not booked, price shopper | 90–300, median ~170 |
| Answered, not booked, wrong number / out of area | 20–90, median ~45 |
| Answered, spam / robocall | 5–25 |
| Answered, existing customer admin (billing, reschedule) | 60–200, median ~110 |

Blended across that mix the overall median lands around **2–3 minutes** with a long right tail —
consistent with both camps once you account for their differing call mixes. **Duration is a decent
proxy for booking** (long answered call ⇒ probably booked), and leaning on it is a reasonable
fallback when the `Booked Appointment` tag is missing. Worth demonstrating.

### 8.5 Other shares — mostly **(E)**

| Thing | Suggested | Note |
|---|---|---|
| `direction` = `inbound` | ~97% | outbound only where CSRs return missed calls through CallRail |
| `first_call` = `true` | ~65% | a $5M shop has a large repeat/maintenance-plan base |
| `prior_calls` distribution | 0:65%, 1–2:22%, 3–5:9%, 6+:4% | long tail of maintenance-plan members |
| `customer_name` populated | ~45% | null on most cold mobile calls |
| `lead_status` null | ~35% | nobody reviewed the call |
| `value` populated | ~20% | manual entry; CSRs skip it |
| `tags` empty | ~40% | |
| `note` populated | ~30% | |
| `agent_email` populated | = answered calls only | null on every missed/voicemail |
| `device_type` populated | = session-tracker calls only | null on all source-tracker calls |
| `gclid` populated | ~70% of `Google Ads` session calls | lost when the user strips params or lands via a redirect |
| Spam / robocall share | ~6% of inbound | rising over the 3-year history |
| Form submissions : calls | ~1 : 5 | phone dominates in this trade; forms skew to replacement quotes and after-hours |
| Weekly seasonality | Mon ≈ 1.35× mean, Sat–Sun ≈ 0.35× | |
| Annual seasonality | Jul–Aug and Jan peaks (~1.8×), Apr–May and Oct–Nov troughs (~0.6×) | dual HVAC peak; plumbing is flatter with a Thanksgiving/Christmas drain spike |

---

## 9. Quirks and gotchas

1. **`fields=` changes the payload.** Sources conflict on the default: CallRail's docs say all
   fields return by default and `fields` *limits* them; a community MCP wrapper says the default is
   lean and `fields` *adds* to it. Either way, `source_name`, `device_type`, `first_call`, `value`,
   `tags`, `note`, `person_id` and `milestones` are documented as needing explicit request on at
   least some endpoints. **Unresolved — a real integration must probe its own account.** Our mock
   should emit the full field set and document that an ingester has to ask for it.
2. **`source_name` is the tracker, not the source** (§3.5). The most common analysis error.
3. **`source` bakes the medium in** (`Google Ads`, not `google`/`cpc`), so it does not join to
   `utm_source`.
4. **Null vs `"Direct"` vs the UI's "Unknown"** are three different things (§4).
5. **`start_time` is company-local with an offset; `milestones.event_date` is UTC.** Mixed
   conventions in one payload.
6. **The offset moves with DST.** Fixed-offset parsers break twice a year.
7. **`company_time_zone` may be null on lower plans** — so you can't rely on it to interpret times.
8. **`answered=false` does not mean voicemail.** Read `answer_status`. ~15s unanswered with no
   detected voicemail ⇒ Missed.
9. **`call_type` mixes direction with status.** Don't use it as a status column.
10. **`formatted_value` is `--`, not empty, when unset.** CSV parsers coerce it to a string.
11. **`duration` is seconds; `formatted_duration` is `m:ss`** — but at least one connector doc
    describes `formatted_duration` as an integer. Connector docs are unreliable here.
12. **Records are mutable.** `lead_status`, `value`, `tags`, `note`, `customer_name` are editable
    days later; form submissions are updatable too. Incremental syncs on a created-at cursor will
    **miss edits**. Use updated-at or periodic re-pulls.
13. **CSV export columns are account-configurable and have been re-ordered by CallRail.** Never
    bind to column position. The Excel export also prepends a **filter cover sheet**.
14. **25-month retention.** 3 years of history is **longer than CallRail retains**. Our fictional
    company could only have the full 3 years via account-level exports. Worth mentioning in the
    demo — it is a real reason to own a warehouse.
15. **Connector schemas ≠ CallRail schemas.** Fivetran singularises table names and shipped without
    `source` on calls for a while; Mindcloud camelCases; Supermetrics/Windsor/NinjaCat invent their
    own names. Don't model from them.
16. **API keys are scoped to the creating user**, so an export can silently omit companies that
    user cannot see.
17. **`customer_city`/`state` are derived from the number's exchange**, not the caller's location.
    Mobile numbers keep their original area code forever. Do not use them for geo analysis.
18. **Pool exhaustion mis-attributes.** A recycled pool number can attach the wrong session.
19. **Transcript-derived fields are plan-gated** (transcripts, Conversion Signals, Lead Score,
    Self-Reported Attribution, possibly `company_time_zone`). A mock that fills them uniformly looks
    wrong to anyone who knows the product.
20. **Form `form_data` keys are schema-less and drift.** No stable contract.
21. **Forms without a phone field cannot be joined to the FSM at all.**
22. **Webhook and API shapes differ slightly** — the documented form-submission webhook field list
    omits the `customer_*` fields the API object carries.
23. **ServiceTitan's own DNI conflicts with third-party DNI.** Both on one site breaks tracking.

---

## 10. Sample files

In `/home/user/insights-room/samples/callrail/`:

| File | Rows | Notes |
|---|---|---|
| `calls.json` | 22 | **Canonical.** API v3 list-response envelope, full field set, nested `milestones`, real nulls. |
| `calls.csv` | 22 | Flattened mirror. `tags` comma-joined, nulls as empty, `milestones` dropped. |
| `form_submissions.json` | 20 | **Canonical.** API v3 envelope with nested `form_data`. |
| `form_submissions.csv` | 20 | Flattened; `form_data` promoted to columns. |

Fictional company: **Triangle Comfort Heating, Cooling & Plumbing**, Raleigh–Durham NC
(area codes 919/984, `555-01xx` reserved block), `America/New_York`.

Actual distributions in the sample (small-n, so they only approximate §8):

| | calls.json |
|---|---|
| Rows | 22 |
| Answered | 16 (72.7%) |
| Missed / Voicemail | 4 / 2 |
| Tagged `Booked Appointment` | 9 — **56% of answered**, 41% of all |
| `source` = `null` (no session) | 6 (27%) |
| `source` = `"Direct"` | 2 |
| Answered duration min / median / max | 58s / 269s / 404s |
| First-time / repeat callers | 19 / 3 |

Sources present: `Google Ads`, `Google Local Services Ads`, `Google My Business`, `Google Organic`,
`Bing Ads`, `Valpak`, `Offline`, `Direct`, `null`.
Forms add `Facebook`, `Nextdoor`, `Bing Organic`, `DuckDuckGo Organic`.

Deliberate features worth pointing at in a demo:

- **DST boundary.** Records straddle 2026-11-01: October rows carry `-04:00`, November rows
  `-05:00`. A fixed-offset parser breaks on this file.
- **A booked, answered call with `source: null`** (`2026-11-30`, pool number) — the hard case.
- **`source_name: "Website pool"` on every pool call**, attributed or not — including the nulls.
- **A repeat caller appearing twice** (`+19195554491`): a missed call on 10/06 with
  `first_call: true, prior_calls: 0`, then a voicemail on 11/02 with
  `first_call: false, prior_calls: 1`.
- **A customer whose booked call and later admin call** both appear (Rosalind Achebe,
  `+19195553077`), with `lead_status` moving to `previously_marked_good_lead`.
- **Source-tracker calls have null `gclid` / `device_type` / `landing_page_url`** by construction
  (LSA, GBP, Valpak, truck wrap) — contrast with pool and Google Ads calls.
- **An answered call with no `Booked Appointment` tag but a 233s duration** and a note showing the
  caller nearly booked — the "duration as fallback signal" case.
- **A form submission with no phone number at all** (`Newsletter Signup`, tagged `Spam`) — joinable
  to nothing.
- **`formatted_value` is `--`** wherever `value` is null.
- **No `servicetitan_job_id` anywhere**, by design (§5).

---

## CONFIDENCE

### Verified — stated in CallRail's own docs/support or ServiceTitan's docs (via search-result excerpts)

- Endpoint paths: `/v3/a/{account_id}/calls.json`, `/calls/{call_id}.json`,
  `/form_submissions.json`, `/text-messages.json`, `/text-messages/{conversation_id}.json`.
- API key in `Authorization` header; paginated; relative pagination advised for calls.
- `fields=` parameter exists and gates at least some fields.
- `start_time` is ISO 8601 with offset in the account's current timezone, millisecond precision.
  Shape confirmed on a real payload by a CallRail community manager:
  `"2017-01-24T11:27:48.119-05:00"`.
- `milestones.event_date` is UTC; company `created_at` is UTC.
- `direction` ∈ {`inbound`, `outbound`}; `answered` is bool; `voicemail` is bool;
  `answer_status` ∈ {`answered`, `missed`, `voicemail`}; `duration` in seconds.
- Missed-vs-voicemail rule: ~15s unanswered with no detected destination voicemail ⇒ Missed.
- `call_type` filter enum: `first_call`, `missed`, `abandoned`, `voicemails`, `inbound`,
  `outbound`, `voice_assist`.
- `first_call` (bool) and `prior_calls` (int, 0 on first call) both exist.
- `agent_email` = email of the user who answered.
- `source_name` = name of the tracking number within CallRail.
- `device_type` ∈ {`mobile`, `desktop`}, session/website trackers only.
- `gclid` / `fbclid` captured from the landing-page parameter, session trackers only.
- `tracker_id`, `person_id`, `note`, `value`, `tags` (with `append_tags`) exist; `customer_name`,
  `note`, `lead_status` writable.
- `milestones` keys: `first_touch`, `lead_creation`, `qualified`, `last_touch`; last-touch added
  2023 and auto-included in call and form webhooks.
- The five attribution models (First Touch, Lead Creation, 50/50, Qualified, W-Shaped).
- Attribution fallback: unrecognised source with no usable UTM ⇒ **`Direct`**, or the referrer
  domain if available. Paid classification via `utm_medium` containing `ppc`/`cpc`/`paid_social`/
  `paid`/`_ad`, else default organic.
- "Unknown Source" in the Call Log = no associated click or visitor tracking session; causes
  include hard-coded pool numbers, offline sharing, undersized pools.
- Tracker types `source` and `session`; `pool_size` configurable.
- Form submission object fields: `id`, `company_id`, `person_id`, `form_data`, `form_url`,
  `landing_page_url`, `referrer`, `referring_url`, `submitted_at`, `first_form`,
  `customer_phone_number`, `customer_name`, `customer_email`,
  `formatted_customer_phone_number`, `formatted_customer_name`, `source`, `keywords`, `campaign`,
  `medium`, `milestones`. CallRail parses a phone number out of `form_data` to find-or-create a
  customer.
- Text messages are **conversation**-grained; list rows carry the two most recent messages,
  newest-first.
- Account-level export: admin-only, emailed `.zip`, monthly breakdown, separate datasets for calls /
  forms / leads / texts / recordings; hours-to-days to produce.
- Call Log export: `Edit Columns`; Excel / Excel All Columns / Excel with transcriptions / Print;
  cover sheet lists filters; CallRail re-ordered the default columns.
- 25-month retention.
- ID prefixes `ACC`, `COM`, `CAL`, `TRK`, `USR`; 32 hex characters after the prefix.
- Conversion Signals (Premium CI): scheduling template emits **Booked / Not Booked / Requested**;
  can auto-apply tags, values, lead qualification. Lead Score (Premium CI / Voice Assist): Very
  Good → Very Poor, requires a completed call. Keypad Scoring is manual. Voice Assist system tags
  (`Voice Assist - Lead Qualified` etc.).
- Self-Reported Attribution exists and can return "no attribution found".
- **ServiceTitan:** CallRail pushes to `ExternalCallAttributions` (ServiceTitan Public API V2, for
  external call-tracking software); documented payload is last-touch landing page + referrer URLs,
  `gclid`/`fbclid`/`msclkid`, and `utm_source`/`utm_medium`/`utm_campaign`. Calls match existing
  contacts or create new ones. Native lead-source attribution uses DNIS ↔ `Campaign.DNIS` and needs
  the number linked in both Phone Numbers and Campaigns. `ConvertLead` is explicit and does **not**
  fire automatically when a job is booked from the same call. A configurable Marketing Attribution
  Window exists; within it, jobs inherit the first job's attribution. Third-party DNI conflicts
  with ServiceTitan's DNI.
- Partnership announced August 2024; CallRail in the ServiceTitan marketplace.

### Inferred — reasoned from the above, not stated anywhere

- **`source` is `null` (not a sentinel string) for no-session calls.** The UI label "Unknown
  Source" and the attribution-block emptiness are documented separately; that the stored value is
  null rather than `"Unknown"` is inferred, supported by a practitioner's observation that
  unattributable calls return `source_name: "Website pool"` with no usable source.
  **If one thing here deserves a 10-minute check against a live account, it is this** — it drives
  our null convention.
- `PER` prefix for `person_id` and `FOR` for form-submission `id` — by analogy with the documented
  prefixes. Not confirmed.
- The exact `formatted_*` twin field list; `--` as `formatted_value`'s empty sentinel; the
  `formatted_customer_name_or_phone_number` field name. Seen in connector docs, which rename
  things.
- `last_requested_url`, `msclkid` and `utm_*` as top-level **call** fields. `msclkid` and
  `last_requested_url` did not appear in any search result for the calls object; `utm_*` are
  confirmed for form submissions and appear in an MCP wrapper's `fields` example for calls. Low
  risk (they'd be null in our data anyway) but flagged.
- `recording_duration`, `recording_player`, `good_lead_call_id`, `good_lead_call_time`,
  `total_calls`, `referrer_domain`, `company_name`, `created_at` on calls — all appear in CallRail's
  Salesforce field catalogue or connector docs rather than the API reference.
- `lead_status` values `good_lead` / `not_a_lead` / `previously_marked_good_lead` / `null`. From
  Supermetrics; another connector lists a different set, and CallRail's newer Lead Score labels
  (Very Good…Very Poor) don't match. Likely **legacy API-level values**, still what the API returns,
  but the enum has demonstrably changed over time.
- That `Booked Appointment` is a *conventional* tag name rather than a built-in. Third-party guides
  present it as a recommended example; CallRail documents no built-in booking tag outside
  Conversation Signals/Voice Assist.
- The call `value` field semantics as revenue/estimated value — documented as manually editable
  from Call Log or Visitor Timeline, so "manual and sparse" is a safe read.
- The one-way-ness of the ServiceTitan integration. **Absence of evidence**, not evidence of
  absence: no CallRail, ServiceTitan or marketplace source describes a write-back, and no
  external-CRM-ID field appears on the call object. Two low-quality vendor blogs claim otherwise
  (one says revenue ties back into CallRail, one says job outcomes return via webhook) — most
  likely describing their own middleware. **Conclusion is solid enough to build on; worth one
  confirming question to CallRail support before anyone states it on stage as fact.**

### Unconfirmed / could not verify

- **Whether `fields=` adds to a lean default or limits a full default.** CallRail's docs and a
  community wrapper contradict each other. Must be probed per account.
- **The exact Call Log CSV header row.** It is account-configurable by design, so there is no
  canonical answer. Our `.csv` samples are a reasonable flattening, **not** a reproduction of a
  real export header.
- Whether `company_time_zone` is genuinely plan-gated — one doc note sits near the field and may
  not apply to it.
- Whether `gclid` is available on Keyword(Session) trackers (Supermetrics) or Website(Session)
  trackers (CallRail docs) — the two disagree.
- Exact `utm_*`/click-ID field names on the **call** object as CallRail returns them.
- Whether CallRail exposes a dedicated `updated_at` on calls for incremental edit capture. Records
  are demonstrably mutable, so something must exist, but no field name was confirmed.
- Form-submission webhook signature scheme: one source says base64 HMAC-SHA1 in a `Signature`
  header, another shows hex HMAC-SHA256 in `x-callrail-signature`. Irrelevant to mock data.
- **Any benchmark for the unattributed-call share.** None found; §8.3 is an estimate. CallRail's
  own guidance is to measure it per account.
- A single trustworthy call-duration benchmark — published figures range from a 58-second median to
  5–7 minutes, all vendor-published. §8.4 reconciles them by conditioning on outcome, but the
  conditional distributions are **estimates**.
- Current Fivetran CallRail column list for `call` / `summarized_call` (docs render types as
  "Unknown"; `source` was added late; `call_type`/`medium`/`utm_*` were "planned").
- Whether the ServiceTitan Marketing Attribution Window has a default length.
- **Everything above was read through search-result excerpts, not live pages.** `apidocs.callrail.com`,
  `support.callrail.com`, `fivetran.com` and `docs.supermetrics.com` were unreachable from this
  sandbox (DNS blocked by network policy). Before this spec drives production ingestion rather than
  demo data, the Calls endpoint reference should be read directly.
