# Data operations — what is expected, what arrived, raw rows, models

The four things the product has to show about its own data, checked against the
concept model, and what the mock UI built for them had to invent.

Mock UI: the **Data** side of `mock-ui/`. Built by `mock-ui/extract_ops.py` from
`mock-data/`. Sections 1 to 4 are the first pass. Section 5 is the review of that
first pass against two things it ignored: that all of this is configurable, and
that a screen may only show what the product can actually know.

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
"people on payroll with no technician record" live. Unmatched rows are kept and
counted, never dropped. Section 5 gives this record a fixed shape: one line per step
of the definition with that step's counters, plus the results of declared checks.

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

---

## 5. Second pass: configurable, and only what can be known

The first mock answered the four asks and looked right. Reviewed as a product
rather than as a demo, it had three kinds of weak spot.

### 5.1 It assumed the counts

Sources, datasets, models and lookup tables are all configuration (G1), so their
number and names differ per client and change over time. The first mock had them
baked into the layout.

| Was | Why it fails | Now |
|---|---|---|
| Models as a row of chips across the top | Nine fit. Forty do not, and three look empty | A **Models** list page, and a page per model |
| Datasets in a dropdown inside "Raw data" | No search, no state, no way to compare two | A **Datasets** list page, and a page per dataset |
| Sources as a drawer over a table | No address, nothing to link to, no room to manage | A **Sources** list page, and a page per source |
| Every object equal | Some models carry most of the measures; most datasets are plumbing | `key` is a flag in configuration. Key objects are pinned in the rail and on Status, and sort first |
| "Nine ways in, twenty-six datasets", `openRaw(0)`, a link to `spend_item` | Text and code that knew this client | Every count, name and link is read from the data |
| A delivery picker listing every delivery | 76 already; thousands in a year | Reached from the Deliveries tab; shown as one removable filter |
| Lookup tables invisible | They are the configuration people edit most | A **Lookup tables** list and a page per table |

The rule that came out of it: **nothing in the interface may know how many objects
there are or what they are called.** Each kind gets a list (search, filters, sort,
paging) and each object gets a page with its own address. Navigation is three fixed
groups — Monitor, Catalog, Key objects — and only the last grows, by configuration.

### 5.2 It showed things only a person or a model could have written

The first mock was persuasive partly because a script that knew the answers wrote
sentences about them. An importer cannot.

| Was | Why it is not real | Now |
|---|---|---|
| Held rows with a sentence explaining what went wrong | Nothing at import time knows *why* a row is malformed | The list of contract rules the row failed: column, rule, value found |
| A hand-built "Exceptions" tab per model, each with its own title, columns and commentary | A different shape for every model; someone would have to design each | A **Build** tab, the same for every model: one line per step of the definition, with that step's counters, then the declared checks |
| "The rule, in words" | Prose that must be kept in step with the definition by hand | The definition, and the description field from configuration |
| Notes on arrivals ("the vendor had an outage") | The system does not know | The source's own error message, quoted; a log of what the importer did; and notes that are signed by a person |
| "What it touches: marketing spend, cost per booked job…" typed into the overdue drawer | Hand-listed consequences | Worked out by walking the model definitions downstream |
| "Worth a look", ordered "by what it does to the numbers" | An editorial judgment | Open findings of fixed kinds, ordered by severity and then by measures downstream |
| "Worth knowing" notes on contract columns | Mixed measured facts with advice | Type, required and accepted values (configuration), filled % (measured), description (configuration, written by whoever set the dataset up) |

The rule: **a screen may show only what comes from one of four places.**

1. **Configuration** — names, descriptions, schedules, contracts, definitions,
   declared checks, failure policies. Somebody wrote it down once.
2. **The engine** — counters and check results, in the same shape for every object
   of a kind. Rows read, matched, unmatched, folded, held; rule, checked, failed.
3. **The source system** — its messages, verbatim.
4. **A person** — a note, with a name and a time.

What this costs: the interface no longer says *why*. It says "409 of 18,745 rows
fail `not_null(lead_technician)`" and opens those rows; it does not say "these are
mostly cancelled jobs". That sentence is the valuable one, and it belongs to a
separate, clearly labelled layer (G5: an assistant that reads the same counters and
rows and proposes an explanation or a fix, attributed and dismissible) — not to the
import path, and not presented as fact.

Two things the generic version made possible that the hand-written one could not:
every counter opens the rows behind it (a counter carries its own filter), and a
new check or a contract change can be **tried against loaded rows before saving**,
because checks are evaluated by one small rule set rather than per-object code. The
mock runs that rule set in the browser: the upload dialog checks a real CSV against
a dataset's contract.

### 5.3 It was read-only

The same screens have to serve the person who reviews and the person who manages.
The mock now has a **scope**: Review sees everything; Manage sees the same pages
with actions on them. In the product this is a permission, not a switch.

- Actions sit on the object they act on: run, pause, edit and upload on a source;
  edit contract, upload, correct or discard a held row on a dataset; rebuild, edit
  definition and add a check on a model; add a row on a table; withdraw or annotate
  an arrival; remind the owner or waive one expected arrival.
- Every action first shows **what it would touch**, computed from lineage: the rows
  and deliveries involved, the models that would rebuild, the measures downstream.
- Every object has a **Configuration** tab: what is declared, which pack it came
  from, and the local changes made since. A **Configuration** page lists all local
  changes across objects.

### 5.4 What this adds to the concept model

- **Check** — a declared rule on a Dataset or Model with a severity (hold the
  arrival, hold the row, stop the build, warn) and a runtime result. Contract
  validation, model tests and "a row for every month" are all this one thing.
- **Build** — the runtime record of a Model (closes G-7): per step, the counters
  that step's operator always produces; per check, checked and failed.
- **Lookup table** — a first-class configuration object with its own change
  history and a declared behaviour when a value is absent.
- **Key** — an importance flag on Dataset and Model, used for ordering and pinning.
- **Change** — who changed which setting when, over which pack version. Pack
  provenance (§ Pack) needs this to be useful.
- **Note** — a signed annotation on a runtime record. The only free text about data.
- **Scope** — review and manage, at least. The mock does not go further (per-source
  or per-pack permissions).

### 5.5 Still open

- A warning that never clears becomes wallpaper. Checks need an acknowledged state
  (who, when, why) so that Status shows what is new. Not in the mock.
- Step counters are per operator. The set of operators (from, join, match, collapse,
  union, map, key) and what each one counts is a real design decision the mock only
  sketches.
- "Tried on the loaded rows" in the mock runs on the slice the page has. The product
  has to run it on everything, which makes it a job, not a keystroke.
- The explanation layer of 5.2 is not designed.

---

## 6. Originals

**G-9. The original is not kept.** The concept model gives a Delivery a checksum
but never says the thing that arrived is stored. Without it, "raw rows" are already
one step removed (parsed, split into columns), a held row cannot be judged in
context, and nobody can answer "what exactly did they send us?".

What the mock now assumes:

- **One original per delivery**, kept as received, before anything is parsed or
  checked: the file for an upload, SFTP drop or email attachment; the response
  bodies for an API sync; the values of the range at the moment of reading for a
  sheet (a sheet has no file).
- It is **kept even when nothing loads from it** — a failed parse, a duplicate, a
  delivery later withdrawn. Those are the cases where it is wanted most.
- **A row's `source_row_ref` is its position in that original** (line, sheet row or
  record number), so a raw row, and a held row, opens the original at its own line.
  The first pass used the position in the mock's snapshot file, which was wrong for
  every delivery after the backfill.
- It can be **opened and downloaded** from the arrival, from the dataset's
  Deliveries tab, from any raw row and from any held row.

Left open: how long originals are kept; whether downloading one is a separate
permission from seeing rows (it is the least filtered view of the client's data);
and what the original of a paged API sync looks like as one download (the mock
shows the records, one per line, and says it has no copy of the response bodies).
