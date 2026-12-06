# ServiceTitan — people and assets (W2)

Format spec for the six "who and what" entities: `customers`, `locations`,
`technicians`, `timesheets`, `memberships`, `equipment`.

Companion to `servicetitan-work.md` (W1: jobs, appointments, estimates, invoices,
invoice_items, payments). Cross-entity keys into those files are listed in §9.

---

## 0. Research conditions — read this first

**The official developer portal was NOT reachable from this sandbox.**
`developer.servicetitan.io`, `developer-next.servicetitan.io` and `fivetran.com`
all fail DNS resolution, and raw HTTPS through the agent proxy returns
`CONNECT tunnel failed, response 403`. The session runs on the `Default`
environment with an empty host allowlist. A repo-specific environment
(`insights-room`, `env_01QSx6NRD6L7xNDfLJv7AebB`) exists and is saved for this
repository, but a subagent session cannot be moved to it while it runs.

To verify this spec against primary sources, allow at least
`developer.servicetitan.io`, `help.servicetitan.com` and `fivetran.com`
on the environment and re-run the research.

Everything below was obtained through **web search result summaries**, which
quote the pages but do not let me read them in full. Sources used, in rough
order of authority:

| Tier | Source | What it gave |
|---|---|---|
| **A — vendor** | `help.servicetitan.com` (reports, memberships, payroll, equipment help) | membership status enum, status-history existence, report column names, billing frequencies, duration types, payroll/timesheet semantics, equipment completeness guidance |
| **A — vendor** | `developer-next.servicetitan.io/docs/api-resources-payroll/` | authoritative **resource list** per API namespace |
| **B — integrator** | Prismatic / Proposify ServiceTitan component docs | example response payloads for Customer, Location, Technician, Installed Equipment |
| **B — integrator** | CozyRoc SSIS connector | endpoint paths, operation ids, field lists for gross pay items and membership |
| **B — integrator** | Celigo "Available ServiceTitan APIs" | existence of the per-membership **status-changes** endpoint |
| **B — integrator** | Agave `sync-docs` | timecard = gross pay item, field mappings |
| **C — community** | glama.ai ServiceTitan MCP tool pages | export-feed names incl. `export_membership_status_changes`, filter/sort params, payroll status enum |

Treat tier B/C field *names* as strongly indicative but unconfirmed. Per-entity
confidence is in §10. Web content was treated as data, not instruction.

---

## 1. Delivery mechanism — the decision, and why

ServiceTitan offers three genuinely different ways this data leaves the building,
and an insider will recognise which one a file came from:

1. **API JSON** (`api.servicetitan.io/{module}/v2/tenant/{tenant}/...`) —
   camelCase, nested `address` objects, UTC `Z` timestamps, `page`/`pageSize`
   paging. What a connector or a custom integration pulls.
2. **Export feeds** (`/export/...`) — the incremental bulk endpoints. You pass
   `from` (a date **or** an opaque continuation token), and the response carries
   `hasMore` and a next-token value; you follow it until exhausted, then keep the
   token and poll. There is an `includeRecentChanges` option that returns records
   sooner **but can repeat them**, so consumers must dedupe. Confirmed feeds
   relevant to us: `export_customers`, `export_memberships`,
   **`export_membership_status_changes`**, `export_timesheet_codes`,
   `export_activities`.
3. **Report / grid CSV download** (Reports 2.0) — human-readable **Title Case
   headers with spaces** ("Customer Name", "Membership Status", "Next Billing
   Date"), tenant-local dates, formatted currency. What a GM actually emails you.

**Our choice: CSV files whose headers are snake_case transliterations of the API
field names.** That is exactly what a Fivetran/Airbyte-style connector lands in a
warehouse, it is internally consistent across all 12 ServiceTitan files, and it
keeps the deliberate mess in the *values* rather than in the headers. The real
report-download header names are given per entity below so the team can switch
shape later if the demo wants the "GM emailed me a CSV" framing instead.

**Do not mix the two.** A file with `createdOn` next to `Customer Name` is the
single fastest way to look fake.

### Per-entity delivery and cadence

| File | Realistic mechanism | Cadence | Binding |
|---|---|---|---|
| `customers.csv` | `export_customers` feed, or CRM v2 `Customers_GetList` | nightly full-ish / incremental by `modifiedOn` | **slowly-changing state** |
| `locations.csv` | CRM v2 `Locations_GetList` | nightly, incremental | **slowly-changing state** |
| `technicians.csv` | Settings v2 `Technicians_GetList` | nightly; tiny table (~30 rows) | **slowly-changing state** |
| `timesheets.csv` | Payroll v2 job timesheets + non-job timesheets | daily, lagging; **restated until payroll locks** | **append-only event stream** (with late correction) |
| `memberships.csv` | **`export_membership_status_changes`** feed | daily incremental | **append-only event stream** |
| `equipment.csv` | Equipment Systems v2 `InstalledEquipment_GetList` | nightly, incremental | **slowly-changing state** |

The three state tables have no history in the source: you get current state plus
`modifiedOn`. If the demo needs "active members at a point in time" or "techs
employed last June", it has to come from the event streams or from snapshotting
on ingest — this is a real and worth-showing limitation, not a gap in our mock.

---

## 2. `customers.csv` — CRM customer records

**Represents:** the billing party. One row per customer account — the person or
company the invoice is addressed to. In residential work this is a household.

**Namespace:** `crm/v2`. Operation `Customers_GetList`.

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | ServiceTitan customer id. PK, tenant-scoped sequence. | no | `248072` |
| `active` | bool | `true`/`false`. Soft delete — inactive rows keep their history. | no | `true` |
| `name` | string | Household or company name. Free text, no first/last split. | no | `Dale & Patricia Stroud` |
| `type` | enum | `Residential` \| `Commercial` | no | `Residential` |
| `street` | string | From the nested `address` object (bill-to). | no | `907 Shadowbrook Ln` |
| `unit` | string | Apt/suite. Mostly empty residentially. | yes | `Ste 220` |
| `city` | string | | no | `Garner` |
| `state` | string | 2-letter. | no | `NC` |
| `zip` | string | **Keep as text** — leading zeros exist and ZIP+4 appears. | no | `27529` |
| `country` | string | Always `USA` in US tenants. | no | `USA` |
| `latitude` | decimal | Geocoded. | yes | `35.7021` |
| `longitude` | decimal | | yes | `-78.6142` |
| `balance` | decimal | Open AR. **Only counts invoices on *completed* jobs.** | no | `0.00` |
| `do_not_mail` | bool | Marketing suppression. | no | `false` |
| `do_not_service` | bool | Do-not-serve flag. Rare, ~1%. | no | `false` |
| `has_active_membership` | bool | Derived convenience flag. **Can disagree with `memberships.csv`** — see §6 gotchas. | no | `true` |
| `created_on` | timestamp | UTC, ISO-8601 `Z`. | no | `2024-03-18T14:22:07Z` |
| `modified_on` | timestamp | UTC. Bumps on any edit incl. balance recalc. | no | `2026-09-02T11:04:51Z` |
| `created_by_id` | int | Employee id of the CSR who created it. | yes | `8041` |
| `tag_type_ids` | string | Pipe-delimited ints in CSV; a JSON array in the API. | yes | `17\|204` |
| `primary_phone` | string | **Flattened — see gotcha.** | yes | `919-555-0138` |
| `primary_email` | string | **Flattened.** | yes | `dstroud@example.com` |
| `custom_legacy_id` | string | Tenant-defined custom field. Common, used for pre-ServiceTitan ids. | yes | `AC-44120` |

**Report-download header equivalents:** Customer Name, Full Address, Phone, Email
are the Reports 2.0 *Customers* template defaults; Type, Created On, Customer Tags
and Original Campaign come from the *Customer List* / *New Customers* reports.

**Gotchas that matter for realism:**

- **Phone and email are NOT fields on the customer.** They live on a separate
  `customer-contacts` sub-resource (one row per contact, with a type), which is
  its own table in connector schemas. A flat `primary_phone` column is something
  the exporter did, and it quietly loses the second phone number — which is
  exactly why CallRail-to-ServiceTitan phone matching is lossy. Keep the column,
  but know it is a flattening.
- **There is no lead-source field on the customer.** The "Original Campaign"
  column in ServiceTitan's reports is *derived* — it is the campaign on the
  customer's **first completed job**. Putting a stored `lead_source` column on
  `customers.csv` would read as invented. Attribution has to come from the job,
  or from CallRail.
- **Name is one string.** Households appear as `Dale & Patricia Stroud`,
  `Smith, John`, `JOHN SMITH` — formatting drift across three years of CSRs is
  realistic and is good dedupe material.
- **Duplicates are created by the booking flow**, not by import: a repeat customer
  phoning from a different number gets a new record. The duplicate pair should
  share an address and differ in name formatting and `created_on`, which is what
  `248072` / `248418` does in the sample.
- `balance` of `0.00` dominates (residential pays at the door). Non-zero balances
  cluster on commercial.

---

## 3. `locations.csv` — service addresses

**Represents:** where the work physically happens. A customer has one or many.

**Namespace:** `crm/v2`. Operation `Locations_GetList`.

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | Location id. PK. **Separate sequence from customer ids.** | no | `311081` |
| `customer_id` | int | FK → `customers.id`. | no | `248072` |
| `active` | bool | | no | `true` |
| `name` | string | Usually the contact name or a label the office typed. | no | `Oakhurst – Glenwood Place #104` |
| `street` … `longitude` | — | Same address block as customers. | | |
| `tax_zone_id` | int | Sales-tax jurisdiction. Few distinct values (county-level). | no | `2` |
| `zone_name` | string | **Dispatch zone**, from the nested `zone` object. | yes | `North Raleigh` |
| `memo` | string | Free text: gate codes, dog warnings, equipment notes. | yes | `Unit on roof, ladder needed` |
| `created_on` | timestamp | UTC. | no | `2024-03-18T14:22:09Z` |
| `modified_on` | timestamp | UTC. | no | `2025-07-14T16:33:02Z` |
| `created_by_id` | int | | yes | `8041` |
| `tag_type_ids` | string | Pipe-delimited. | yes | `88` |

**Report equivalents:** Location Name, Location Address, Zone, Tax Zone.

**Gotchas:**

- **ServiceTitan auto-creates one location per customer at signup, with the same
  address as the bill-to.** So the overwhelming majority of residential customers
  are exactly 1:1 — the location row looks like a redundant copy of the customer
  row, with a different id. Generating lots of multi-location residential
  customers is the classic tell that the data is synthetic.
  Realistic mix: **~88–92% of residential customers have exactly one location.**
  Multi-location residential = landlords, a rental plus a primary home, or an
  adult child's house on a parent's account. Commercial property managers carry
  many, and that is where the interesting fan-out lives.
- `zone` is a joined object, not a flat `zoneId` on the location — flattening it
  to `zone_name` is a reasonable exporter choice but note it in the conform layer.
- A second business location opening (scenario P6) shows up here as **new zone
  values appearing mid-history**, not as a column.
- Jobs reference `locationId`, **not** `customerId`, so any customer-level roll-up
  goes through this table. Getting that wrong breaks every join.

---

## 4. `technicians.csv` — field staff

**Represents:** anyone dispatchable — service techs, install crew, and comfort
advisors (sales). Not office staff.

**Namespace:** `settings/v2`, operation `Technicians_GetList`. Note the oddity:
technicians live in **Settings**, not in a people/HR module, while *office
employees* are a separate `employees` resource with its own ids. If our data ever
needs a CSR, it is not in this file.

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | Technician id. PK. Small numbers vs. customer ids. | no | `14102` |
| `name` | string | Display name, one string. | no | `Danny Whitfield` |
| `active` | bool | **`false` = terminated.** No termination-date field. | no | `true` |
| `business_unit_id` | int | Primary BU. Drives reporting and feature access. | no | `10` |
| `business_unit_name` | string | Flattened for convenience. | no | `Raleigh - HVAC Service` |
| `main_zone_id` | int | Home dispatch zone. | yes | `3` |
| `zone_ids` | string | Pipe-delimited; zones they may be dispatched to. | yes | `3\|4` |
| `team` | string | Crew/team label. Free text, often blank. | yes | `Install Crew B` |
| `role` | string | **Required in the UI**; sets default permissions. Tenant-configurable. | no | `Lead Technician` |
| `login_name` | string | | yes | `dwhitfield` |
| `email` | string | | yes | `dwhitfield@example.com` |
| `phone_number` | string | Mobile. | yes | `919-555-0241` |
| `burden_rate` | decimal | **Fully-burdened hourly cost.** Feeds job costing. | yes | `61.50` |
| `pay_rate_type` | enum | `Hourly` \| `Commission` | yes | `Hourly` |
| `pay_type` | enum | `Timesheet` \| `Performance` \| `Both` | yes | `Timesheet` |
| `hire_date` | date | **Lives in payroll settings, not the core record.** | yes | `2019-04-15` |
| `created_on` | timestamp | UTC. Record creation, **not** hire date. | no | `2023-12-04T00:00:00Z` |
| `modified_on` | timestamp | UTC. | no | `2026-07-01T13:40:18Z` |

**Enums — confidence split:**

- `Hourly` / `Commission` and `Timesheet` / `Performance` / `Both`: **verified**
  from ServiceTitan payroll-settings help docs.
- `role`: **tenant-configurable, not a fixed ServiceTitan enum.** Any list we use
  is our tenant's. A realistic residential HVAC+plumbing set:
  `Apprentice`, `Technician`, `Lead Technician`, `Installer`, `Install Lead`,
  `Plumber`, `Lead Plumber`, `Comfort Advisor`, `Service Manager`.
  Comfort Advisor is the sales role and is the one an insider will look for.

**Gotchas:**

- **`active` is the only termination signal.** There is no `terminated_on`. A tech
  who left in month 20 is just `active=false` with a stale `modified_on`. Revenue
  per tech over three years must therefore tolerate a dimension member with no
  end date — exactly the scenario P-arc wants.
- **New technicians are excluded from payroll by default**, which is a real and
  very common source of missing labour cost in a tech's first weeks. Worth
  planting.
- `burden_rate` is intended to *exclude* payroll cost if the tenant already pushes
  payroll into job costing — so burden rate conventions differ per tenant and
  double counting is a live risk. Our rates include payroll burden.
- Comfort Advisors are `Commission` / `Performance` and will have **few or no
  timesheet rows** while carrying large sold revenue. A "revenue per labour hour"
  metric that includes them produces nonsense. Good demo material.
- **Name drift to payroll (W4).** This file is the ServiceTitan spelling.
  Intended seams for `payroll.csv`: `Jorge Peña` → `Jorge Pena`,
  `Danny Whitfield` → `Daniel Whitfield`, `Kenny Privette` → `Kenneth Privette`,
  `Chris Baxley` → `Christopher Baxley`.

---

## 5. `timesheets.csv` — labour hours

**Represents:** technician clock segments. The only place job-attributable labour
time exists; the counterpart cost rate is `technicians.burden_rate`.

**Namespace:** `payroll/v2`. ServiceTitan splits this across resources, and the
distinction is important:

- **Job timesheets** — `/jobs/{jobId}/timesheets`. Time on a job. Filterable by
  `technicianId`, `startedOn`, `endedOn`; sortable by `Id`, `ModifiedOn`,
  `CreatedOn`.
- **Non-job timesheets** — filterable by `employeeId`, `employeeType`, date range,
  `active`. Carries a **timesheet code** (shop time, PTO, training, parts run).
- **Gross pay items** — the payroll-ready *earnings* rows, after rules are applied.
  Verified field set: `id`, `sku`, `skuAccount`, `description`, `qty`, `unitRate`,
  `total`, `itemGroupName`, `itemGroupRootId`, `modifiedOn`, plus `employeeId`,
  `employeeType`, `payrollId`, `date`, `activity`, `jobId`, `invoiceId`,
  `businessUnitId`. Agave's docs state plainly that **"timecards" in ServiceTitan
  means Gross Pay Items.**

We model the **clock-segment grain** (job + non-job unioned), because that is what
carries job attribution and utilisation. Gross pay items are the payroll grain and
belong with W4's `payroll.csv`.

Also note ServiceTitan has **two mutually exclusive timekeeping systems**: Legacy
Timekeeping (*timesheet codes*) and Flexible Timekeeping (*timesheet activities*).
A tenant is on one or the other. We model **Legacy / timesheet codes**, which is
the more common configuration in this size band.

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | Timesheet row id. PK. | no | `4412907` |
| `technician_id` | int | FK → `technicians.id`. | no | `14108` |
| `employee_type` | enum | `Technician` \| `Employee` | no | `Technician` |
| `job_id` | int | FK → `jobs.id` (W1). **Null on non-job time.** | yes | `1127431` |
| `appointment_id` | int | FK → `appointments.id` (W1). Null on non-job time. | yes | `1392044` |
| `timesheet_code` | string | Non-job code. **Null when `job_id` is set.** | yes | `Drive Home` |
| `activity` | string | Labour activity / earnings bucket. | yes | `Service Labor` |
| `started_on` | timestamp | **UTC, `Z`.** | no | `2026-09-17T12:02:41Z` |
| `ended_on` | timestamp | UTC. **Null while still clocked in.** | yes | `2026-09-17T14:36:10Z` |
| `duration_hours` | decimal | Hours, 2dp. Derived. **Null while still clocked in.** | yes | `2.56` |
| `pay_type` | enum | `Regular` \| `Overtime` \| `PaidTimeOff` \| `Unpaid` | no | `Regular` |
| `business_unit_id` | int | BU the hours are charged to. **Can differ from the tech's home BU.** | no | `10` |
| `payroll_id` | int | FK to the payroll period. **Null until the period is built.** | yes | `2211` |
| `payroll_status` | enum | `Pending` \| `Expired` \| `Approved` \| `Paid` \| `Locked` | no | `Approved` |
| `created_on` | timestamp | UTC. | no | `2026-09-17T12:02:41Z` |
| `modified_on` | timestamp | UTC. Bumps on office correction. | no | `2026-09-19T21:11:05Z` |

**Enums — verified:** payroll period status `Pending / Expired / Approved / Paid /
Locked` (community MCP schema, consistent across pages). Timesheet-code pay type
`Unpaid / Paid / Paid Time Off` is **verified** from ServiceTitan help; the
`Regular` vs `Overtime` split is **verified** as a reporting distinction in the
Technician Timesheet Summary report. `Technician` / `Employee` for `employeeType`
is verified from the gross-pay-items filter.

**Timesheet codes** are tenant-configured, not a ServiceTitan enum. Verified
*examples* from help docs: scheduled PTO, holiday, paid training, parts run,
drive home (paid); personal appointment, unpaid leave (unpaid). Our set:
`Shop Time`, `Drive Home`, `Parts Run`, `Paid Training`, `PTO`, `Holiday`,
`Meeting`, `Unpaid Leave`, `On Call`.

**Gotchas — these are the ones that make or break realism:**

- **PTO hours do not count toward overtime.** Verified. A week with 32 worked
  hours + 8 PTO is 40 paid hours and **zero** overtime.
- **Custom timesheet activities cannot be classified as overtime** — verified:
  ServiceTitan treats all custom-activity hours as regular for OT calculation.
  So overtime only ever appears against ordinary worked time.
- **Drive time after the first job of the day counts as hours worked.** Verified.
  First-drive pay is a tenant setting (always pay / only when clocked in / deduct
  commute), so the morning drive may legitimately be absent. The *evening* drive
  home is usually a paid non-job code — hence `Drive Home` rows.
- **Hours do not reconcile to a tidy 8.** A real tech day is 7.1 or 10.4 hours in
  4–7 fragments, with gaps where they forgot to clock. Clean 8.00 rows across 25
  techs is the single most synthetic-looking thing we could ship.
- **Rows are restated.** Timesheets get corrected by the office for days after the
  fact and only freeze when the payroll period hits `Locked`. So this stream is
  append-only *with late updates to existing ids* — a genuine late-arriving-data
  case, and `modified_on` is how you catch it.
- **Not every job has timesheet rows.** Techs forget to clock to the job; install
  crews are often clocked to a crew leader only. Realistic coverage:
  **~80–88% of completed jobs have at least one timesheet row.** Any "labour cost
  per job" metric must survive the remainder.
- Comfort Advisors (commission) have almost no rows — see §4.

---

## 6. `memberships.csv` — service agreements as a STATUS HISTORY

This was the main research question. **Short answer: yes, a status-history shape
is genuinely how ServiceTitan represents membership state over time, and it is not
a modelling liberty.** But the detail matters, and two things need correcting.

### 6.1 What ServiceTitan actually has — verified

1. **A `Membership Status History` table on the membership record.** ServiceTitan's
   own help docs tell users to "view the exact date of a status change in the
   *Membership Status History* section of the membership record", and a
   troubleshooting article tells users to check that table for **duplicate
   instances of cancellation** — which confirms it holds **one row per status
   transition**, not a single current status. (Verified, `help.servicetitan.com`.)
2. **A per-membership API endpoint** — Celigo's enumeration of ServiceTitan APIs
   lists *"Get status changes for the given customer membership"* under the
   customer-memberships resource (`memberships/v2`). It takes one required
   parameter, the customer membership id. So the API exposes status history as its
   own collection. (Verified via integrator docs.)
3. **A bulk incremental export feed** — `export_membership_status_changes`, a
   sibling of `export_memberships`, `export_jobs` etc., following the same
   `from` / `hasMore` / continuation-token loop. **This is the real-world delivery
   mechanism for our file**, and its existence is the strongest evidence that the
   status-history shape is what a ServiceTitan integration actually consumes.
4. **Reporting built on transitions.** The *Membership Summary* report counts
   `Active at Start, Suspended, Canceled, Expired, Deleted, Renewed, Reactivated,
   New Sales, Manual, Active at End`, and only counts a membership in the Canceled
   / Expired / Suspended / Deleted column **if it moved from Active to that status
   inside the report range** — i.e. the report is computed from transitions. If a
   membership changes status more than once in the range it is reported under its
   **last** status in that range. (Verified.)

### 6.2 Two corrections to the brief

**(a) "Sold" and "Renewed" are not statuses.** The ServiceTitan status enum, as
shown in the Edit Membership dropdown, is exactly:

```
Active | Suspended | Expired | Canceled | Deleted
```

`Sold`, `Renewed`, `Reactivated` and `Manual` are **transition classifications**,
not states — they are how the row got to `Active`. ServiceTitan carries this
separately as **Activation Method**, verified enum:

```
New Sale | Renewal | Manual | Imported from Previous Software
```

So a realistic status-history row carries **both** a resulting status and the
reason for the transition. Our file therefore has `event_type`, `from_status` and
`to_status`. A file whose `status` column literally contained the value `sold`
would be wrong, and an insider would spot it immediately.

Mapping, so the generator and the metric layer agree:

| `event_type` | `from_status` | `to_status` | Cause |
|---|---|---|---|
| `Sold` | *(empty)* | `Active` | new sale, activation method `New Sale` |
| `Renewed` | *(empty)* | `Active` | new record created by renewal, method `Renewal` |
| `Manual` | *(empty)* | `Active` | office created it by hand |
| `Imported` | *(empty)* | `Active` | migrated from prior software |
| `Suspended` | `Active` | `Suspended` | billing failure, customer pause |
| `Reactivated` | `Suspended` | `Active` | card updated / pause ended |
| `Canceled` | `Active`/`Suspended` | `Canceled` | customer cancels |
| `Expired` | `Active` | `Expired` | fixed term ran out, no renewal |
| `Deleted` | any | `Deleted` | **do not generate** — see gotchas |

**(b) ServiceTitan does also carry `From` and `To` dates on the parent membership.**
The *Customer Memberships* report's default columns are verified as: Customer Name,
Membership Type, Membership Status, Activation Method, Sold By, **From** and **To**
dates, Next Billing Date, Location Address. So real ServiceTitan is *both* — a
parent record with a term, *and* a status-history table.

That means our status-history-only file is a **deliberate, defensible
simplification, not a reproduction.** It is the shape of the
`export_membership_status_changes` feed, which is a real feed, and it forces the
member-months definition the concept model wants. The doc should say so rather
than pretend ServiceTitan has no end date. The sample mitigates the loss by
denormalising plan, price and `duration_months` onto each row, which is what a
flattened export does anyway.

### 6.3 Term, duration and billing — verified

- **Duration type is binary:** *Ongoing* ("customer is billed periodically, there
  is no expiration date") vs *Fixed* (expires after a set number of months, then
  can be renewed). So **yes, there is a duration/term field** — an integer month
  count — and `Ongoing` is represented by its absence.
- CozyRoc's connector lists on the membership resource: `active` (bool),
  `duration` (int), `billingFrequency`, plus **`renewalDuration`** and
  **`renewalBillingFrequency`** — i.e. the renewal can have different terms from
  the original. Nice detail, and cheap to include.
- **Billing frequency enum (verified from help docs):** Monthly, Every Other Month,
  Quarterly, Bi-Annually, Annually. Fixed-duration plans may also be **paid
  upfront**. We use `Monthly | EveryOtherMonth | Quarterly | BiAnnually | Annually
  | Upfront`.
- **Recurring billing mechanics (verified):** each membership type needs a
  **billing template** that generates the recurring invoices, plus a **sale task**
  to sell it and, for fixed plans, a **renewal task**. A background job runs
  **daily** and bills every membership whose next billing date has arrived; if a
  payment method is stored on the membership the customer is **charged
  automatically**. `next_scheduled_bill_date` is therefore the field that drives
  the recurring revenue line.
- **Revenue is commonly deferred.** ServiceTitan ships a *Deferred Revenue* report
  and a setup guide titled "Membership with recurring billing, revenue is
  deferred". This is the honest root cause for the planned
  ServiceTitan-vs-QuickBooks revenue mismatch — flag it for W4.

### 6.4 What a renewal looks like — verified, and important

**A renewal creates a NEW linked membership record. It does not extend the
original.** Verified from help docs. So a renewal is *two* rows in our file:

```
...,9014,...,Expired,Active,Expired,2026-06-18,...,         ,9188
...,9188,...,Renewed,     ,Active,2026-06-18,Renewal,  9014,
```

i.e. the old membership transitions to `Expired` (or is left to expire) and a new
membership id appears with `event_type=Renewed`, `activation_method=Renewal`, and
a link back to its predecessor. Hence the `renewed_from_membership_id` /
`renewed_to_membership_id` pair.

Also verified: if **auto-renew** is enabled on the membership type, memberships
renew automatically before expiration. For *service agreements* (the newer
ServiceTitan construct) auto-renew generates the next agreement **90 days before**
the current End Date — so renewal records can appear well ahead of the term end.

This directly serves scenario P6: memberships sold in the P4 push (month 19–24)
come due in P6, and a **mediocre renewal rate** is visible as `Expired` rows with
no matching `Renewed` row — which is only computable from the status history. That
is a genuinely good demo moment and it falls out of the real shape.

### 6.5 What a cancellation looks like — verified

A cancellation is a row with `to_status=Canceled`. Two verified details:

- **Cancelling can generate a cancellation invoice** (ServiceTitan has help
  articles for both "why was a cancellation invoice created" and "my membership
  doesn't generate a cancellation invoice"). So a cancel row can carry an
  `invoice_id` → W1's `invoices.csv`. Typically this claws back the discount on a
  prepaid/annual plan cancelled early.
- **Cancel, do not delete.** ServiceTitan's own guidance is that deleting a
  membership is *not recommended* because cancelling keeps the record in
  historical data; deleting deactivates all associated recurring events regardless
  of status. So `Deleted` should be essentially absent from generated data — one
  row at most, as texture.

### 6.6 Field list

Grain: **one row per status transition.**

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | Status-change row id. PK. | no | `70114` |
| `customer_membership_id` | int | The membership this transition belongs to. | no | `9014` |
| `customer_id` | int | FK → `customers.id`. Denormalised. | no | `248013` |
| `location_id` | int | FK → `locations.id`. Member pricing is per location. | no | `311020` |
| `membership_type_id` | int | FK → membership type. | no | `501` |
| `membership_type_name` | string | Plan name. Denormalised. | no | `Comfort Club – HVAC Annual` |
| `event_type` | enum | `Sold\|Renewed\|Reactivated\|Suspended\|Canceled\|Expired\|Manual\|Imported\|Deleted` | no | `Sold` |
| `from_status` | enum | `Active\|Suspended\|Expired\|Canceled\|Deleted`. **Empty on origination rows.** | yes | `Active` |
| `to_status` | enum | Same enum. Never empty. | no | `Active` |
| `status_change_as_of` | date | **Date, not timestamp** — ServiceTitan reports it as "Status Change As Of Date", tenant-local. | no | `2025-06-18` |
| `activation_method` | enum | `New Sale\|Renewal\|Manual\|Imported from Previous Software`. **Only on origination rows.** | yes | `New Sale` |
| `sold_on` | date | Date the membership/renewal item hit an invoice. Origination rows only. | yes | `2025-06-18` |
| `sold_by_id` | int | FK → `technicians.id`. **Null on office sales and on expiry/cancel rows.** | yes | `14155` |
| `duration_months` | int | Fixed term length. **Empty = Ongoing plan.** | yes | `12` |
| `billing_frequency` | enum | `Monthly\|EveryOtherMonth\|Quarterly\|BiAnnually\|Annually\|Upfront` | no | `Monthly` |
| `recurring_price` | decimal | Amount per billing cycle. | no | `18.95` |
| `renewal_duration_months` | int | Renewal term, may differ from original. | yes | `12` |
| `renewal_billing_frequency` | enum | As above. | yes | `Monthly` |
| `next_scheduled_bill_date` | date | Drives the daily billing job. **Empty once not Active.** | yes | `2026-07-18` |
| `renewed_from_membership_id` | int | Predecessor, on `Renewed` rows. | yes | `9014` |
| `renewed_to_membership_id` | int | Successor, on the `Expired` row it was renewed out of. | yes | `9188` |
| `invoice_id` | int | FK → W1 `invoices.id`. Sale invoice or cancellation invoice. | yes | `883142` |
| `created_on` | timestamp | UTC. | no | `2025-06-18T20:14:03Z` |
| `modified_on` | timestamp | UTC. | no | `2025-06-18T20:14:03Z` |

**Gotchas:**

- **`status_change_as_of` is a date, not a timestamp.** ServiceTitan surfaces it as
  a date in both the report and the record. Giving it a UTC time-of-day would be a
  small, specific tell.
- **Memberships are per customer *and* per location.** Member pricing applies to a
  location. A landlord can have one membership per rental, which is where the
  commercial fan-out matters.
- **`customers.has_active_membership` will disagree with the history** if the
  derived flag is computed at export time and the history is replayed to an
  earlier date. That disagreement is realistic; keep it.
- **Suspended is common and is mostly a dead card**, not a customer decision —
  ServiceTitan even sells "Membership Renewal Protection" to update expired cards.
  A healthy book has a few percent Suspended at any moment, with most
  reactivating within a month.
- **Memberships must be enabled on the tenant by ServiceTitan support**, and
  *service agreements* are the newer construct that does carry explicit
  `StartDate` / `EndDate` (sortable fields verified: `Id, Name, CreatedOn,
  ModifiedOn, StartDate, EndDate`). A tenant on service agreements would give a
  different file. We are modelling the memberships construct — state that, because
  an insider may well be on the newer one.
- Editing a membership **type** does not retroactively change existing
  memberships. So price drift across three years means several cohorts on
  different `recurring_price` values for the same `membership_type_name`. Cheap,
  and very realistic.

---

## 7. `equipment.csv` — installed assets

**Represents:** the physical units at a service location — condensers, furnaces,
air handlers, heat pumps, water heaters. ServiceTitan's pricebook docs describe
equipment as "large-ticket items that are installed. The install dates are usually
tracked for replacement opportunities. Examples of equipment are condensers or
furnaces." (Verified.) Asset age is the replacement-opportunity signal.

**Namespace:** `equipment-systems/v2`, operation `InstalledEquipment_GetList`,
path `/installed-equipment`. Sibling resources: `equipment-types`,
`installed-equipment-systems`.

Field list below follows the Get/List Installed Equipment example payload in the
Prismatic / Proposify component docs (tier B, placeholder values but real field
names).

| Column | Type | Meaning | Null? | Example |
|---|---|---|---|---|
| `id` | int | Installed-equipment id. PK. | no | `540118` |
| `location_id` | int | FK → `locations.id`. **The real parent.** | no | `311020` |
| `customer_id` | int | FK → `customers.id`. Denormalised. | no | `248013` |
| `invoice_item_id` | int | FK → W1 `invoice_items.id` — set when we installed it. **Null when a tech logged pre-existing equipment.** | yes | `2910447` |
| `name` | string | Label. Often just the type, sometimes a position. | no | `Upstairs AC` |
| `equipment_type` | string | From `equipment-types`. Tenant-configured. | yes | `Air Conditioner` |
| `manufacturer` | string | | yes | `Carrier` |
| `model` | string | | yes | `24ANB636A003` |
| `serial_number` | string | | yes | `2419E30412` |
| `installed_on` | date | Install date. **Drives age-based replacement.** | yes | `2019-06-12` |
| `cost` | decimal | Our cost. Almost always blank on logged equipment. | yes | `3480.00` |
| `memo` | string | Free text. | yes | `R-22, plate illegible` |
| `manufacturer_warranty_start` | date | | yes | `2019-06-12` |
| `manufacturer_warranty_end` | date | Typically +10y on registered parts. | yes | `2029-06-12` |
| `service_provider_warranty_start` | date | Our labour warranty. | yes | `2024-08-02` |
| `service_provider_warranty_end` | date | Typically +1y, or the membership term. | yes | `2025-08-02` |
| `active` | bool | `false` once replaced/removed. | no | `true` |
| `tag_type_ids` | string | Pipe-delimited. | yes | `41` |
| `created_on` | timestamp | UTC. **When the record was typed, not when installed.** | no | `2024-08-02T19:41:22Z` |
| `modified_on` | timestamp | UTC. | no | `2024-08-02T19:41:22Z` |

**Note:** the API also returns `attachments` and `customFields` arrays. Both are
dropped in a flat CSV; say so rather than inventing columns for them.

### 7.1 Incompleteness — confirmed as a real problem, but not quantified

**Confirmed.** ServiceTitan's own help documentation treats patchy equipment data
as a known failure mode:

- "Low counts mean technicians are not consistently logging equipment during
  visits" — given as a diagnostic warning sign.
- It tells operators to **"track the percentage of equipment records with serial
  number, install date, and model"** — i.e. field-level completeness is a KPI
  ServiceTitan expects you to need, which only makes sense if it is routinely low.
- "If the install date is not set, ServiceTitan cannot track age-based replacement
  opportunities or warranty timelines."
- Mitigations ServiceTitan has shipped — **nameplate OCR** that photographs the
  data label and auto-fills manufacturer/model/serial, barcode scanning, and (in a
  recent release) serial entry on invoices in the mobile app "ensuring serial
  number data is captured at the point of service" — are only worth building
  against a real, widespread manual-entry problem.
- A separate trap: equipment added **only to the invoice** does not populate
  location history; it must be added to the job's Equipment tab.

**What I could NOT find: any published completeness figure.** No vendor benchmark,
no case study percentage. So **the 60% in `mock-data-sources.md` is a plausible
assumption, not a researched number** — and it should be marked as such wherever
it is relied on.

**Recommendation — model it as field-level, not row-level.** A flat "60% of rows
populated" is less realistic than the real failure pattern, which is that a tech
creates the row and fills the easy fields. Suggested rates (inferred, clearly
unverified):

| Field | Populated | Why |
|---|---|---|
| `name`, `equipment_type` | ~95% | required-ish to create the row |
| `manufacturer` | ~88% | readable from across the room |
| `model` | ~70% | needs the plate |
| `serial_number` | ~50% | long, in a bad spot, often corroded |
| `installed_on` | ~60% | guessed from the plate date code, or skipped |
| `manufacturer_warranty_*` | ~30% | only when we installed it or registered it |
| `service_provider_warranty_*` | ~25% | only on our own installs |
| `cost` | ~20% | only on our own installs |

Plus **row-level absence**: roughly **35–45% of service locations have no equipment
record at all**, which is the bigger analytical hole than any missing field. And
expect **duplicate rows for the same physical unit** — two techs log the same
condenser on separate visits — which is realistic and good dedupe material.

Equipment we installed ourselves (`invoice_item_id` not null) should be **near-fully
populated**, because it comes from the pricebook rather than from a tech's phone.
That contrast is itself a finding a demo can show.

### 7.2 Make / model / serial realism

Formats differ per manufacturer and an HVAC person knows them. Used in the sample:

| Make | Condenser model | Furnace / AH model | Serial shape |
|---|---|---|---|
| Carrier | `24ANB636A003` | `59SC5A080E17` | `WWYY` + plant letter + 5 digits — `2419E30412` |
| Trane | `4TTR6036J1000A` | `S9V2B080U3PSA` | `YYWW` + letters — `2418KM9AF` |
| Lennox | `XC16-036-230` | `SL280UH090V36B` | `YYWW` + plant letter + 5 digits — `1924L18476` |
| Goodman | `GSX160361` | `GMVC960603BN` | 10 digits, `YYMM` + sequence — `2403128744` |
| Rheem | `RA1636AJ1NA` | `R96VA0702317MSA` | `W` + 9 digits — `W352012345` |

Tonnage is encoded in the model and should agree with the house: `036` = 3 ton,
`048` = 4 ton. A 5-ton unit on a 1,400 sq ft ranch is a tell. Water heaters belong
in the file too — this is a plumbing company — e.g. Rheem `XE50T10H45U0`,
Bradford White `RG250T6N`, AO Smith `GCR-40`.

---

## 8. Date, time and timezone conventions

| Context | Convention | Confidence |
|---|---|---|
| API JSON timestamps | ISO-8601 UTC with `Z`: `2026-09-17T12:02:41Z` | Tier B (Prismatic examples); consistent everywhere |
| API date filters | **UTC** — "Modified Before / Modified On Or After … in UTC" | Tier B, explicit |
| API pure dates | `YYYY-MM-DD`, no time, no zone | Inferred |
| Report / grid downloads | **Tenant-local** dates, often `M/D/YYYY`, currency formatted with `$` and thousands separators | Verified-by-pattern |
| `status_change_as_of` | **date only**, tenant-local | Verified (ST calls it "Status Change As Of Date") |
| `hire_date` | date only | Inferred |

**The gotcha that will bite the generator:** our tenant is `America/New_York`
(Raleigh), which is UTC−5 / UTC−4. A tech clocking in at 07:30 local in September
is `11:30Z`; in January it is `12:30Z`. **A constant offset across three years is
a real tell** — and worse, naive UTC-date truncation moves evening work to the
wrong day, which silently corrupts any per-day utilisation metric. Honour DST.

Pagination, for anyone writing a real puller later: `page` / `pageSize`
(default 50) on list endpoints; `from` + `hasMore` + continuation token on export
feeds, with `includeRecentChanges` able to return duplicates.

---

## 9. ID conventions and relationships

ServiceTitan ids are **integers on per-entity, tenant-scoped sequences**. They are
not UUIDs, not prefixed, not globally unique across entities, and **not
contiguous** — gaps are normal and expected. Magnitudes differ a lot by entity,
and that is itself a realism cue: settings-level objects (technicians, business
units, zones, membership types) have small ids; transactional objects (customers,
locations, jobs, invoices) have large ones.

Ranges used in the sample:

```
business_unit_id      10–14        membership_type_id   501–504
technician_id         14102–14210  zone / tax_zone       1–6
customer_id           248013–248418
location_id           311020–311427
customer_membership_id 9014–9205   status-change id     70101+
equipment_id          540101+      timesheet id         4412901+
job_id (W1)           1127xxx      appointment_id (W1)  1392xxx
invoice_id (W1)       883xxx       invoice_item_id (W1) 2910xxx
```

```
customers.id ──┬──< locations.customer_id
               │        │
               │        ├──< equipment.location_id          (equipment.customer_id denormalised)
               │        ├──< memberships.location_id
               │        └──< jobs.location_id               ← W1
               │
               └──< memberships.customer_id

technicians.id ──┬──< timesheets.technician_id
                 ├──< memberships.sold_by_id                (nullable)
                 └──< appointments / jobs tech assignment   ← W1

jobs.id       ──< timesheets.job_id          (nullable)      ← W1
appointments.id ──< timesheets.appointment_id (nullable)     ← W1
invoices.id   ──< memberships.invoice_id     (nullable)      ← W1
invoice_items.id ──< equipment.invoice_item_id (nullable)    ← W1
memberships.customer_membership_id ──< itself (renewed_from / renewed_to)
```

**The one that is always got wrong: jobs hang off `location_id`, not
`customer_id`.** Every customer-level metric is a two-hop join through
`locations`. And because ServiceTitan auto-creates a location per customer, a
naive generator that reuses the customer id as the location id will produce data
that joins perfectly and is obviously fake.

**Cross-worker contract (needs Wave 2 reconciliation):** the `job_id`,
`appointment_id`, `invoice_id` and `invoice_item_id` values in my sample files are
**plausible placeholders in the ranges above**, not agreed keys. W1 and W2 must
reconcile these in Wave 2, or the generator must own all id allocation centrally —
which is the better answer and is what `mock-scenario.md` already argues for
("generating in dependency order from a single in-memory model").

---

## 10. CONFIDENCE

### Verified against ServiceTitan's own documentation (tier A)

- Membership status enum: `Active | Suspended | Expired | Canceled | Deleted`.
- **The `Membership Status History` table exists on the membership record, holds
  one row per transition, and is where the exact status-change date lives.**
- Membership Summary report transition vocabulary: Active at Start, Suspended,
  Canceled, Expired, Deleted, Renewed, Reactivated, New Sales, Manual, Active at
  End — and the rule that a status only counts if it moved **from Active** within
  the range, with multi-change memberships reported under their last status.
- Activation Method enum: `New Sale | Renewal | Manual | Imported from Previous
  Software`.
- Customer Memberships report default columns, including **From / To dates** and
  Next Billing Date, and the optional Membership Dates group (sold on, billing,
  activation, expiration). "Sold On" = date the membership or renewal item was
  added to an invoice.
- Duration types: Ongoing (no expiration) vs Fixed (expires after N months, then
  renewable). Billing frequencies: Monthly, Every Other Month, Quarterly,
  Bi-Annually, Annually; fixed plans may be paid upfront.
- **Renewal creates a new linked record rather than extending the original**;
  auto-renew fires before expiration; service-agreement auto-renew generates the
  next agreement 90 days before End Date.
- Membership types require a sale task, a billing template, and a renewal task;
  a daily background job bills memberships whose next billing date has arrived and
  auto-charges a stored card.
- Cancel-not-delete guidance, and that cancellation can produce a cancellation
  invoice.
- Editing a membership type does not change existing memberships.
- Customer type `Residential | Commercial` (Customer List / New Customers reports).
- New Customers report carries Created On, Type, Original Campaign, Customer Tags —
  and **Original Campaign is the campaign on the first *completed* job**, i.e.
  derived, not stored.
- Customer `balance` only includes invoices on completed jobs.
- Technician pay: Type `Hourly | Commission`; Pay Type `Timesheet | Performance |
  Both`; Role is required and sets default permissions; burden rate is the hourly
  cost feeding job costing, and should exclude payroll cost if payroll is already
  in job costing. **New technicians are excluded from payroll by default.**
- Payroll rules can only be set for technicians; timesheet activities can apply to
  Technicians or Office Employees.
- Legacy Timekeeping (timesheet **codes**) and Flexible Timekeeping (timesheet
  **activities**) are **mutually exclusive** systems.
- Timesheet code pay type `Unpaid | Paid | Paid Time Off`; **PTO does not count
  toward overtime**; **custom activity hours cannot be classified as overtime**;
  drive time after the first job of the day counts as hours worked, with a
  first-drive payroll setting; Training is paid by default.
- Technician Timesheet Summary report splits Regular vs Overtime hours.
- Official resource lists per namespace: Payroll (activity codes, employee
  payrolls, gross pay items, non-job timesheets, payrolls, payroll adjustments,
  payroll jobs, payroll locations, payroll settings, technician payrolls,
  timesheet codes); Memberships (customer memberships, invoice templates,
  membership types, recurring services, recurring service events, recurring
  service types); Equipment Systems (equipment types, installed equipment,
  installed equipment systems).
- Pricebook definition of equipment, and that install dates are tracked for
  replacement opportunities.
- **Equipment incompleteness is a documented, ServiceTitan-acknowledged problem**:
  low counts flagged as techs not logging; completeness-by-field recommended as a
  KPI; missing install date disables age-based replacement and warranty tracking;
  nameplate OCR, barcode scan and invoice-level serial entry shipped as fixes;
  invoice-only equipment does not populate location history.
- ServiceTitan ships a Deferred Revenue report and a deferred-revenue membership
  setup guide.

### Verified via integrator documentation (tier B — field names indicative)

- Endpoint paths and operation ids: `crm/v2` `Customers_GetList`; `settings/v2`
  `Technicians_GetList`; `equipment-systems/v2` `InstalledEquipment_GetList` at
  `/installed-equipment`; `memberships/v2` `CustomerMemberships_GetList`; payroll
  `/gross-pay-items`.
- **A per-membership "get status changes" endpoint exists** (Celigo's API list).
- Membership resource carries `active`, `duration` (int), `billingFrequency`,
  `renewalDuration`, `renewalBillingFrequency` (CozyRoc).
- Gross pay item fields: `id, sku, skuAccount, description, qty, unitRate, total,
  itemGroupName, itemGroupRootId, modifiedOn` (CozyRoc); **"timecards" in
  ServiceTitan = Gross Pay Items** (Agave).
- Technician payload includes `businessUnitId, mainZoneId, zoneIds, loginName,
  team, active, burdenRate, customFields` (Prismatic/Proposify).
- Installed-equipment payload includes equipment/location/customer/invoice-item
  ids, `name`, install date, created/modified dates, `serialNumber`, `memo`,
  `manufacturer`, `model`, `cost`, **separate manufacturer and service-provider
  warranty start/end**, `tags`, `customFields`, `attachments`.
- Location payload includes `id, customerId, active, name, taxZoneId` + nested
  address (`street, unit, city, state, zip, country, latitude, longitude`); zone
  arrives as a joined object (`zone.id`, `zone.name`), not a flat `zoneId`.
- Customer payload includes `id, name, type, active, doNotService, doNotMail,
  balance, contacts, tags, customFields`; **phone/email are on a separate
  `customer-contacts` resource.**
- Export feeds exist and follow `from` / `hasMore` / continuation-token, with
  `includeRecentChanges` able to duplicate. **`export_membership_status_changes`
  is a real feed name.**
- Payroll period status enum `Pending | Expired | Approved | Paid | Locked`.
- Timestamps are ISO-8601 UTC `Z`; date filters are UTC; list paging is
  `page`/`pageSize`.
- Agave timecard mapping: Employee, Date, Pay Type (Regular, Overtime…), Hours,
  Job ID / Work Order, Business Unit.

### Inferred / assumed — NOT verified, flagged for challenge

- **The exact field names and types of the status-change record.** I confirmed the
  endpoint and the export feed exist, and the report-level vocabulary, but **never
  saw the status-change payload itself.** `from_status`, `to_status`, `event_type`,
  `renewed_from_membership_id`, `renewed_to_membership_id` are **our modelling**,
  built to carry verified semantics. The real feed may well express the transition
  as a single `status` plus a date and leave the predecessor implicit. **This is
  the single biggest open item in the spec.**
- Whether the Status History table records *who* made the change. Not documented;
  ServiceTitan points to a separate audit trail for that. I have left a
  `sold_by_id` but no `changed_by_id`.
- No `reason` / cancellation-reason field is documented on a status change. I have
  deliberately **not** invented one, though an analytics buyer would want it.
- The `role` value list for technicians — tenant-configurable, ours is invented but
  idiomatic.
- Timesheet-code names — tenant-configurable; ours follow documented examples.
- `job_id` / `appointment_id` as returned *fields* on a timesheet record (verified
  only as filter parameters).
- `created_by_id` on customers/locations, and `payroll_status` denormalised onto a
  timesheet row.
- `employee_type` on a timesheet (verified on gross pay items, assumed here).
- **All completeness percentages in §7.1, and the ~80–88% timesheet job coverage,
  the ~88–92% single-location share, and the 35–45% of locations with no equipment.
  Every one of these is a judgement call with no published figure behind it.**
  The qualitative direction is documented; the numbers are not.
- ServiceTitan customer id magnitudes. Ids are integers on a tenant sequence, but
  the actual range for a three-year-old $5M tenant is a guess.
- Whether `has_active_membership` exists under exactly that name on the customer.
- Serial-number formats are from general HVAC field knowledge, not from
  ServiceTitan docs. They are the right *shape* per manufacturer; individual
  values are fabricated and will not decode to real units.

### Could not be checked at all

- The Fivetran and Airbyte connector schemas — the best available field-level
  sources, and the ones the brief specifically pointed at. `fivetran.com` is
  blocked. **Check `fivetran.com/docs/connectors/applications/servicetitan/connector-schema.md`
  first when the network allows; it is published as plain Markdown and will likely
  resolve most of the "inferred" list above in one read.**
- The official API reference on `developer.servicetitan.io` (blocked). It may also
  require a developer login even when reachable.
- Any real exported ServiceTitan CSV. No published sample file was found, so the
  *header spelling* of a genuine report download is pattern-matched from help-doc
  column names, not copied from a file.

---

## 11. The sample files, and what is planted in them

`samples/servicetitan/{customers,locations,technicians,timesheets,memberships,equipment}.csv`

CSV, not JSON, for the reason given in §1: snake_case headers derived from the API
field names, which is the connector-extract shape. Metro is **Raleigh, NC**
(`America/New_York`), tenant go-live **2023-12-04**, matching the three-year arc in
`mock-scenario.md`. Business units `10–14` include a Clayton unit created in P6, so
the second-location discontinuity is visible. All six files pass referential and
membership-lifecycle validation against each other.

Deliberately planted, so the generator reproduces rather than re-invents it:

| Where | What | Serves |
|---|---|---|
| `customers` 248072 / 248418 | duplicate household — `Robert Vasquez` / `BOB VASQUEZ`, `Ln` vs `Lane`, different area code (919 → 984 overlay), 2 years apart | dedupe |
| `customers` 248201 | `"Pridgen, Sheila Ann"` — CSR name-format drift, and a quoted CSV field | conform / parser |
| `customers` 248377 | `active=false` **and** `do_not_service=true` | flag handling |
| `customers` 248041, 248168, 248201 | null email; 248041 also null `custom_legacy_id` | nullability |
| `locations` 311064–311067 | commercial property manager, 4 locations incl. one `active=false` billing-only address | customer↔location fan-out |
| `locations` 311121/311122 | residential multi-location (home + rental) — the realistic exception | 1:1 is the rule |
| `locations` 311411 | `tax_zone_id=2`, zone `Clayton/Johnston` appearing only in 2026 | mid-history dimension value |
| `technicians` 14188 | `active=false`, no termination date anywhere | partial-coverage dimension |
| `technicians` 14155 | Comfort Advisor: `Commission`/`Performance`, **zero timesheet rows** | revenue-per-hour trap |
| `technicians` 14119 | `Jorge Peña` — non-ASCII, the seam to `payroll.csv` | encoding + name conform |
| `technicians` | `hire_date` earlier than `created_on` for the pre-go-live crew | tenant go-live artefact |
| `timesheets` 4412941 | 18:30–20:12 **local** = `22:30Z` → `00:12Z` **next UTC day**, `Overtime` | UTC/DST day-boundary bug |
| `timesheets` 4412911 | still clocked in: null `ended_on`, null `duration_hours`, null `payroll_id`, `Pending` | open-interval handling |
| `timesheets` 4412902 | PTO, exactly `8.00`, `pay_type=PaidTimeOff` — and must not create overtime | verified OT rule |
| `timesheets` 4412901/907/915 | `modified_on` two days after `created_on` — office correction after the fact | late-arriving restatement |
| `timesheets` 905/906/933 (job 1127440) | three techs on one install job, 9.6–9.9h each | labour cost per job |
| `timesheets` 912/929 (job 1127452) | apprentice riding with a tech on the same job | double-counted hours |
| `timesheets` | no row sums to a clean 8; non-job codes `Drive Home`, `Parts Run`, `Shop Time`, `Paid Training`, `PTO` | realism |
| `memberships` 9014 → 9188 | renewal as **two linked rows**, and the price rises 18.95 → 21.95 on renewal | §6.4; cohort price drift |
| `memberships` 9061 → 9208 | second renewal, commercial, Quarterly 89.85 → 97.95 | renewal with different terms |
| `memberships` 9033 | Sold → Suspended → Reactivated → Expired, four rows | full status path |
| `memberships` 9172 | Suspended and **still** suspended — a dead card, not a decision | current-state-at-date |
| `memberships` 9021 | Canceled **with** `invoice_id` (cancellation invoice) | verified ST behaviour |
| `memberships` 9103 | Canceled **without** an invoice (monthly, nothing to claw back) | both cases exist |
| `memberships` 9052 | `duration_months` empty = **Ongoing** plan, no renewal fields | duration-type binary |
| `memberships` 9047 | `Upfront` billing, 199.00, expired with no renewal | prepaid + deferred revenue |
| `memberships` 9118 | `activation_method=Manual`, null `sold_on` and `sold_by_id` | office-created membership |
| `memberships` 9014/9047 expiring in 2026 | P4-cohort memberships coming due in P6 with **no renewal row** | the mediocre-renewal-rate finding |
| `equipment` 540103 | row with only `name` + `equipment_type` — the "tech opened it and gave up" case | field-level incompleteness |
| `equipment` 540124 / 540195 | **same physical condenser logged twice**, same serial, 2 years apart | asset dedupe |
| `equipment` 540183 / 540184 | replacement pair — old `active=false`, new one `invoice_item_id` set and fully populated | our-install vs logged contrast |
| `equipment` 540161 | 2012 R-22 4-ton with no serial — the replacement-opportunity row | asset age |
| `equipment` | water heaters (Rheem, Bradford White) alongside HVAC | it is a plumbing company too |
| `equipment` | 6 of 20 locations have **no** equipment row | row-level absence |

Observed completeness in the sample (small-n, so approximate):
serial `61%`, install date `57%`, cost and warranty dates `28%`, model `85%`,
manufacturer `95%`, locations with any equipment `70%`. These track §7.1's *inferred* targets; they are
not researched figures.

**Open item for Wave 2:** `job_id`, `appointment_id`, `invoice_id` and
`invoice_item_id` here are plausible placeholders, not keys agreed with W1 (§9).
