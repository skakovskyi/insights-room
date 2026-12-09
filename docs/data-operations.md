# Data operations — what is expected, what arrived, raw rows, models

The four things the product has to show about its own data, checked against the
concept model, and what the mock UI built for them had to invent.

Mock UI: the **Data** side of `mock-ui/` (Status, Expected, Received, Raw data,
Models). Built by `mock-ui/extract_ops.py` from `mock-data/`.

---

## 1. The four asks against the concept model

| Ask | Concept that carries it | Fit |
|---|---|---|
| What data is expected, and when | **Feed** (schedule, transport, pattern) | **Partial.** A Feed has a schedule but nothing says "an arrival was due at T" |
| What arrived, when, what was missed | **Delivery** (runtime record of one arrival) | **Partial.** Arrivals yes; a *missed* arrival is a non-event and has no record |
| Raw data, with filters and search | **Dataset (delivered)** rows, each with `(delivery_id, source_row_ref)` — I2, G6 | **Good.** Rejected rows have no home |
| Models, with filters and search | **Model** — clean rows; lineage to input rows — I3 | **Good.** A Model has no runtime record |

G4 ("import is native — results, health and dashboards included") already said this
side must exist. `pack-v0-metrics.md` §6 listed its measures and D7 sketched one
dashboard "for us, the operator". What is new in this ask is that it is a working
surface with rows in it, not a dashboard — and that the client's own people are in
it, because several arrivals depend on them.

## 2. Gaps the mock had to fill

**G-1. There is no Expectation.** "Missed" needs something to be missed against. The
mock generates one slot per Feed per scheduled time, and a slot is on time, late,
missed-then-covered, overdue or upcoming. This is the same shape as the
spine-derived denominator in `pack-v0-metrics.md` §8C: a calendar crossed with
config, existing in no source. An on-time rate cannot be computed from Deliveries
alone, so the internal `deliveries` Dataset (§5.2) needs this spine beside it.

A Feed therefore needs more than a schedule: a **deadline**, an **allowed
lateness**, **what period an arrival should cover**, and — for anything a person
sends — **who it depends on**.

**G-2. Missing is not always a missing arrival.** The offline sheet *was* read on
Dec 2; it simply has no November row. The expectation that failed is about
**coverage**, not about arrival. Two different checks: "did something arrive" and
"does what we hold cover the period it should". The second is the one that protects
a metric from reading no-data as zero (`mock-scenario.md`, first structural change).

**G-3. Nothing groups the Deliveries of one arrival.** A Feed fills one Dataset, so
the nightly ServiceTitan sync is up to 17 Deliveries. People think of it as one
thing that happened. The mock calls it an **arrival** (one sync, one file, one sheet
read) holding one Delivery per Dataset. The concept model has no such object.

**G-4. Connection assumes we pull.** "An external origin plus its credentials" fits
an API or an SFTP server. A manual upload and an inbox bot are *pushes* by a person:
the identity is the sender, not a credential, and a Delivery needs a **sent by**.
"Bot" was not in any earlier discussion; the mock reads it as an inbox that accepts
a forwarded export and reminds the owner when one is due.

**G-5. Delete-by-delivery does not cover every correction.** It works where an
arrival restates a whole (the P&L report, the sheet). It does not describe an
incremental API sync, where a later Delivery carries a newer version of *one row*.
That case is already expressible — the Dataset keeps versions, a Model collapses
latest-wins (§5.3) — but §6 states delete-by-delivery as the single mechanism. A
third case is unaddressed: a source that restates a trailing window (Google Ads
adjusts recent days), which is a partial supersede.

**G-6. Rejected rows have no home.** Delivery counts them; nothing holds them. The
mock keeps them beside the Dataset, as delivered, with the reason, counted in no
Model. Related: a file is not yet rows. The QuickBooks exports need a preamble
skipped and a hierarchy read from indentation before a contract can be applied, so
there is a parse step in front of the Dataset that the model does not name.

**G-7. A Model has no runtime record.** Delivery is the runtime record of a Feed.
The equivalent for a Model — when it was rebuilt, rows in, rows out, how many folded
or left unmatched — is missing, and it is where "calls with no matching job" and
"people on payroll with no technician record" live. Unmatched rows are kept as
exceptions, never dropped.

**G-8. A checksum does not detect a duplicate.** The re-sent calls file in
`mock-data/` differs from the original only in line endings, so its checksum is
new. It was caught by comparing rows on the key. Delivery lists `checksum` as the
duplicate guard; it is one of two.

## 3. Consistency checks that came out of building it

**§5.3 holds, and the existing mock breaks it.** "Clean objects that measures are
calculated on" invites a Job row carrying revenue and cost. Summing invoice lines
into a job is combining, which Models may not do. The models here keep to the rule:
**Job** has no amounts; **Invoice line** is the money fact. `mock-ui/extract.py`
pre-sums per job for speed, which is a cache, not the model.

**Three Model shapes the definition does not mention.** "A declarative transform
over Datasets and other Models" covers them, but each needs something specific:
a **union** of differently shaped sources (Lead: calls, forms, two kinds of
purchased lead), a **join with no shared key** (Call to Job on phone number within a
window; Technician to payroll on name), and a **parse** (Ledger entry lifts the job
number out of a memo). The first two are the product claim, so they should be
first-class.

**Vocabulary.** "Measure" is used here for what the concept model calls a Metric.
"Delivery" is now both a view on the Insights side (technicians delivering work) and
a concept on this side. One of them should be renamed.

**The explain-not-execute rule still holds.** `mock-ui/README.md` says there is no
queue because the work happens in ServiceTitan. Chasing a late file is *our*
product's work, so this side does have things someone must act on. The mock keeps
it descriptive — what is late, who it depends on, what it does to the numbers — and
leaves reminders to the bot.

## 4. What the mock invents, and what it does not

`mock-data/` is one snapshot per file, so it has no delivery history. The script
gives it one: an onboarding backfill on Sep 8 2026, then scheduled arrivals.

- **Real:** every row count (each row is assigned to the arrival that would have
  carried it), every model and its counts, the two held job rows, the re-sent calls
  file, the missing November row, the hand-typed sheet values.
- **Invented:** arrival times, the people, and five transport incidents that leave
  no trace in a snapshot — one failed ServiceTitan night, a two-day Google Ads
  sign-in lapse, a late ServiceTitan sync, a late Angi export, a late P&L upload —
  plus a renamed Angi column and a new ServiceTitan field.

One inconsistency is left in on purpose and should be closed when this is built for
real: the Insights side reads every file to its end, while the Data side says Angi
is delivered through Nov 29 and payroll through Nov 26.
