# ServiceTitan — work & money entities

Format research for the six work-and-money entities: **jobs, appointments, estimates,
invoices, invoice items, payments**. People and assets (customers, locations,
technicians, memberships, equipment, timesheets) are covered in
`servicetitan-entities.md`; this document only names them as foreign keys.

Everything marked **[V]** was read directly out of ServiceTitan's own published
OpenAPI documents. Everything marked **[I]** is inferred, and **[U]** is unverified.
See [CONFIDENCE](#confidence) for the method and the full list of what is not solid.

---

## 1. How this was verified

ServiceTitan's developer portal (`developer.servicetitan.io`) and `help.servicetitan.com`
**could not be reached from this sandbox** — DNS is blocked by the session's network
policy, as are `fivetran.com` and `apis.io`. `raw.githubusercontent.com` is reachable,
and ServiceTitan's OpenAPI documents are mirrored there verbatim by third parties.

The spec text below was extracted from **two independent mirrors that agree**:

| Mirror | Files used | OpenAPI version |
|---|---|---|
| `jemini-io/intown-plumbing-fe-app` → `res/service-titan/` | `tenant-jpm-v2.yaml`, `tenant-accounting-v2.yaml`, `tenant-dispatch-v2.yaml`, `tenant-crm-v2.yaml` | 3.0.1 |
| `MeltanoLabs/tap-service-titan` → `tap_service_titan/openapi_specs/` | `jpm-v2.json`, `accounting-v2.json`, `salestech-v2.json` | 3.1.0 |

These are ServiceTitan-authored documents (titles `Job Planning and Management`,
`Accounting`, `Sales & Estimates`), not hand-written third-party summaries. Where the
two mirrors differ in OpenAPI dialect only — 3.0.1 `nullable: true` vs 3.1.0
`type: ["string","null"]` — they describe the same field. Field names, types,
nullability and enum members below are quoted from them.

> Treat the mirrors as faithful but *dated*. They are snapshots; ServiceTitan adds
> fields continuously. Nothing here should be read as "this is the only field".

---

## 2. Delivery mechanism — and what we should generate

ServiceTitan offers four genuinely different routes out. They are not interchangeable.

### (a) Export feed API — **this is the real one for analytics** [V]

```
GET /jpm/v2/tenant/{tenant}/export/jobs
GET /jpm/v2/tenant/{tenant}/export/appointments
GET /dispatch/v2/tenant/{tenant}/export/appointment-assignments
GET /salestech/v2/tenant/{tenant}/export/estimates
GET /accounting/v2/tenant/{tenant}/export/invoices
GET /accounting/v2/tenant/{tenant}/export/invoice-items
GET /accounting/v2/tenant/{tenant}/export/payments
```

Purpose-built for incremental replication. Envelope [V]:

```json
{ "hasMore": true, "continueFrom": "<opaque token>", "data": [ ... ] }
```

Parameters are only `from` (the previous `continueFrom`) and `includeRecentChanges` [V].
There is **no date filter** — you walk the whole feed once and then resume forever from
the token. The spec's own wording: `hasMore: false` means "wait 5–10 minutes before
asking again", and `includeRecentChanges=true` "may cause the same results appearing
multiple times on consecutive requests" [V]. **The feed is at-least-once, not
exactly-once** — a correct consumer upserts on `id`.

Rows are "usually sorted chronologically based on modification date" [V] — *usually*,
and by **modification**, not service date. A backfill therefore arrives in an order
that has nothing to do with when the work happened.

### (b) Paginated list API — operational, not bulk [V]

`GET /accounting/v2/tenant/{tenant}/invoices?page=1&pageSize=50` etc. Rich filters
(`modifiedOnOrAfter`, `jobId`, `businessUnitId`, `balanceFilter.Balance`,
`invoicedOnOrAfter`, `statuses`, `sort`…) [V]. Envelope is
`{page, pageSize, hasMore, totalCount, data}`, and `totalCount` is **null unless you
pass `includeTotal=true`** [V]. Default `pageSize` is 50 [V]. Fine for "fetch this
job's invoice", wrong for three years of history.

### (c) Reporting API — report downloads

`POST /reporting/v2/tenant/{tenant}/report-category/{category}/reports/{id}/data` with a
`parameters` object. Returns report rows, driven by the same report definitions as the UI
[U — shape not verified here; endpoint pattern from secondary sources]. The UI's own
export offers **PDF and XLSX, not CSV** [U, secondary]. Column names are whatever the
report definition says, so they are *tenant- and report-specific* and not a stable
contract. Good for "reproduce the GM's existing report", bad as a schema.

### (d) "General CSV integration" — SFTP, set up by a CSM

ServiceTitan does have a CSV-over-SFTP integration, but it is provisioned by a Customer
Success Manager per tenant rather than self-served, and its file set is negotiated
[U, secondary]. So a "nightly CSV drop" is a *plausible* story for this business, but
the **column names in such a drop are not a published standard** — they would be
whatever that tenant's integration was configured to emit.

### Recommendation

**Model the data on (a), the export API, and ship it as CSV.**

- The authoritative *shape* — field names, types, nullability, enums — is the export
  API's, and that is what an industry insider or an integration engineer will
  recognise. Inventing CSV headers would be inventing a format.
- CSV is what the platform ingests, and a nightly flatten-the-export-feed-to-CSV job is
  exactly what a real integrator builds for a company this size.

So the sample files are **CSV whose headers are the export API's own camelCase field
names**, with nested objects flattened to dotted columns. `_native_api_examples.json`
in the samples directory shows the same records in their true API shape so the mapping
is auditable. Flattening rules are in [§12](#12-sample-files).

### Frequency

| | Realistic cadence |
|---|---|
| Jobs, appointments, assignments | every 5–15 min in production; for us, **one file per day covering that day's modifications** |
| Invoices, invoice items, payments | same feed, same cadence. Accounting rows keep changing after the job is done (review, batching, export) |
| Estimates | same feed; low volume |

The important consequence for generation: **a row's arrival date is its `modifiedOn`,
not its service date.** An invoice for a June job can appear in a July file because
somebody re-batched it. If every row in our daily files has a service date equal to the
file date, the data is obviously synthetic.

---

## 3. Global conventions

### IDs [V]

- **All primary keys are `int64` integers.** No GUIDs anywhere in these six entities.
- GUIDs appear only for *application* identity: `externalData` is keyed by an
  application GUID, and webhook CloudEvents carry string ids [V].
- IDs are **tenant-scoped and independent per entity** — a job id and an invoice id are
  drawn from different sequences and are unrelated in magnitude.
- `jobNumber` and `referenceNumber` are **strings, not integers** [V], even though they
  look numeric. They are the human-facing numbers; the `id` is the key.
- **The invoice's `referenceNumber` defaults to the job's `jobNumber`** [U, secondary —
  ServiceTitan help docs]. They can diverge: the number is editable on a pending
  invoice, the job-number seed is a per-tenant setting, and adjustment invoices take
  their own number. Our samples use `referenceNumber == jobNumber` for job invoices and
  a separate number for the adjustment invoice.

### Date and time [V]

**Verified: UTC, and the specs say so field by field.** `Jpm.V2.JobResponse.createdOn`
is documented as "Date/time (in UTC) when the job was created"; `completedOn`,
`modifiedOn`, appointment `start`/`end`/`arrivalWindowStart`/`arrivalWindowEnd`,
`Dispatch…assignedOn` all carry the same "(in UTC)" wording.

- Type is `string` / `format: date-time` → ISO-8601. We emit `2026-06-02T12:00:00Z`.
- **Date-only business fields are still instants.** `invoiceDate`, `dueDate`, payment
  `date`, `depositedOn`, `paidOn`, `serviceDate` are all `date-time` [V]. A tenant in
  US/Eastern that sets an invoice date of 2 June produces `2026-06-02T04:00:00Z`.
  **This is the single most common way to get the day wrong**: group those fields by
  UTC date and roughly a sixth of the evening work lands on the wrong day, and every
  month boundary leaks. Convert to the tenant's local zone before truncating to a date.
- The mock business is Raleigh, NC → `America/New_York`. June rows are EDT (UTC−4),
  December rows are EST (UTC−5). Our samples contain both so the DST shift is visible:
  an 08:00 local appointment is `12:00:00Z` in June, and a 09:00 local one is
  `14:00:00Z` in December.
- Two exceptions that are **plain strings, not date-times**: invoice
  `commissionEligibilityDate` [V] and `royalty.date` is a date-time but `royalty.status`
  is a free string [V].

### Money — the quirk that matters most [V]

**In the Accounting module, money is a JSON string.** Both mirrors agree, independently:

```
Accounting.V2.InvoiceResponse.subTotal      type: ["string","null"]
Accounting.V2.InvoiceResponse.salesTax      type: ["string","null"]
Accounting.V2.InvoiceResponse.total         type: ["string","null"]
Accounting.V2.InvoiceResponse.balance       type: ["string","null"]
Accounting.V2.InvoiceResponse.discountTotal type: ["string","null"]
Accounting.V2.InvoiceItemResponse.quantity  type: ["string","null"]
Accounting.V2.InvoiceItemResponse.cost      type: ["string","null"]
Accounting.V2.InvoiceItemResponse.price     type: ["string","null"]
Accounting.V2.InvoiceItemResponse.total     type: ["string","null"]
Accounting.V2.ExportPaymentResponse.total   type: ["string","null"]
```

`quantity` is a string too [V]. And `ExportPaymentResponse.typeId` is a **string** [V]
while `PaymentResponse.typeId` is an `int64` [V] — the same logical field, two types,
in one module.

**But not everywhere.** In the salestech module, estimate money is numeric:
`Estimates.V2.ExportEstimatesResponse.subtotal` is `number`/`format: decimal`, as are
`tax`, `vendorTaxCost`, `depositAmount`, `depositPercent`, and every estimate-item
money field [V]. `Jpm.V2.JobResponse.total` is also `number`/`decimal` [V], and
invoice-item `soldHours` is `number`/`decimal` even though `quantity` beside it is a
string [V].

So: **invoice/item/payment money is a string; estimate and job money is a number.**
A conforming layer that assumes one or the other breaks on half the entities. Getting
this asymmetry right is the strongest single signal that our files came from a real
system. The number of decimal places in the string is **[U]** — we emit 2.

### Nullability and soft deletes

- The specs' `required` lists are about *presence of the key*, not non-nullness. Several
  fields are `required` **and** `nullable: true` (`completedOn`, `recallForId`) [V].
  A real response contains the key with `null`, so a CSV flatten yields an empty cell,
  never a missing column.
- Fields that are `required` and **not** nullable are genuinely always populated. Two
  worth knowing: `campaignId` [V] and `invoiceId` [V] on a job (see §4).
- **Every export response carries `active: boolean`** [V] — `ExportJobsResponse`,
  `ExportAppointmentsResponse`, `ExportInvoiceResponse`, `ExportInvoiceItemResponse`,
  `ExportPaymentResponse`, `ExportEstimatesResponse`,
  `ExportAppointmentAssignmentsResponse`. The paginated `JobResponse` and
  `AppointmentResponse` do **not** have it [V]. Deletes are soft: the row comes back
  through the feed with `active: false`, and a consumer that only ever inserts will
  carry deleted work forever. This is the export feed's tombstone mechanism.

---

## 4. Jobs

**Business meaning.** The unit of dispatched work and the spine of the whole dataset. A
job is raised against one customer at one location, belongs to one business unit, has
one job type, and carries one or more appointments (visits). It is what gets booked,
dispatched, completed and invoiced.

**Delivery.** `GET /jpm/v2/tenant/{tenant}/export/jobs` → `Jpm.V2.ExportJobsResponse`.
The paginated `GET /jobs` returns `Jpm.V2.JobResponse`, which is the same schema minus
`active` [V].

**Schema** — all rows [V] unless marked.

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Job PK | `1043011` |
| `jobNumber` | string | no | Human job number | `"28411"` |
| `projectId` | int64 | **yes** | Parent project, when jobs are grouped | `` |
| `customerId` | int64 | no | → customers | `248013` |
| `locationId` | int64 | no | → locations | `311020` |
| `jobStatus` | string | no | See enum below | `Completed` |
| `completedOn` | date-time | **yes** | UTC completion; null until completed | `2026-06-02T20:48:00Z` |
| `businessUnitId` | int64 | no | → business units | `10` |
| `jobTypeId` | int64 | no | → job types | `20101` |
| `priority` | string | no | Free-ish string, see enum | `Normal` |
| `campaignId` | int64 | no | → campaigns. **Never null** | `30002` |
| `appointmentCount` | int64 | no | Number of appointments | `1` |
| `firstAppointmentId` | int64 | no | → appointments | `1092011` |
| `lastAppointmentId` | int64 | no | → appointments | `1092011` |
| `recallForId` | int64 | **yes** | → jobs. This job is a recall for that job | `1043014` |
| `warrantyId` | int64 | **yes** | → jobs. This job is warranty work on that job | `1043014` |
| `jobGeneratedLeadSource` | object | **yes** | `{jobId, employeeId}` — the job/employee this job was generated from | `` |
| `noCharge` | boolean | no | Zero-charge job | `false` |
| `notificationsEnabled` | boolean | no | Customer notifications on | `true` |
| `createdOn` | date-time | no | UTC booking time | `2026-06-02T13:14:00Z` |
| `createdById` | int64 | no | → employees (office user who booked) | `8052` |
| `modifiedOn` | date-time | no | UTC last change — **the feed's sort key** | `2026-06-02T21:23:00Z` |
| `tagTypeIds` | int64[] | no | Tags on the job | `1201` |
| `leadCallId` | int64 | **yes** | → telecom call that produced the job | `8810412` |
| `bookingId` | int64 | **yes** | → CRM booking that produced the job | `` |
| `soldById` | int64 | **yes** | → technicians. Who sold it | `14155` |
| `customerPo` | string | no | Customer PO, usually `""` | `` |
| `invoiceId` | int64 | **no** | → invoices. **Always present** | `1118011` |
| `membershipId` | int64 | **yes** | → memberships, if the job was under one | `9400127` |
| `total` | **number**/decimal | **yes** | Job total — a *number* here | `620.98` |
| `summary` | string (html) | **yes** | Call notes. **May contain HTML** | `"No cooling upstairs…"` |
| `customFields` | object[] | no | `{name, value}` pairs; `[]` when none | `[]` |
| `externalData` | object[] | no | Per-application key/values; only returned when you pass your app GUID | `[]` |
| `active` | boolean | no | Export only. `false` = soft-deleted | `true` |

### Gotchas

- **`invoiceId` is required and not nullable.** Every job has an invoice the moment it
  exists — including jobs that are `Scheduled` in the future and jobs that were
  `Canceled`. Those invoices have a `0.00` total. **Counting invoices is not counting
  revenue, and counting jobs with invoices is not counting completed work.** Our samples
  include both cases (job `1043059` scheduled, job `1043056` canceled) precisely so a
  naive revenue query over-counts rows and under-counts nothing.
- **`campaignId` is never null.** There is always a campaign, so "unattributed" is a
  *named catch-all campaign*, not a null. Our samples use `30009 "Unknown - Not Set"`.
  Generating nulls here would be wrong; generating a dominant catch-all is right.
- **There is no job type *name* on the job** — only `jobTypeId`. Same for business unit
  and campaign. The spelling drift the scenario wants ("AC Repair" / "A/C Repair") is
  therefore a **price-book/job-type table** phenomenon: two `jobTypeId`s whose names
  differ, not two spellings in `jobs`. Our samples use `20101 "AC Repair"` and
  `20118 "A/C Repair"` on different jobs to encode that.
- `recallForId` and `warrantyId` are the callback-rate metric's actual basis, and they
  are **both** populated on a genuine warranty callback [I — the specs define each
  independently; using both together is our modelling choice].
- `total` on the job duplicates the invoice total and **can drift** from it [I]. Do not
  treat it as authoritative; the invoice is.
- `summary` is `format: html` [V] — real values contain `<div>`, `&nbsp;`, line breaks.
  A CSV export of real data has embedded markup and multi-line cells. Our samples keep
  summaries plain text for usability; **flag this as deliberate simplification.**

---

## 5. Appointments

**Business meaning.** One scheduled visit. A job has one or more. The second visit on a
repair is the parts-return trip; a changeout runs two or three days; the comfort advisor's
walkthrough is its own appointment on the install job. Appointment count per job is the
difference between "jobs" and "truck rolls", and most capacity and productivity
questions are really about appointments.

**Delivery.** `GET /jpm/v2/tenant/{tenant}/export/appointments` →
`Jpm.V2.ExportAppointmentsResponse`.

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Appointment PK | `1092014` |
| `jobId` | int64 | no | → jobs | `1043014` |
| `appointmentNumber` | string | **yes** | Human number | `"28414-1"` |
| `start` | date-time | no | UTC scheduled start | `2026-06-03T14:00:00Z` |
| `end` | date-time | no | UTC scheduled end | `2026-06-03T16:15:00Z` |
| `arrivalWindowStart` | date-time | **yes** | UTC window start, "if configured" | `2026-06-03T14:00:00Z` |
| `arrivalWindowEnd` | date-time | **yes** | UTC window end | `2026-06-03T18:00:00Z` |
| `status` | string | no | See enum below | `Done` |
| `specialInstructions` | string (multiline) | **yes** | Dispatcher note | `"Infant in home…"` |
| `createdOn` | date-time | no | UTC | `2026-06-03T11:41:00Z` |
| `modifiedOn` | date-time | no | UTC | `2026-06-03T16:40:00Z` |
| `customerId` | int64 | no | → customers (denormalised from the job) | `248027` |
| `unused` | boolean | no | True if the appointment was never used | `false` |
| `createdById` | int64 | no | → employees | `8052` |
| `isConfirmed` | boolean | no | Customer confirmed | `true` |
| `active` | boolean | no | Export only. Soft-delete flag | `true` |

### The big one: **there is no technician on an appointment** [V]

`Jpm.V2.AppointmentResponse` and `Jpm.V2.ExportAppointmentsResponse` have **no
`technicianId` and no `technicianIds`**. Technician assignment is a separate entity in
the **dispatch** module:

```
GET /dispatch/v2/tenant/{tenant}/export/appointment-assignments
→ Dispatch.V2.ExportAppointmentAssignmentsResponse
```

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Assignment PK | `7310202` |
| `technicianId` | int64 | no | → technicians | `14124` |
| `technicianName` | string | no | **Denormalised name, right here** | `Dustin Rawls` |
| `assignedById` | int64 | no | → employees (dispatcher) | `8052` |
| `assignedOn` | date-time | no | UTC | `2026-06-03T11:46:00Z` |
| `status` | string | no | `Scheduled`\|`Dispatched`\|`Working`\|`Done` | `Done` |
| `isPaused` | boolean | no | Assignment paused | `false` |
| `jobId` | int64 | no | → jobs | `1043014` |
| `appointmentId` | int64 | no | → appointments | `1092014` |
| `createdOn` / `modifiedOn` | date-time | no | UTC | |
| `active` | boolean | no | Soft-delete flag | `true` |

**Consequences for our mock, and they are not cosmetic:**

1. `appointments.csv` must not have a `technicianId` column. It would be a field that
   does not exist, and that is exactly the kind of thing an integration engineer spots
   in five seconds. The project's source plan (`mock-data-sources.md`) lists
   `appointments.csv` as "job, tech, start, end" — **that needs correcting.**
2. We therefore ship a **seventh file, `appointment_assignments.csv`**. It is the join
   table, and it is where "revenue per technician per day" actually comes from.
3. **One appointment can have several technicians.** A two-man changeout is two
   assignment rows against one appointment. So "jobs per tech" and "appointments per
   tech" do not sum to the appointment count, and labour hours double-count unless you
   divide. Our samples include three two-tech install appointments to force this.
4. `appointment-assignments` has its own `status` enum with **four** members, not the
   appointment's six — no `Hold`, no `Canceled` [V]. A canceled appointment keeps
   assignment rows whose status is still `Scheduled`; the cancellation is signalled by
   `active: false` on the assignment. Our sample appointment `1092056` is `Canceled`
   with its assignment `active: false`, `status: Scheduled`.

### Other appointment gotchas

- `appointmentNumber` is `"{jobNumber}-{n}"` in our samples. The *pattern* is **[I]** —
  the spec only says `string`, nullable. It is nullable, so some rows legitimately have
  none.
- `start`/`end` are the **scheduled** window, not actual on-site time. Actual arrival and
  completion come from dispatch technician-tracking and timesheets, which is a different
  worker's file. Do not treat `end - start` as labour hours.
- `arrivalWindowStart/End` are null when the tenant has not configured arrival windows,
  and in our samples they are populated on first visits and null on return visits —
  which is how it looks in practice, because a return trip is scheduled directly with
  the customer.
- `unused: true` is an appointment that was created and then abandoned without being
  canceled. It is a real rubbish-row generator in production [I on frequency].

---

## 6. Estimates

**Business meaning.** A priced option presented to a customer, almost always as part of a
Good/Better/Best set on one job. Close rate, average sold ticket and the whole
replacement sales funnel live here. Several estimates per job is the normal case, not the
exception.

**Delivery.** `GET /salestech/v2/tenant/{tenant}/export/estimates` →
`Estimates.V2.ExportEstimatesResponse`. Note the module is **`salestech`**, titled
"Sales & Estimates" [V]. There is also `/estimates/items` for line items and
`PUT /estimates/{id}/sell` and `/dismiss` as the state transitions [V].

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Estimate PK | `690101` |
| `jobId` | int64 | **yes** | → jobs | `1043027` |
| `projectId` | int64 | **yes** | → projects | `` |
| `locationId` | int64 | **yes** | → locations | `311121` |
| `customerId` | int64 | **yes** | → customers | `248114` |
| `name` | string | **yes** | Option name — the Good/Better/Best label | `"Better - 3 Ton 14.3 SEER2…"` |
| `jobNumber` | string | **yes** | Denormalised job number | `"28427"` |
| `status` | **object** | no | `{value: int32, name: string}` | `{"value":2,"name":"Sold"}` |
| `reviewStatus` | string | no | See enum | `Approved` |
| `summary` | string | **yes** | Free text | `` |
| `createdOn` | date-time | no | UTC | `2026-06-09T22:20:00Z` |
| `modifiedOn` | date-time | no | UTC | `2026-06-10T15:50:00Z` |
| `soldOn` | date-time | **yes** | UTC. **Null unless sold** | `2026-06-10T15:40:00Z` |
| `soldBy` | int64 | **yes** | → technicians. Null unless sold | `14155` |
| `createdById` | int64 | **yes** | → employees | `14155` |
| `active` | boolean | no | Soft-delete flag | `true` |
| `items` | object[] | **yes** | Line items, nested | `[]` |
| `externalLinks` | object[] | **yes** | `{name, url}` | `[]` |
| `subtotal` | **number**/decimal | no | Pre-tax — a *number* | `13179.00` |
| `tax` | **number**/decimal | no | Tax amount | `955.48` |
| `vendorTaxCost` | **number**/decimal | no | Tax the vendor charged *us* | `0` |
| `businessUnitId` | int64 | **yes** | → business units | `11` |
| `businessUnitName` | string | **yes** | **Denormalised name, present here** | `Raleigh - HVAC Install` |
| `isRecommended` | boolean | no | The flagged option in the set | `true` |
| `budgetCodeId` | int64 | **yes** | → budget codes | `` |
| `isChangeOrder` | boolean | no | Change order rather than original | `false` |
| `proposalTagName` | string | **yes** | Proposal grouping tag | `Residential Replacement` |
| `depositAmount` | number/decimal | **yes** | Fixed deposit required | `1500.00` |
| `depositPercent` | number/decimal | **yes** | Percentage deposit | `25.00` |
| `requireDepositOnSignature` | boolean | **yes** | | `true` |

`Estimates.V2.EstimateItemResponse` (nested, and via `/estimates/items`) [V]:
`id`, `sku{id,name,displayName,type,soldHours,generalLedgerAccountId,generalLedgerAccountName,modifiedOn}`,
`skuAccount`, `description` (html), `membershipTypeId`, `qty`, `unitRate`, `total`,
`unitCost`, `totalCost`, `vendorTaxCost`, `itemGroupName`, `itemGroupRootId`,
`createdOn`, `modifiedOn`, `chargeable`, **`invoiceItemId`**, `budgetCodeId`,
`membershipBillingFrequency`, `membershipDuration`, `salesTax`. All money numeric.

### Gotchas

- **There is no financing flag on an estimate.** This is the most important correction to
  the project's current plan, which lists `estimates.csv` with a "**financed flag**".
  No such field exists in the schema [V]. What exists is `depositAmount`,
  `depositPercent` and `requireDepositOnSignature`.
  **Financing is a payment type, not an estimate attribute** — a Wisetack / GreenSky /
  Synchrony / Service Finance deal shows up as a *payment* whose `type` is a
  tenant-configured financing payment type. So:
  - to know "was this sold with financing", join the estimate → job → invoice →
    payments and look at `payments.type`;
  - our samples encode exactly that: estimates `690101` and `690111` are `Sold`, and
    their jobs' invoices are settled by payments of type `"Financing - Wisetack"`.
  - a derived `financed` flag is a **conforming-layer concept we invent**, and the spec
    should say so rather than pretend ServiceTitan hands it over.
- **`status` is an object, not a string.** `{value, name}` [V], where `name` ∈
  `Open | Sold | Dismissed` (the `Estimates.Types.EstimateStatus` enum [V]). The integer
  `value` mapping is **[I]** — we use `1=Open, 2=Sold, 3=Dismissed`, which is consistent
  but unconfirmed. Flattened to two CSV columns `status.value` and `status.name`;
  **join on `status.name`**, not the integer.
- **Several estimates per job, and the sold one may point at a different job.** When an
  estimate is sold, ServiceTitan creates the install job. In our samples the sold
  estimate `690101` has `jobId` = the *install* job `1043027` while its two dismissed
  siblings `690102`/`690103` still have `jobId` = the *consult* job `1043022`. That
  split is deliberate: **the estimate set for one sales call is not retrievable by
  `jobId` alone.** Whether ServiceTitan rewrites `jobId` on sell is **[U]**; what is
  certain is that `jobId` is nullable and the linkage is weak. Any close-rate metric has
  to decide how to group an option set, and there is no `estimateGroupId` to do it with.
- `jobId`, `customerId` and `locationId` are **all nullable** [V] — an estimate can be
  created from the office before any job exists. Sample `690136` is that case.
- Close rate denominators are a trap: 14 estimates across 8 jobs is 4 sold, so "estimate
  close rate" is 29% by estimate and 50% by job. Both are defensible and they differ by
  a factor of two.
- Dismissed estimates keep `active: true` [I] — `active` is the delete flag, `status` is
  the outcome. Do not conflate them.

---

## 7. Invoices

**Business meaning.** The billing document for a job, and the revenue record. One per job
in the normal case. Also the vehicle for adjustments and refunds, which are **separate
invoices** pointing back at the original.

**Delivery.** `GET /accounting/v2/tenant/{tenant}/export/invoices` →
`Accounting.V2.ExportInvoiceResponse`. Line items come **nested in `items`** on this
response [V]; see §8 for why we still use the separate feed.

Nested objects are flattened to dotted CSV columns. `NamedFieldResponse` is `{id, name}` [V].

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Invoice PK | `1118011` |
| `syncStatus` | string | **yes** | Accounting-sync state, free string | `Exported` |
| `referenceNumber` | string | **yes** | Invoice number; defaults to job number | `"28411"` |
| `invoiceDate` | date-time | **yes** | Business invoice date (UTC instant) | `2026-06-02T04:00:00Z` |
| `dueDate` | date-time | **yes** | Per payment terms | `2026-06-02T04:00:00Z` |
| `subTotal` | **string** | yes | Pre-tax, = Σ item totals | `"579.00"` |
| `salesTax` | **string** | yes | Tax amount | `"41.98"` |
| `salesTaxCode` | object | yes | `{id, name, taxRate}` — **`taxRate` is numeric** | `{41,"Wake County 7.25%",7.25}` |
| `total` | **string** | yes | `subTotal + salesTax` | `"620.98"` |
| `balance` | **string** | yes | Outstanding; 0 when settled | `"0.00"` |
| `invoiceType` | object | yes | `{id, name}` — **tenant-defined** | `{1,"Service"}` |
| `customer` | object | yes | `{id, name}` → customers | `{248013,"Gregory Hinnant"}` |
| `customerAddress` | object | yes | `{street,unit,city,state,zip,country}` | |
| `location` | object | yes | `{id, name}` → locations | `{311020,"Gregory Hinnant"}` |
| `locationAddress` | object | yes | Same shape as `customerAddress` | |
| `businessUnit` | object | yes | `{id, name}` | `{10,"Raleigh - HVAC Service"}` |
| `termName` | string | yes | Payment terms, by **name** not id | `Due on receipt` |
| `createdBy` | string | yes | **A name string, not an id** | `Shanice Boyd` |
| `batch` | object | yes | `{id, number, name}` — accounting batch | `{8821,"2026-06-W1","Week of Jun 1 2026"}` |
| `depositedOn` | date-time | yes | When deposited | `2026-06-02T04:00:00Z` |
| `createdOn` | date-time | **no** | UTC | `2026-06-02T18:48:00Z` |
| `modifiedOn` | date-time | yes | UTC — **feed sort key, and nullable** | `2026-06-03T00:48:00Z` |
| `adjustmentToId` | int64 | yes | → invoices. Set on adjustment invoices | `1118038` |
| `job` | object | yes | `{id, number, type}` — **`type` is the job type NAME** | `{1043011,"28411","AC Repair"}` |
| `projectId` | int64 | yes | → projects | `` |
| `royalty` | object | yes | `{status, date, sentOn, memo}` — franchise royalty | `` |
| `employeeInfo` | object | yes | `{id, name, modifiedOn}` — selling/owning employee | `{14108,"Marcus Odom",…}` |
| `commissionEligibilityDate` | **string** | yes | **Not a date-time** | `2026-06-02` |
| `sentStatus` | enum | **no** | `NotSent`\|`Sent`\|`Opened` | `Sent` |
| `reviewStatus` | enum | **no** | `NeedsReview`\|`OnHold`\|`Reviewed` | `Reviewed` |
| `assignedTo` | object | yes | `{id, name}` — AR owner | `` |
| `summary` | string (html) | yes | May contain HTML | |
| `items` | object[] | yes | Nested invoice items | |
| `customFields` | object[] | yes | | `[]` |
| `active` | boolean | **no** | Soft-delete flag | `true` |
| `discountTotal` | **string** | yes | Total discounts | `"0.00"` |
| `importId` / `exportId` | string | yes | External system ids | `QB-1118011` |
| `materialSkuId` | int64 | yes | | `` |
| `membershipId` | int64 | yes | → memberships | `` |
| `paidOn` | date-time | yes | When fully paid | `2026-06-02T04:00:00Z` |

### Gotchas

- **`job` is nullable, and `invoices` is not a subset of jobs.** Adjustment invoices,
  membership billing invoices and manually created invoices have no job [V — the
  `jobId` filter is documented as "null if the invoice is not linked to a job"]. So
  `invoices ⋈ jobs` is an inner join that silently drops revenue. Our sample `1118071`
  is an adjustment invoice with no job.
- **Refunds and credits are negative invoices, not a flag.** The adjustment invoice
  carries `adjustmentToId` → the original, negative line items, a negative `total`, and
  it is settled by a **negative payment**. `invoiceType.name` is a tenant-defined string
  (`"Adjustment"` in our samples). Summing `total` naively nets the refund out, which is
  usually what you want for revenue — but **the refund lands in a different month from
  the original sale**, and that is one of the reconciliation gaps the demo wants.
- **Membership billing invoices are a separate stream and are not in `invoices.csv`.**
  `memberships.csv` (people-and-assets worker) carries `invoice_id` values such as
  `884677` that do not appear in our invoice file at all — recurring membership billing
  is generated by the memberships module against its own invoices, with no job. That is
  not an inconsistency between the two files; it is the same point as the bullet above,
  with evidence. A revenue figure built from job invoices alone **misses membership
  revenue entirely**, which is exactly the deferred-revenue gap the demo wants against
  QuickBooks. Consequently no invoice-item row in our slice has a non-zero
  `membershipTypeId`; the field is still always `0` rather than null.
- **`invoiceType` is tenant-defined** [U, secondary — ServiceTitan help docs describe
  these as configured under Settings → Invoicing → Payment and Invoice Types]. There is
  **no fixed enum**. Our samples use `Service` / `Install` / `Adjustment`, which is a
  plausible residential setup, but any specific list is our invention and must be
  labelled as such.
- **`reviewStatus` and `sentStatus` are the only real status enums, and neither is a
  payment state.** There is no `paid`/`unpaid` field. Payment state is
  `balance == 0`, and `syncStatus` / `TransactionStatus` (`Pending`|`Posted`|`Exported`)
  is about *accounting export*, not about money arriving. Our samples have one invoice
  with a genuine open balance (`1118045`, `323.94`) so AR aging is exercisable.
- **`createdBy` is a name string and `termName` is a name string** [V] — no ids. These
  do not join to the employee table reliably, and a name typed differently in payroll is
  exactly the mess the scenario wants.
- `modifiedOn` is **nullable** on invoices [V] but not on jobs or appointments. An
  incremental consumer keyed on `modifiedOn` has to cope with a null cursor.
- **The invoice total does not equal cash collected.** Deposits, split payments across
  invoices, unapplied overpayments and financing proceeds all break the one-to-one
  (§9). `balance` is the only field that reflects it.
- `subTotal` is pre-tax and **after** discounts, because discount lines are negative
  line items inside the item set — not a separate discount field. `discountTotal` is a
  convenience mirror of those lines [I].

---

## 8. Invoice items — where job margin lives

**Business meaning.** The priced lines on an invoice. **This is the only entity carrying
`cost` alongside `price`, so it is the only place gross margin per job can be computed.**
Each line is a price-book SKU: a flat-rate task, a material, a piece of equipment, or a
price modifier (discount).

**Delivery.** `GET /accounting/v2/tenant/{tenant}/export/invoice-items` →
`Accounting.V2.ExportInvoiceItemResponse`.

**Use the export feed, not the nested `items`.** The nested
`Accounting.V2.InvoiceItemResponse` is the same schema **minus `invoiceId` and
`active`** [V] — it has no parent key because it is already inside its parent. Only
`ExportInvoiceItemResponse` has `invoiceId`, so **a flat invoice-items table with a
usable foreign key only exists via the export feed** (or `GET /invoices/{id}/items`, one
call per invoice). That is a concrete reason the export API is the right model.

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | no | Item PK | `8502001` |
| `invoiceId` | int64 | **no** | → invoices. **Export response only** | `1118011` |
| `description` | string (html) | yes | Line text as printed; tech may edit it | `"Diagnostic Fee - HVAC"` |
| `quantity` | **string** | yes | Quantity — a *string* | `"1.00"` |
| `cost` | **string** | yes | **Unit cost** | `"29.00"` |
| `totalCost` | **string** | yes | `cost × quantity` | `"29.00"` |
| `inventoryLocation` | string | yes | Truck or warehouse | `Truck 14` |
| `price` | **string** | yes | **Unit price** | `"99.00"` |
| `type` | enum | **no** | `Service`\|`Material`\|`Equipment`\|`PriceModifier`\|`Unspecified` | `Service` |
| `skuName` | string | yes | **The task code** | `HV-DIAG` |
| `skuId` | int64 | **no** | → price book | `51101` |
| `total` | **string** | yes | `price × quantity` | `"99.00"` |
| `inventory` | boolean | **no** | Inventory-tracked | `false` |
| `taxable` | boolean | **no** | Line is taxable | `true` |
| `generalLedgerAccount` | object | yes | `{id, name}` — revenue GL | `{4100,"Sales - HVAC Service"}` |
| `costOfSaleAccount` | object | yes | `{id, name}` — COGS GL | `{5100,"COGS - Materials"}` |
| `assetAccount` | object | yes | `{id, name}` | `` |
| `membershipTypeId` | int64 | **no** | Non-zero on membership lines; **`0`, not null** | `0` |
| `itemGroup` | object | yes | `{rootId, name}` — bundle grouping | `` |
| `displayName` | string | yes | SKU display name | `Diagnostic Fee - HVAC` |
| `soldHours` | **number**/decimal | yes | Billed hours — a *number* beside a string `quantity` | `0.50` |
| `createdOn` | date-time | **no** | UTC | `2026-06-02T18:03:00Z` |
| `modifiedOn` | date-time | **no** | UTC | `2026-06-02T19:08:00Z` |
| `serviceDate` | date-time | yes | **The date for revenue recognition** | `2026-06-02T18:48:00Z` |
| `order` | int32 | **no** | Line order on the invoice, 1-based | `1` |
| `businessUnit` | object | yes | `{id, name}` — **per line** | `{10,"Raleigh - HVAC Service"}` |
| `createdById` | int64 | yes | → employees/technicians | `14108` |
| `displayInAmount` | boolean | yes | Show the amount on the printed invoice | `true` |
| `importId` / `exportId` | string | yes | | `` |
| `inventoryStatus` | string | yes | Free string | `Used` |
| `addOn` | boolean | **no** | Line added after the original sale | `false` |
| `memberPrice` | **string** | yes | Member price for this SKU | `"89.10"` |
| `technicianId` | int64 | yes | → technicians. **Per line** | `14108` |
| `installedEquipmentId` | int64 | yes | → equipment created by this line | `` |
| `active` | boolean | **no** | Soft-delete flag | `true` |

### Gotchas — most of the dangerous ones in the whole dataset

- **`cost` is a unit cost and `totalCost` is the extended cost.** Multiplying `cost` by
  `quantity` again double-counts. Both are strings.
- **`cost` is usually *not* fully loaded.** The price-book cost on a flat-rate task
  often covers material only; technician labour, vehicle and burden live in payroll and
  timesheets. Many tenants leave task cost at `0.00` entirely. So **"gross margin" from
  invoice items is a price-book margin, not a P&L margin, and it will not tie to
  QuickBooks** — which is precisely the reconciliation gap the demo is built around.
  Our samples *do* load labour into service-task cost (at $58/h against `soldHours`),
  which yields 65.1% service GM, 43.2% install GM, 45.7% blended. Those are credible
  price-book numbers. **The generator should also plant a minority of zero-cost labour
  lines**, because that is what real price books contain, and it is a discoverable
  data-quality finding.
- **`technicianId` is per line, not per invoice.** On a two-man changeout different
  lines carry different technicians, and permit/crane lines carry none. "Revenue by
  technician" from invoice items therefore (a) does not sum to the invoice total and
  (b) disagrees with "revenue by technician" from appointment assignments. Both are
  real, they differ, and choosing between them is a modelling decision the demo should
  surface rather than hide. Our samples have exactly this (invoices `1118027`,
  `1118052`, `1118061`).
- **`businessUnit` is per line.** A single invoice can carry lines from more than one
  business unit, so revenue by BU cannot be taken from the invoice header.
- **Discounts are negative `PriceModifier` lines**, not a discount column. They have
  negative `price` and `total`, and they reduce the taxable base. Memberships appear as
  a positive `Service` line with a non-zero `membershipTypeId`.
- **`membershipTypeId` is `0` rather than null** on non-membership lines [V — required,
  not nullable]. A generator that emits empty here is wrong.
- **`serviceDate` is the revenue-recognition date and it is not the invoice date.** On a
  multi-day install, lines can carry different service dates. Revenue by month should
  use `serviceDate`; cash by month uses payment `date`; the accounting period uses the
  `batch`. Three different answers, all correct.
- Credit/adjustment lines carry **negative `quantity`** (our sample `1118071`), so
  `totalCost` is negative too. Anything doing `SUM(totalCost)` must not take absolute
  values.

---

## 9. Payments

**Business meaning.** Cash actually received, and how. Payment type is where financing
becomes visible. Payments are applied to invoices, **many-to-many**.

**Delivery.** `GET /accounting/v2/tenant/{tenant}/export/payments` →
`Accounting.V2.ExportPaymentResponse`.

| Field | Type | Null? | Meaning | Example |
|---|---|---|---|---|
| `id` | int64 | **no** | Payment PK | `4204128` |
| `syncStatus` | string | yes | Accounting-sync state | `Exported` |
| `referenceNumber` | string | yes | Reference | `ACH-28809` |
| `date` | date-time | yes | Payment date (UTC instant at local midnight) | `2026-06-20T04:00:00Z` |
| `type` | **string** | yes | Payment type **name** — tenant-defined | `ACH` |
| `typeId` | **string** | yes | Payment type id — **a string here** | `"1058"` |
| `total` | **string** | yes | Amount tendered | `"1104.67"` |
| `unappliedAmount` | **string** | yes | Tendered but not applied to any invoice | `"0.00"` |
| `memo` | string | yes | Free text | `"…single ACH covering two rental units"` |
| `customer` | object | yes | `{id, name}` → customers | `{248056,"Oakhurst Property Group LLC"}` |
| `businessUnit` | object | yes | `{id, name}` | `{12,"Raleigh - Plumbing Service"}` |
| `batch` | object | yes | `{id, number, name}` | `{8823,"2026-06-W3",…}` |
| `createdBy` | string | yes | **Name string, not an id** | `Kari Lindgren` |
| `generalLedgerAccount` | object | yes | `{id, name}` — deposit account | `{1011,"Operating Bank - ACH Clearing"}` |
| `appliedTo` | object[] | yes | **The invoice linkage** — see below | |
| `customFields` | object[] | yes | | `[]` |
| `authCode` | string | yes | Card auth code | `0551907` |
| `checkNumber` | string | yes | Check number | `20418` |
| `modifiedOn` | date-time | **no** | UTC | |
| `createdOn` | date-time | **no** | UTC | |
| `active` | boolean | **no** | Soft-delete flag | `true` |

`Accounting.V2.PaymentAppliedResponse` [V]:

| Field | Type | Null? | Meaning |
|---|---|---|---|
| `appliedId` | int64 | no | Application PK |
| `appliedTo` | int64 | **no** | **→ invoice id** (the name is misleading) |
| `appliedAmount` | **string** | yes | Amount applied to that invoice |
| `appliedOn` | date-time | yes | UTC |
| `appliedBy` | string | yes | Name string |
| `appliedToReferenceNumber` | string | yes | That invoice's reference number |

### Gotchas

- **There is no `invoiceId` on a payment.** The link is the `appliedTo[]` array, so
  **payment → invoice is many-to-many**: one payment can settle several invoices, and
  one invoice can be settled by several payments. Both occur in our samples:
  - `4204128` (ACH) settles invoices `1118031` **and** `1118034` — one landlord, two
    rental properties;
  - invoice `1118052` is settled by `4204154` (a $1,500 card deposit) **and** `4204161`
    (the $16,058 financing balance).
  Any `payments.csv` with a single `invoiceId` column is wrong, and joining payments to
  invoices one-to-one silently halves or doubles cash.
- **`unappliedAmount` is real money that belongs to no invoice.** Sample `4204182` is a
  $7,500 check against a $6,809 invoice, leaving `691.00` unapplied. `SUM(total)` over
  payments therefore exceeds cash applied to revenue.
- **Payment types are tenant-defined, not an enum.** `GET /payment-types` returns
  `{id, name, createdOn, modifiedOn}` [V] — the names are configuration. ServiceTitan's
  own guidance is that tenants set these up so cash, check, credit card, ACH and
  **financing** export correctly to accounting [U, secondary]. The list we use —
  `Cash`, `Check`, `Credit Card`, `ACH`, `Financing - Wisetack`, `Refund - Credit Card`
  — is **our invention in ServiceTitan's idiom**, not a published enum.
- **Financing lives here.** A financed install is a payment whose `type` names the
  lender, usually posting to a financing-receivable GL rather than undeposited funds
  (we use `1012 Financing Receivable - Wisetack`). This is the only reliable place to
  see that a deal was financed (§6).
- **Refunds are negative payments** against the adjustment invoice. Sample `4204175` is
  `-389.00`.
- `typeId` is a **string** on the export response and an **int64** on
  `Accounting.V2.PaymentResponse` [V]. Do not assume one type across endpoints.
- Three different status vocabularies exist and mean different things [V]:
  `Accounting.V2.PaymentStatus` = `Pending|Posted|Exported`;
  `TransactionProcessingStatus` = `Success|Fail|Pending|Rejected`;
  `SettlementStatus` = `NotSettled|Settled`. `ExportPaymentResponse` exposes none of
  them directly — only the free-string `syncStatus`. Our samples use `syncStatus` of
  `Exported` or `Pending` and leave a `Pending` card payment out of any batch, which is
  what an unsettled same-week payment looks like.
- A payment's `date` can precede the invoice's `invoiceDate` (deposit taken at signing,
  invoiced at completion). Sample `4204154` is dated 19 June against an invoice dated
  26 June. **Cash can legitimately arrive before the revenue.**

---

## 10. Relationships

```
customers ──1:N──> locations
    │                  │
    │                  │        (both from servicetitan-entities.md)
    ▼                  ▼
  jobs.customerId   jobs.locationId
        │
        │ 1:N
        ├──────────> appointments.jobId
        │                  │ 1:N
        │                  └──> appointment_assignments.appointmentId
        │                              └── .technicianId ──> technicians
        │ 1:N (weak)
        ├──────────> estimates.jobId          (nullable; sold option may point
        │                 └── .soldBy ──> technicians     at a different job)
        │ 1:1 (jobs.invoiceId, never null)
        └──────────> invoices.job.id          (nullable the other way)
                           │ 1:N
                           ├──> invoice_items.invoiceId
                           │          ├── .skuId ──────────> price book
                           │          ├── .technicianId ───> technicians
                           │          └── .installedEquipmentId ──> equipment
                           │ N:M via payments.appliedTo[]
                           └──> payments
                           │
                           └── .adjustmentToId ──> invoices  (self-reference)

jobs.recallForId ──> jobs        jobs.warrantyId ──> jobs    (self-references)
jobs.leadCallId  ──> telecom calls           jobs.bookingId ──> CRM bookings
jobs.membershipId, invoices.membershipId ──> memberships
jobs.campaignId ──> campaigns (never null)
jobs.businessUnitId, invoices.businessUnit.id, invoice_items.businessUnit.id ──> business units
jobs.createdById, appointments.createdById, assignments.assignedById ──> employees (office users)
```

**Foreign keys to other workers' entities**

| From | Field | To |
|---|---|---|
| jobs | `customerId` | `customers.id` |
| jobs | `locationId` | `locations.id` |
| jobs | `soldById` | `technicians.id` |
| jobs | `membershipId` | `memberships` |
| appointments | `customerId` | `customers.id` |
| appointment_assignments | `technicianId` | `technicians.id` |
| estimates | `customerId`, `locationId`, `soldBy` | customers, locations, technicians |
| invoices | `customer.id`, `location.id`, `employeeInfo.id` | customers, locations, technicians |
| invoice_items | `technicianId` | `technicians.id` |
| payments | `customer.id` | `customers.id` |

**Note the two different employee ID spaces.** `createdById` / `assignedById` /
`invoices.createdBy` are *office users* (CSRs, dispatchers, admins); `soldById`,
`technicianId`, `employeeInfo.id` are *technicians*. ServiceTitan has separate
`/employees` and `/technicians` endpoints [V — dispatch spec], so an id that resolves in
one does not necessarily resolve in the other. Our samples use `8041`/`8052`/`8067` for
office users and the `14xxx` range for technicians, matching
`servicetitan-entities.md`.

**The non-key join the demo depends on.** `jobs.leadCallId` points at a ServiceTitan
*telecom* call, not at a CallRail call. CallRail → ServiceTitan has **no key at all**;
attribution has to be joined on customer phone number within a time window. That is
confirmed as a genuine problem, not a shortcut — see `mock-data-plan.md`.

---

## 11. Enum reference

All [V], quoted from the specs. Members are **PascalCase strings** in JSON.

| Enum | Schema | Members |
|---|---|---|
| Job status | `Jpm.V2.JobStatus` | `Scheduled`, `Dispatched`, `InProgress`, `Hold`, `Completed`, `Canceled` |
| Appointment status | `Jpm.V2.Base.AppointmentStatus` | `Scheduled`, `Dispatched`, `Working`, `Hold`, `Done`, `Canceled` |
| Assignment status | `Dispatch.V2.JobAppointmentAssignmentStatus` | `Scheduled`, `Dispatched`, `Working`, `Done` |
| Job priority | (string on the job) | `Low`, `Normal`, `High`, `Urgent` |
| Estimate status | `Estimates.Types.EstimateStatus` | `Open`, `Sold`, `Dismissed` |
| Estimate review | `Estimates.Types.EstimateReviewStatus` | `None`, `NeedsApproval`, `Approved`, `NotApproved` |
| Invoice review | `Accounting.V2.InvoiceReviewStatus` | `NeedsReview`, `OnHold`, `Reviewed` |
| Invoice sent | `Accounting.V2.InvoiceSentStatus` | `NotSent`, `Sent`, `Opened` |
| Invoice item type | `Accounting.V2.InvoiceItemType` | `Service`, `Material`, `Equipment`, `PriceModifier`, `Unspecified` |
| SKU type | `Pricebook.Types.SkuType` | `Service`, `Material`, `Equipment`, `PriceModifier` |
| Transaction status | `Accounting.V2.TransactionStatus` | `Pending`, `Posted`, `Exported` |
| Payment status | `Accounting.V2.PaymentStatus` | `Pending`, `Posted`, `Exported` |
| Payment processing | `Accounting.V2.TransactionProcessingStatus` | `Success`, `Fail`, `Pending`, `Rejected` |
| Settlement | `Accounting.V2.SettlementStatus` | `NotSettled`, `Settled` |
| Payment txn type | `Accounting.V2.PaymentTransactionType` | `Undefined`, `JournalEntry`, `ReceivePayment` |
| Royalty status | `Accounting.V2.RoyaltyStatus` | `Pending`, `Sent`, `Failed` |
| Membership billing freq (estimate items) | `Estimates.V2.EstimateMembershipBillingFrequency` | `OneTime`, `Monthly`, `EveryOtherMonth`, `Quarterly`, `BiAnnual`, `Annual` |

**Three important notes.**

1. `jobStatus` and appointment `status` differ: a job goes to **`Completed`**, an
   appointment goes to **`Done`**. Using `Completed` for an appointment, or `Done` for a
   job, is an instant tell. Both spell it **`Canceled`** with one `l`.
2. `jobStatus` and `priority` are typed as plain `string` on the response, not as `$ref`
   to the enum [V]. The enum exists in the spec but the field is loose, so unexpected
   values are possible in a real tenant.
3. **These are the only real enums.** Job type, business unit, campaign, invoice type,
   payment type, payment terms and tags are all **tenant configuration** returning
   `{id, name}`. Any list of those in our mock is invented, and the spec says so.

---

## 12. Sample files

`samples/servicetitan/` — a hand-built slice of **June 2026** (plus one December
appointment so the DST shift is visible), 17 jobs across both trades and both service and
install work. Everything is internally consistent and every foreign key resolves,
including into `customers.csv`, `locations.csv` and `technicians.csv`.

| File | Rows | Entity |
|---|---|---|
| `jobs.csv` | 17 | `Jpm.V2.ExportJobsResponse` |
| `appointments.csv` | 24 | `Jpm.V2.ExportAppointmentsResponse` |
| `appointment_assignments.csv` | 29 | `Dispatch.V2.ExportAppointmentAssignmentsResponse` — **the technician link** |
| `estimates.csv` | 14 | `Estimates.V2.ExportEstimatesResponse` |
| `invoices.csv` | 18 | `Accounting.V2.ExportInvoiceResponse` |
| `invoice_items.csv` | 42 | `Accounting.V2.ExportInvoiceItemResponse` |
| `payments.csv` | 13 | `Accounting.V2.ExportPaymentResponse` |
| `_native_api_examples.json` | 8 blocks | The same records in their true API shape |

### CSV flattening rules

1. **Headers are the API's own camelCase field names.** No renaming.
2. **Nested objects become dotted columns**: `customer` → `customer.id`,
   `customer.name`; `batch` → `batch.id`, `batch.number`, `batch.name`.
3. **`null` becomes an empty cell.** The column is always present.
4. **Booleans are lowercase `true`/`false`**, as in JSON.
5. **Scalar arrays are semicolon-joined**: `tagTypeIds` → `1203;1219`.
6. **Object arrays are dropped** where they are a child entity in its own file
   (`items`, `customFields`, `externalData` — emitted as empty), with one exception:
   `payments.appliedTo` is packed as `invoiceId|amount|appliedOn` triples joined by
   `;`, because dropping it would destroy the payment→invoice link. The `|`
   sub-separator matters — the timestamps contain colons.
7. **Money keeps its API type**: quoted decimal strings for invoice/item/payment fields,
   bare numbers for estimate and job fields.

### What the slice deliberately contains

| Shape | Where |
|---|---|
| Multi-visit job (parts return) | job `1043014`, appointments `1092014`/`1092015` |
| Three-appointment install incl. advisor walkthrough | job `1043027` |
| Two technicians on one appointment | appointments `1092027`, `1092028`, `1092052`, `1092053`, `1092061` (5 of 24) |
| Canceled job with a `0.00` invoice | job `1043056`, invoice `1118056` |
| Future scheduled job with a `0.00` invoice | job `1043059`, invoice `1118059` |
| Job in progress, diagnostic billed, repair pending | job `1043064`, invoice `1118064` |
| Warranty callback (`recallForId` + `warrantyId`, `noCharge`) | job `1043041` |
| Member tune-up netting to `0.00` via a discount line | job `1043019`, invoice `1118019` |
| Jobs run under an existing membership agreement | jobs `1043019`/`1043067` → `9118`, job `1043027` → `9047` |
| Good/Better/Best option set, one sold two dismissed | estimates `690101`–`690103` |
| Sold estimate pointing at the install job, siblings at the consult job | `690101` vs `690102`/`690103` |
| Estimate with no job at all | estimate `690136` |
| Open estimates on an in-progress repair | `690121`, `690122` |
| Adjustment/refund invoice: `adjustmentToId`, negative lines, no job, negative payment | invoice `1118071`, payment `4204175` |
| One payment settling two invoices (landlord, two properties) | payment `4204128` |
| Two payments settling one invoice (deposit + financing) | `4204154` + `4204161` |
| Financing as a payment type | `4204121`, `4204161` |
| Overpayment with `unappliedAmount` | payment `4204182` |
| Partial payment leaving genuine open AR | payment `4204140`, invoice `1118045` → `323.94` |
| Unsettled payment, `syncStatus: Pending`, no batch | payment `4204196` |
| Job-type spelling drift as two distinct `jobTypeId`s | `20101 "AC Repair"`, `20118 "A/C Repair"` |
| Catch-all campaign instead of null attribution | `campaignId 30009 "Unknown - Not Set"` |
| Per-line technician and per-line business unit | invoices `1118027`, `1118052`, `1118061` |
| EDT and EST timestamps in one dataset | June rows vs appointment `1092059` |
| Date-only fields as local-midnight UTC instants | every `invoiceDate` / payment `date` → `…T04:00:00Z` |

Price book: a 36-SKU price book (27 of them used) with HVAC/plumbing task codes (`HV-DIAG`, `HV-CAP-45`,
`HV-SYS-3T-143`, `PL-DRAIN-MAIN`, `PL-WH-TANKLESS`, `DISC-MEMBER`…), GL and COGS
accounts per line. Service invoices run $106–$1,775. Installs run $3,279–$17,558: the two HVAC system
replacements are $13,454 and $17,558, the tankless conversion $6,809, and the 40-gallon
water-heater swap $3,279 — a plumbing install legitimately sits below the HVAC band.
Blended gross margin 45.7% (service 65.1%, install 43.2%).

### Known deviations in the samples — read before copying them

- **The trade mix is not representative.** 4 of 17 jobs are installs, but they are 88% of
  the revenue. A real $5M residential shop is nearer 55–60% install revenue. The slice is
  built to exercise every *shape*, not to model the mix. **The generator must set the mix
  from the phase config, not from these files.**
- **`summary` and `description` are plain text.** Real values are `format: html` and
  contain markup and newlines. Deliberate simplification for readability.
- **`invoiceType`, `payment type`, job types, campaigns, business units, GL accounts and
  SKUs are invented** (in ServiceTitan's idiom). They are tenant configuration, not a
  published enum.
- Sales tax follows North Carolina: repair/maintenance labour is taxable, and the
  install business units (11, 13) charge no customer tax because a system replacement is
  a capital improvement. The *rule* is a real NC pattern; the per-SKU `taxable` flags and
  the BU-level suppression are our configuration **[I]**.
- `appointmentNumber` as `"{jobNumber}-{n}"` is **[I]**.
- Estimate `status.value` integers (`1/2/3`) are **[I]**.

### Cross-worker divergence to resolve in Wave 2

`customers.csv`, `locations.csv` and `technicians.csv` (written by the people-and-assets
worker) use **snake_case** headers — `customer_id`, `created_on`, `business_unit_id`.
These six files use **camelCase**, because that is literally what the API returns and
these files are defined as a flattening of it.

Both conventions are defensible: camelCase is API-faithful, snake_case is what a
Fivetran/Airbyte warehouse landing table looks like. **They must not both ship.**
Recommendation: **camelCase**, for API fidelity and because the conforming layer is the
right place to rename. The transform is mechanical either way. Entity ids, geography
(Raleigh NC), timezone and the business-unit and technician tables are already aligned
across both sets, so only the header casing is open.

---

## CONFIDENCE

### Reachability — state this plainly

**The official developer portal was not reachable from this sandbox.**
`developer.servicetitan.io`, `help.servicetitan.com`, `fivetran.com`, `docs.airbyte.com`
and `apis.io` all failed DNS resolution under the session's network policy. The session
runs on the Default cloud environment, which allows no hosts; the environment saved for
this repository is not switchable from a running session, so no network change was
proposed. Web *search* worked and was used for the secondary claims.

What rescued the research: **`raw.githubusercontent.com` is reachable**, and
ServiceTitan's own OpenAPI documents are mirrored there. So the field-level content below
is not second-hand summary — it is ServiceTitan's published spec, read directly, from two
mirrors that independently agree.

### Verified against ServiceTitan's own OpenAPI documents — high confidence

- Every **field name, type, format, `nullable` flag and `required` membership** in §§4–9,
  for all six entities plus appointment assignments.
- **All enum members** in §11, with their schema names.
- **UTC timestamps.** Not merely assumed from convention — the specs annotate fields
  individually ("Date/time (in UTC) when the job was completed"). The premise in the
  brief is confirmed.
- **Money as JSON strings in the Accounting module**, and as JSON **numbers** in
  salestech/jpm. Confirmed on both mirrors, which were generated from different OpenAPI
  dialects, so this is not a conversion artefact of one tool.
- **`quantity` is a string**; **`soldHours` is a number**; **`typeId` is a string on
  `ExportPaymentResponse` and an int64 on `PaymentResponse`**.
- **Appointments carry no technician**; assignment is `Dispatch.V2.…AppointmentAssignment…`
  with its own four-member status enum.
- **`invoiceId` on a job is required and non-nullable**; **`campaignId` likewise**;
  **`membershipTypeId` on an invoice item is required and non-nullable** (so `0`, not null).
- **`invoiceId` exists only on `ExportInvoiceItemResponse`**, not on the nested
  `InvoiceItemResponse`.
- **Payments link to invoices only through the `appliedTo[]` array**; `PaymentAppliedResponse`
  fields as listed.
- **No financing field on an estimate.** Verified by reading the whole
  `Estimates.V2.ExportEstimatesResponse` property set — `depositAmount`,
  `depositPercent`, `requireDepositOnSignature` are the only money-terms fields.
- **Estimate `status` is an object** `{value:int32, name:string}`, not a bare string.
- **`active: boolean` on every export response** and absent from the paginated responses.
- **Export envelope** `{hasMore, continueFrom, data}`, its only parameters (`from`,
  `includeRecentChanges`), the at-least-once warning and the "wait 5–10 minutes" guidance —
  all quoted from the spec descriptions.
- **Paginated envelope** `{page, pageSize, hasMore, totalCount, data}`, `totalCount` null
  unless `includeTotal=true`, default `pageSize` 50, and the full invoice filter list.
- **Endpoint paths** for all seven export feeds, and the module names
  (`jpm`, `accounting`, `salestech`, `dispatch`).

### Secondary sources only — medium confidence, labelled [U] in the text

- **Invoice `referenceNumber` defaults to the job number**, can be edited on a pending
  invoice, and job-number seeding is a per-tenant configuration change. From ServiceTitan
  help-centre content surfaced via web search; the help pages themselves were unreachable.
  Search results also showed an example where job 12 paired with invoice 29, i.e. the two
  sequences can diverge.
- **Invoice types and payment types are tenant-configured** under Settings → Invoicing →
  Payment and Invoice Types, and tenants are advised to set up cash / credit card / check /
  ACH / financing so they export correctly. Same provenance. **No fixed list exists** — the
  one in our samples is invented.
- **Refund-as-adjustment-invoice with negative lines and a negative payment** — described in
  help-centre content via search, consistent with the spec's `adjustmentToId`.
- **Reporting API** endpoint shape (`report-category/{category}/reports/{id}/data`, a
  `parameters` object, `application/json` required) — from a ServiceTitan community forum
  thread and a third-party Python wrapper. **Not verified against a spec.**
- **UI report export offers PDF and XLSX, not CSV**, and the **General CSV integration is
  SFTP-based and provisioned by a CSM**. Help-centre content via search. This is why §2
  recommends modelling the export API rather than a "standard CSV export" — there is no
  published standard CSV.
- **Costing precision**: unit cost supports up to 10 decimal places. Help-centre content via
  search; it concerns UI display, not serialisation.

### Inferred — our modelling choice, labelled [I]

- `appointmentNumber` = `"{jobNumber}-{n}"`. Spec says only nullable string.
- Estimate `status.value` integers `1=Open, 2=Sold, 3=Dismissed`. Only the names are
  specified.
- Whether selling an estimate **rewrites its `jobId`** to the newly created install job.
  We model it that way, which is why a sold option and its dismissed siblings point at
  different jobs. The *weakness* of the linkage is certain (nullable `jobId`, no
  `estimateGroupId`); the direction is not.
- Using `recallForId` **and** `warrantyId` together on one callback job. Each is specified
  independently; combining them is our choice.
- `jobs.total` can drift from the invoice total.
- `discountTotal` is a mirror of the negative `PriceModifier` lines.
- Dismissed estimates keep `active: true`.
- Realistic ID magnitudes (job `104xxxx`, invoice `1118xxx`, item `85xxxxx`, payment
  `42041xx`, estimate `690xxx`, assignment `73102xx`). The specs only say int64.
- All price-book SKUs, codes, prices, costs, GL accounts, job types, campaigns, batch
  numbering and tag ids.
- Loading technician labour into service-task cost at $58/h × `soldHours`. The resulting
  margins (service 65%, install 43.5%, blended 46%) are industry-credible, but the
  convention varies by tenant and **many real tenants leave task cost at zero** — see §8.
- Sales-tax configuration (NC rules, per-SKU `taxable`, no customer tax on install BUs).

### Could not confirm at all — open questions

1. **Decimal places in the money strings.** Is it `"579.00"`, `"579.0000"`, or
   unpadded `"579"`? We emit 2. Worth one look at a live sandbox response, because it is
   visible in every row of three files.
2. **Whether `completedOn` is ever set on a `Canceled` job.** We leave it null.
3. **Whether a canceled job's invoice is `active: false` or `active: true` with a zero
   total.** We use the latter. The distinction changes what "deleted" means downstream.
4. **Exact `jobStatus` transition rules** — in particular whether `Hold` is terminal or
   returns to `Scheduled`, and whether `InProgress` requires a `Working` appointment.
5. **Real distribution of `appointmentCount`** for residential HVAC. Ours averages 1.4,
   which is a guess, albeit a considered one.
6. **Whether the export feed emits a row again when only a child changes** (e.g. does an
   invoice resurface when one of its items is edited?). Matters for incremental volumes.
7. **`syncStatus` value vocabulary.** It is a free string; we use `Exported` / `Pending`.
8. **Fivetran and Airbyte connector schemas**, which the brief suggested as the best
   sources, were **unreachable**. Fivetran's table list was visible in search results and
   notably showed `INVOICE_ITEM` but no standalone `JOB` or `INVOICE` table, which would be
   worth understanding before claiming anything about warehouse-landed shapes. Airbyte may
   not have a ServiceTitan source connector at all. **Neither informed this document**, so
   if a reviewer expects Fivetran-style snake_case tables, that expectation is untested
   here and is the open question behind the naming divergence in §12.

### Bottom line per entity

| Entity | Confidence | Note |
|---|---|---|
| Jobs | **High** | Full schema verified. Only id magnitudes and config tables invented. |
| Appointments | **High** | Full schema verified, including the absence of a technician. |
| Appointment assignments | **High** | Full schema verified. Added as a 7th file. |
| Invoices | **High** on schema, **medium** on `invoiceType` values | Types are tenant config. |
| Invoice items | **High** | Full schema verified. Cost *semantics* is the soft part, flagged in §8. |
| Payments | **High** on schema, **medium** on type names | Types are tenant config; `appliedTo` verified. |
| Estimates | **High** on schema, **medium** on lifecycle | No financing field (verified); `status.value` ints and the sell→job behaviour inferred. |
| Delivery mechanism | **High** for the export API, **low** for CSV/report routes | §2 explains why we model the export API and ship CSV. |
