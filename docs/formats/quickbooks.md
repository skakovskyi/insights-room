# Format spec — QuickBooks (accounting + payroll)

**Worker:** W4 (`docs/mock-data-plan.md` Wave 1)
**Files covered:** `profit_and_loss.csv`, `gl_transactions.csv`, `payroll.csv`
**Samples:** `samples/quickbooks/`
**Status:** researched; see [§9 CONFIDENCE](#9-confidence) for what is verified vs inferred.

> **Research constraint — read this first.** This sandbox has `limited` network access with
> an **empty allowed-hosts list**. Every attempt to fetch a page directly failed:
> WebFetch returned `getaddrinfo ENOTFOUND` for `developer.intuit.com`,
> `digitalasset.intuit.com` and `www.servicetitan.com`, and `curl` through the agent proxy
> returned `CONNECT tunnel failed, response 403`. **No primary document was read.**
> Everything below comes from WebSearch result summaries, which quote the sources but
> cannot be verified line-by-line against them. The two documents that would most improve
> this spec are Intuit's own *Chart of Accounts: Plumbing, Electrical, and HVAC* PDF and
> the `developer.intuit.com` Reports API reference. To get them, allow
> `digitalasset.intuit.com`, `developer.intuit.com`, `help.servicetitan.com` and
> `fivetran.com` in the session's network settings.

---

## 1. Role of QuickBooks in this stack

QuickBooks is the **financial system of record** and, in this demo, the **counterparty in
the deliberate reconciliation gap**. It plays three distinct roles, and conflating them is
the mistake the demo is built to expose:

| Role | What only QuickBooks has | Metric it enables |
|---|---|---|
| **Accrual truth** | revenue after tax, deferral, refunds and adjustments | the revenue number the owner's bank, bonding agent and CPA believe |
| **Full cost** | overhead, vehicle, insurance, admin wages, marketing — costs that never touch a job | gross margin by job line, true net margin |
| **Payroll** | wages, burden, employer taxes by employee by period | revenue per tech vs cost per tech, labour as % of revenue |

What QuickBooks **cannot** do, and why this product exists:

- It has **no job dimension**. ServiceTitan exports *summarised* journal entries by
  default, so the GL holds one line per batch per account per class. You cannot drill
  from a GL revenue line back to a job, a technician, or a lead source. (ServiceTitan's
  own help docs describe the two export formats as *Journal Entry Summary (recommended)*,
  which "exports only the necessary data points of your transactions to the general
  ledger", and *Journal Entry Detail*.)
- It has **no lead or channel dimension** at all.
- Its only cross-cutting dimension is **Class** (and optionally Location), which is
  conventionally mapped one-to-one to ServiceTitan **business units** — so you get
  `HVAC:Service` vs `HVAC:Install` and nothing finer.

That asymmetry is the whole wedge: ServiceTitan knows *which job*, QuickBooks knows
*how much it really was*, and nothing joins them.

---

## 2. Delivery mechanism

### 2.1 Option A — QuickBooks Online API (`developer.intuit.com`)

OAuth2 REST API at `/v3/company/<realmId>/...`. Two relevant shapes:

**Reports API** — `GET /v3/company/<realmId>/reports/ProfitAndLoss` with query params
including `start_date`, `end_date`, `date_macro`, `accounting_method` (`Cash`|`Accrual`),
`summarize_column_by` (`Month`|`Quarter`|`Year`|`Class`|`Customers`…). Returns JSON, not a
table:

```
{ "Header":  { "ReportName": "ProfitAndLoss", "ReportBasis": "Accrual",
               "StartPeriod": "...", "EndPeriod": "...",
               "SummarizeColumnsBy": "Month", "Currency": "USD" },
  "Columns": { "Column": [ { "ColTitle": "", "ColType": "Account" },
                           { "ColTitle": "Oct 2026", "ColType": "Money" }, ... ] },
  "Rows":    { "Row": [ { "type": "Section", "group": "Income",
                          "Header":  { "ColData": [...] },
                          "Rows":    { "Row": [ { "type": "Data",
                                                  "ColData": [ {"value":"Service Revenue - HVAC","id":"83"},
                                                               {"value":"118000.00"} ] } ] },
                          "Summary": { "ColData": [...] } } ] } }
```

The hierarchy is **recursive `Section` rows** with `Header` / `Rows` / `Summary`, and leaf
`Data` rows whose `ColData[0]` carries both the account `value` and its `id`. There must be
one `ColData` entry per declared column. **This is the one place the account hierarchy is
machine-readable** — it is structure, not whitespace.

Relevant entities for GL detail: `JournalEntry`, `Purchase`, `Bill`, `Invoice`,
`CreditMemo`, `Payment`, `Deposit`, `Account`, `Class`. Each has `Line[]` with
`DetailType`, `AccountRef`, `ClassRef`, `Amount`.

**Caveats found:** Intuit's own guidance notes the Reports API **excludes accounts with no
data and inactive accounts by default**, which changes which rows appear between periods.
Intuit has also published that the Reports API surface is being reduced — a developer blog
post states there are 29 documented report APIs and "these are the only reports that will
be supported in v2".

Payroll is **not in the accounting API**. QuickBooks Online Payroll has no comparable
public report API for third parties; payroll data arrives either as a report export or as
summarised wage journal entries in the GL.

### 2.2 Option B — report export (what contractors actually do)

The bookkeeper opens the report, clicks export, and emails a file. Specifics found:

- QBO report export is **Excel-first**. Intuit's help pages describe only an
  *Export to Excel* path for reports; CSV is documented for **lists** (Account List,
  Customer Contact List, Product/Service List) rather than reports. One QuickBooks Team
  reply states flatly that exporting the P&L to CSV "is unavailable in QBO".
- There *is* an indirect CSV route — the Excel dropdown → *Send Report to Excel* →
  "Create a comma separated values (.csv) file" — described for both Desktop and (by
  third-party guides) QBO. Several guides recommend CSV as the fallback when the XLSX
  export fails.
- **QuickBooks Desktop** has a direct CSV output, which community posts describe as
  putting "all of your account information into one column".

### 2.3 Recommendation: **report export, modelled as CSV**

Generate all three files as **CSV report exports**, with the export messiness intact.
Reasons:

1. **It matches v1's actual ingest story.** `docs/mock-data-plan.md` and
   `docs/mock-data-sources.md` both commit to file-drop ingest. A JSON Reports API payload
   would need a different reader for one source only.
2. **It matches the buyer.** At $5M the P&L arrives as an attachment from a bookkeeper or
   an outsourced CPA. Nobody at this company has an OAuth app.
3. **Payroll has no API path**, so one of the three files would be an export regardless.
   Mixing mechanisms within one source is less realistic, not more.
4. **The messiness is the product demo.** A clean API response removes exactly the problem
   our conforming layer exists to solve. The P&L export is the single best artefact in the
   whole mock data set for showing why "just connect your data" is not a solved problem.

The honest caveat to state in the spec and in the demo: **a real QBO P&L exports as XLSX,
not CSV.** We generate CSV because it is what our loader takes and what a bookkeeper
produces when asked for "a CSV". The *structure* is faithful; the container is a
simplification. Note also that the real XLSX carries **merged cells and live formulas**
reproducing the report layout, which a CSV cannot represent — another reason CSV is the
kinder choice.

### 2.4 Frequency

| File | Real-world cadence | Generate as |
|---|---|---|
| `profit_and_loss.csv` | monthly, after close (5–15 working days into the following month) | one file, 36 monthly columns + Total |
| `gl_transactions.csv` | monthly or on request; often split by year because the export is too large | one file, full 3 years, append-only |
| `payroll.csv` | every pay run — **biweekly**, 26 periods/year | one file, all periods stacked |

The close lag matters: at any run date, the **current month's P&L is incomplete and the
prior month may still be unclosed.** That is a real condition worth generating — it is
another legitimate reason today's numbers don't match ServiceTitan.

---

## 3. `profit_and_loss.csv`

### 3.1 Structure — and why it is not tabular

This is the file that is easy to get wrong. A QuickBooks P&L export is a **rendered
report, not a dataset.** Confirmed characteristics:

1. **Title rows before the header.** Guides describe the export opening with the company
   name, the report name, and the date range above the real column headers, and advise
   "removing the header rows (company name and report title) so your column headers sit on
   row 1".
2. **A blank row** between the title block and the header row, and blank rows between
   sections.
3. **An empty first header cell.** The account column has no title.
4. **Periods as columns.** `summarize_column_by=Month` over 3 years gives 36 money columns
   plus `Total`. The file is therefore **already pivoted** — account × period — and must be
   unpivoted on load.
5. **Hierarchy by indentation, not by column.** This was checked specifically: in
   QuickBooks exports, **sub-accounts are indented using formatting, not a separate
   column**. There is no `Parent Account` field and no level number. Guides recommend
   rebuilding the hierarchy with *Text to Columns* or a fill-down formula
   (`=IF(B2="", A1, B2)`), and one notes a column of "QuickBooks spacer characters" that
   must be deleted. **Nothing I found describes any built-in way to get a clean hierarchy
   field out of a QBO report export.** The only place the hierarchy is structured data is
   the Reports API JSON (§2.1).
6. **Section header rows carry no amounts.** `Income`, `Cost of Goods Sold`, `Expenses`,
   `Other Income`, `Other Expenses`.
7. **Subtotal rows interleaved with data rows.** `Total Income`,
   `Total Cost of Goods Sold`, `Total Expenses`, `Total <parent account>`. A PlanGuru
   import guide warns that rows "still mixed, or that don't have account numbers are
   parent account and total rows" and must be removed before import or they double-count.
   An Intuit community post confirms a default subtotal-per-account setting, so "you'll
   have to remove each row of totals ... after exporting it to Excel".
8. **A parent account with its own sub-accounts produces three kinds of row**: a parent row
   (usually blank amounts), the sub-account rows, and a `Total <parent>` row. **Summing the
   account column naively double-counts.** This is the single most dangerous trap in the
   file and the sample reproduces it on `6300 Vehicle Expense`.
9. **Computed rows that are not accounts at all**: `GROSS PROFIT`,
   `NET OPERATING INCOME`, `NET OTHER INCOME`, `NET INCOME`. Modern QBO renders these in
   caps; older/classic renders them title-case (`Gross Profit`). *(Caps rendering: inferred
   from QBO's modern report styling, not confirmed from a primary source.)*
10. **Blank cells, not zeros,** where an account had no activity in a period. Note also
    that QBO's P&L **omits accounts with no activity in the whole range**, so the row set
    changes between date ranges — a row's absence is not a zero.
11. **Collapsed sub-accounts inject extra blank rows.** Intuit confirms that rows with
    hidden sub-accounts are followed by a blank row and calls this "how it's currently
    designed". Other users attribute stray blanks to zero-dollar accounts.

### 3.2 Row schema

The file has no uniform row type. Classify on load:

| Row kind | Detection | Amounts | Count toward totals? |
|---|---|---|---|
| title | rows 1–3, only col 1 populated | — | no |
| blank | all cells empty | — | no |
| header | first cell empty, rest are period labels | — | no |
| section | indent 0, no amounts, label in `{Income, Cost of Goods Sold, Expenses, Other Income, Other Expenses}` | none | no |
| account leaf | indented, has amounts, label starts with 4 digits | yes | **yes** |
| parent account | indented, no amounts, label starts with 4 digits, followed by deeper-indented rows | none | no |
| subtotal | label starts with `Total ` | yes | no (derived) |
| computed | label in `{GROSS PROFIT, NET OPERATING INCOME, NET OTHER INCOME, NET INCOME}` | yes | no (derived) |

### 3.3 Columns

| Column | Type | Meaning | Example |
|---|---|---|---|
| *(unnamed, col 1)* | string | account label, **leading spaces = depth** | `   4100 Service Revenue - HVAC` |
| `Oct 2026` … | money-as-text | one per period | `"118,000.00"` |
| `Total` | money-as-text | row total across periods | `"395,000.00"` |

### 3.4 Formats and conventions

| Aspect | Convention | Notes |
|---|---|---|
| period column label | `MMM YYYY` | `Oct 2026`. Quarterly → `Oct - Dec 2026`; yearly → `2026` |
| date-range title row | `Month D - Month D, YYYY` or `Month - Month YYYY` | `October - December 2026` |
| amounts | thousands separators, 2 decimals, **quoted** | `"118,000.00"` — the comma forces quoting |
| negatives | **parentheses** | `"(3,500.00)"` |
| zero / no activity | **empty cell** | not `0.00` |
| indent unit | 3 spaces per level | depth 1 = account, depth 2 = sub-account |
| account label | `<number> <name>` when "show account numbers" is on; **name only when off** | generate numbers on — but see §8 |
| line endings | CRLF | exports originate on Windows |

### 3.5 Generation parameters

Sample is one quarter (Oct–Dec 2026) at 59 rows; the real file is the same shape with 36
monthly columns. Quarter figures, which tie exactly:

```
Total Income            1,247,800     100.0%
Total Cost of Goods Sold  816,900      65.5%
GROSS PROFIT              430,900      34.5%
Total Expenses            337,000      27.0%
NET OPERATING INCOME       93,900       7.5%
NET OTHER INCOME          (18,495)     -1.5%
NET INCOME                 75,405       6.0%
```

---

## 4. `gl_transactions.csv`

### 4.1 Which report

The right source report is **Transaction Detail by Account** with **Group by = None**.
Research consistently recommends this over the General Ledger report: for pivot-ready data
use "the Transaction Detail by Account report with grouping set to none, which gives a
flat, pivot-ready format without outlines", and set grouping to None because "grouping
creates subtotal rows that complicate pivot tables".

Alternatives and why not:
- **General Ledger report** — grouped by account with running balances and per-account
  subtotals. MindBridge's integration docs state the QBO GL export "isn't suitable for
  import ... which is why we export the Journal instead".
- **Journal report** — one row per posting line with Debit/Credit. Cleanest double-entry
  shape, but drops the Split column and is less often what a bookkeeper sends.

### 4.2 Columns

Default QBO set plus `Class`. QBO's actual label for the memo column is `Memo/Description`.

| Column | Type | Meaning | Example | Null |
|---|---|---|---|---|
| `Date` | date `MM/DD/YYYY` | posting date | `11/02/2026` | never |
| `Transaction Type` | enum | see §4.3 | `Journal Entry` | never |
| `Num` | string | document/reference number | `ST-4471`, `10447` | **often blank** — Expense and Deposit rows usually have none |
| `Name` | string | customer or vendor | `Ferguson Enterprises` | **blank on summary JEs** — this is the point |
| `Memo/Description` | string | free text | `ServiceTitan JE Summary - batch 4471 - invoiced revenue 10/26-11/01` | sometimes blank |
| `Account` | string | GL account, `<number> <name>` | `5150 Equipment Purchases` | never |
| `Class` | string | ServiceTitan business unit | `HVAC:Install` | **blank on overhead, payroll and anything entered by hand** |
| `Split` | string | offsetting account, or `-Split-` if more than one | `-Split-`, `2100 Accounts Payable` | never |
| `Amount` | money-as-text | signed posting amount | `"9,845.00"`, `"(1,850.00)"` | never |

Optional columns a bookkeeper may add instead of `Amount`: `Debit`, `Credit`, `Clr`
(cleared). A Centerbase guide recommends `Date, Account, Transaction Type, Num, Name,
Class, Memo, Debit, Credit, Cleared` and warns that **exact column names vary by
QuickBooks version** — "depending on your version of Quickbooks the column may be called
one thing or the other". Do not hard-code a single header spelling in the loader.

### 4.3 `Transaction Type` enum

Values to generate: `Journal Entry`, `Invoice`, `Bill`, `Expense`, `Check`,
`Bill Payment (Check)`, `Deposit`, `Credit Memo`, `Payment`, `Credit Card Charge`,
`Transfer`, `Sales Receipt`, `Refund`, `Vendor Credit`.

### 4.4 Quirks to generate deliberately

- **`-Split-` hides the breakdown.** A multi-account transaction shows the literal text
  `-Split-` rather than the accounts. The per-account detail is not in the file. Any attempt
  to reconstruct double entry from this report fails on exactly those rows.
- **No `Balance` column.** Research found none for this report; a community answer confirms
  QBO "doesn't have a built-in feature to directly add a Beginning Balance column to it"
  and points to the General Ledger report instead. Do not generate one.
- **No job, technician, invoice or customer key.** `Name` on a ServiceTitan summary JE is
  blank. There is **no foreign key from the GL to anything in ServiceTitan** — not even to
  an invoice number. Reconciliation runs on account + class + period + amount, which is
  why it is hard. This is a structural fact to preserve, not a gap to fill.
- **Same preamble as the P&L**: three title rows plus a blank row. Even ungrouped, the
  export still carries them.
- Keep the same money formatting as §3.4 (commas, parens, quoted).

### 4.5 Scale

A $5M contractor on summary JE export generates roughly **900–1,400 GL lines per month** —
weekly ST batches × ~8 accounts × 4 classes, plus AP bills, payroll JEs, card charges and
month-end adjustments. Over 3 years, **~35–50k rows**. Consistent with the ~250k-row total
estimate in `mock-data-sources.md`.

---

## 5. `payroll.csv`

### 5.1 Which report

QuickBooks Online Payroll report names found: **Payroll Summary**, **Payroll Summary by
Employee**, **Payroll Details**, **Employee Details**, **Total Pay**, **Total Payroll
Cost**. Intuit describes **Payroll Details** as the one that "gives you detailed info on
your employee's payroll", broken down by paycheck.

- **Payroll Summary** is **wide**: one row per employee, one column per payroll item
  (each tax, each deduction), controlled by a *Show Columns* dropdown. Column count varies
  with the company's payroll item list, so the header is not stable. Intuit notes
  "available columns and filters differ for each report".
- **Payroll Details** is **long**: one row per employee per paycheck.

**Recommendation: generate Payroll Details (long).** One row per employee per pay period
is a stable header, trivially joins to a period dimension, and is what the metric
"revenue per tech per day" needs. The wide Payroll Summary would need re-pivoting and its
header would change whenever a payroll item is added.

Note: no primary Intuit document confirming the exact column headers of Payroll Details was
reachable. The column set below is **assembled from the report's described contents plus
standard payroll register fields** — see §9.

### 5.2 Columns

| Column | Type | Meaning | Example | Null |
|---|---|---|---|---|
| `Pay Period Begin` | date `MM/DD/YYYY` | first day worked | `11/16/2026` | never |
| `Pay Period End` | date `MM/DD/YYYY` | last day worked | `11/29/2026` | never |
| `Pay Date` | date `MM/DD/YYYY` | cheque date — **5 days after period end** | `12/04/2026` | never |
| `Employee` | string | **`Last, First M.`** — see §5.4 | `Sanchez, Robert L.` | never |
| `Employee ID` | string | QuickBooks employee number | `EMP-1042` | may be blank |
| `Pay Type` | enum | `Hourly` \| `Salary` \| `Commission Only` | `Hourly` | never |
| `Regular Hours` | decimal 2dp | — | `80.00` | **blank for salaried** |
| `Overtime Hours` | decimal 2dp | — | `6.50` | blank for salaried |
| `Total Hours` | decimal 2dp | regular + overtime | `86.50` | blank for salaried |
| `Regular Pay` | money 2dp | hours × rate, or salary/26 | `3080.00` | never |
| `Overtime Pay` | money 2dp | OT hours × rate × 1.5 | `375.38` | never |
| `Commission/Bonus` | money 2dp | spiffs, install commission | `420.00` | **blank, not 0.00, when none** |
| `Gross Pay` | money 2dp | sum of the three above | `3875.38` | never |
| `Employee Taxes` | money 2dp | withheld fed + state + FICA | `846.77` | never |
| `Employee Deductions` | money 2dp | health, 401k, garnishment | `185.00` | `0.00` when none |
| `Net Pay` | money 2dp | gross − taxes − deductions | `2843.61` | never |
| `Employer Taxes` | money 2dp | FICA + FUTA + SUTA | `314.68` | never |
| `Workers Comp` | money 2dp | premium accrual, **class-rate driven** | `280.97` | never |
| `Employer Benefit Contributions` | money 2dp | health, retirement match | `310.00` | `0.00` when none |
| `Total Employer Cost` | money 2dp | gross + employer taxes + WC + benefits | `4781.03` | never |
| `Class` | string | business unit | `HVAC:Service` | **blank sometimes — deliberate** |

Note this file is **not** formatted like the report exports above: payroll register exports
come through with plain unseparated decimals. That inconsistency between two files from the
same system is itself realistic and worth preserving.

### 5.3 Rate parameters

| Parameter | Value | Basis |
|---|---|---|
| Employee tax withholding | **21.85%** of gross | blended fed + state + FICA employee share |
| Employer payroll taxes | **8.12%** of gross | 7.65% FICA + 0.6% FUTA + ~0.5–5% SUTA; sources put total employer payroll tax at **8–13%** |
| Workers comp — HVAC | **7.25%** of wages | HVAC estimates range **4–8%**, **8–12%**, **9–14%** by source; 7.25% is mid |
| Workers comp — plumbing | **6.80%** | same spread, plumbing slightly lower |
| Workers comp — admin | **0.90%** | clerical class codes are an order of magnitude lower |
| Total labour burden | **≈22–28%** of wages | sources agree on **25–40%** for trades; 25–35% is the common planning figure. Rising to 80–120% only when truck, tools and PTO are loaded in — which we keep in overhead instead |
| OT multiplier | 1.5× | |
| Pay frequency | biweekly, 26/year | |

### 5.4 The name-reconciliation problem (deliberate)

`payroll.csv` uses **`Last, First M.`**, which is how QuickBooks employee records are
conventionally keyed. ServiceTitan's `technicians.csv` uses the **display name a dispatcher
types**. Neither file carries the other's key. The intended mapping — **hand this to W2 so
`technicians.csv` agrees**:

| `payroll.csv` (QuickBooks) | `technicians.csv` (ServiceTitan) | Problem class |
|---|---|---|
| `Sanchez, Robert L.` | `Bob Sanchez` | nickname + name order |
| `Okafor, William T.` | `Will Okafor` | nickname |
| `Nguyen, Katherine A.` | `Katie Nguyen` | nickname |
| `Pruitt, Michael Darnell` | `Mike Pruitt` | nickname + middle name present |
| `Guerrero-Reyes, Jose A.` | `Joe Guerrero` | anglicised given name + dropped second surname |
| `Boudreaux, Christopher` | `Chris Boudreau` | **surname misspelled in FSM** |
| `Williams, Deshawn Jr.` | `D.J. Williams` | initials + suffix |
| `Kowalczyk, Thomas E.` | `Tom Kowalczyk` | nickname |
| `Vitale, Anthony` | `Tony Vitale` | nickname |
| `Lindqvist, Rebecca S.` | `Becky Lindquist` | nickname + **`qv` vs `qu`** |
| `Abernathy, Dwayne` | `Dwayne Abernathy` | order only — the easy case |
| `Oyelaran, Samuel K.` | `Sam Oyelaran` | nickname |
| `McAllister, Brandon` | `Brandon Mcallister` | **case difference only** |
| `Delacruz, Hector M.` | `Hector De La Cruz` | **surname spacing** |
| `Brennan, Patrick S.` | `Pat Brennan` | nickname |
| `Thibodeaux, Jeremy L.` | `Jeremy Thibodaux` | **surname misspelled in FSM** |
| `Whitfield, Sandra J.` | `Sandy Whitfield` (CSR, not a tech) | nickname |
| `Castellanos, Maria E.` | `Maria Castellanos` (CSR) | order only |
| `Ferraro, Linda` | *absent* | office manager — never in the FSM |
| `Hollis, Marcus D.` | *absent* | GM — never in the FSM |

The grade of difficulty is intentional: exact-match-after-reordering solves maybe half,
fuzzy matching gets most of the rest, and `Boudreaux/Boudreau`,
`Lindqvist/Lindquist`, `Thibodeaux/Thibodaux` and `De La Cruz/Delacruz` need a human
decision. Two rows have **no counterpart at all**, so an inner join silently drops
overhead payroll — a quiet, realistic failure mode.

### 5.5 Sample scope

`samples/quickbooks/payroll.csv` is **one pay period, 20 rows** (16 field + 4 admin),
plus a `TOTAL` row. It is a **senior-weighted excerpt** of the full ~30-person roster: the
sample's field average gross is $3,116/period, whereas the full 25-tech roster must average
**≈$2,300–2,500/period** to tie to the P&L. The generator should add ~9 apprentice and
helper rows at $19–23/hr. Generator targets:

- field `Gross Pay` across all techs ties to P&L `5200 Direct Labor` + `5700 Commissions`
  — **$374,500/quarter**, ≈$1.50M/year
- field employer taxes + WC + benefits ties to `5250 Labor Burden - Field` —
  **$97,900/quarter**
- admin gross ties to `6150` + `6160` — **$111,500/quarter**

The sample's `TOTAL` row reproduces a real export artefact: it sits **after a blank row**
and has blank period and employee-name cells, so it will be ingested as data unless
explicitly filtered.

---

## 6. Chart of accounts — residential HVAC + plumbing

### 6.1 Sources and convention

Intuit publishes a trade-specific template, *Chart of Accounts: Plumbing, Electrical, and
HVAC*, with columns `Acct #`, `Account Name`, `Tax Type`, `Tax Detail Type`.
**I could not open it** (§ research constraint). What the search excerpt exposed:

- Balance-sheet numbering: bank `100`, `101`; receivables `110`+; fixed assets `150`–`154`;
  payables `200`; credit cards `210`.
- COGS at **`500`**, with `510` Materials, `520` Labor, `530` Subcontractor Labor,
  `540` Equipment, `550` Other COGS. Expenses in the `6xx` range.

So Intuit's own template uses a **3-digit** scheme. However, the **4-digit scheme is the
far more common convention in this trade**, and is what every contractor-specific guide
found uses: `4000–4999` income (one line per service), `5000–5999` COGS (labor, materials,
equipment, disposal, permits), `6000–6999` overhead. A CPA template uses `4100` HVAC
installation, `4110` HVAC service and repair, `4200` plumbing installation, `4210`
plumbing service. ServiceTitan's own chart-of-accounts guidance advises leaving **gaps
between account numbers** so accounts can be added later.

**Recommendation: use the 4-digit scheme.** It is what the target company's bookkeeper
would have, it leaves room between numbers, and it sorts correctly as text.

### 6.2 Classification decision: field labour is COGS

Contractor Magazine's sample contractor P&L puts equipment, parts/materials, subcontracts
and commissions in COGS, **and treats labour burden as COGS too**. Its own caveat: "put
these expenses wherever you're comfortable, but be consistent."

We put **field labour and its burden in COGS**, because gross margin by job line is a
listed metric and job costing requires labour in cost. Consequence to be explicit about:
**this convention produces a ~34% gross margin, not the 45–55% figure quoted in most
HVAC blog benchmarks** — those almost always exclude field labour. Any benchmark
comparison in the demo must say which convention it uses. See §7.

Per the same source, **commissions and spiffs belong in COGS when tied to a sale**; a
salary paid regardless of sales stays in overhead. We follow that: `5700` for tech
commission, `6150`/`6160` for salaried admin.

### 6.3 Recommended chart of accounts

**Income (4000–4999)**

| # | Account | Note |
|---|---|---|
| 4100 | Service Revenue - HVAC | demand service and repair |
| 4110 | Service Revenue - Plumbing | |
| 4200 | Installation Revenue - HVAC | equipment replacement |
| 4210 | Installation Revenue - Plumbing | water heaters, repipe, sewer |
| 4300 | Maintenance Agreement Revenue | **recognised from deferral, not sales** |
| 4400 | Indoor Air Quality and Accessories | *optional, add in P5* |
| 4500 | Commercial / New Construction | tiny, exists only in QuickBooks |
| 4900 | Discounts and Refunds | **contra-revenue, always negative** |

**Cost of Goods Sold (5000–5999)**

| # | Account |
|---|---|
| 5100 | Materials and Supplies |
| 5150 | Equipment Purchases |
| 5200 | Direct Labor - Field Technicians |
| 5250 | Labor Burden - Field |
| 5300 | Subcontracted Labor |
| 5400 | Permits and Inspection Fees |
| 5500 | Equipment Rental |
| 5600 | Warranty and Callback Costs |
| 5700 | Technician Commissions and Spiffs |
| 5800 | Freight and Delivery | *optional* |
| 5900 | Disposal and Haul-Away | *optional* |

**Overhead / Expenses (6000–6999)**

| # | Account | Note |
|---|---|---|
| 6100 | Advertising and Marketing | **the account that must reconcile to Google Ads + LSA + Angi + offline** |
| 6150 | Office Salaries and Wages | CSRs, dispatch, office manager |
| 6160 | Officer Compensation | |
| 6200 | Payroll Taxes - Administrative | |
| 6250 | Employee Benefits - Administrative | *optional* |
| **6300** | **Vehicle Expense** *(parent)* | **has sub-accounts — generates the double-count trap** |
| 6310 | → Fuel | |
| 6320 | → Repairs and Maintenance | |
| 6330 | → Insurance and Registration | |
| 6400 | Insurance - General Liability | |
| 6500 | Rent - Shop and Office | |
| 6510 | Utilities | |
| 6600 | Software and Technology | ServiceTitan, QBO, CallRail |
| 6700 | Professional Fees | CPA, legal |
| 6750 | Bank and Merchant Fees | card processing |
| 6800 | Dues and Subscriptions | *optional* |
| 6850 | Training and Certification | *optional* |
| 6900 | Small Tools and Equipment | |
| 6950 | Depreciation | |

**Other (7000–8999)**

| # | Account |
|---|---|
| 7100 | Interest Income |
| 8100 | Interest Expense |

**Balance-sheet accounts needed by `gl_transactions.csv`** (they appear as `Account` or
`Split` values even though the P&L never shows them):

| # | Account | Why it matters |
|---|---|---|
| 1050 | Operating Checking | |
| 1200 | Accounts Receivable | the cash-vs-accrual timing gap lives here |
| 1250 | Unbilled Revenue | completed-not-invoiced accrual |
| 1300 | Undeposited Funds | ServiceTitan payments default here |
| 1400 | Inventory | |
| 2100 | Accounts Payable | |
| 2150 | Company Credit Card | |
| 2250 | Sales Tax Payable | **the single biggest reconciliation item** |
| **2400** | **Deferred Revenue - Maintenance Agreements** | **the membership gap** |
| 2500 | Customer Deposits | install deposits |

### 6.4 Class list

Classes map one-to-one to ServiceTitan business units; ServiceTitan's onboarding docs have
the operator enter the matching class name in a `QuickBooksClass` field on each business
unit, and sub-classes use a colon. A class missing in QuickBooks causes an export error —
which is a realistic source of a batch sitting unexported.

`HVAC:Service` · `HVAC:Install` · `Plumbing:Service` · `Plumbing:Install` · `Overhead`

Two further realistic details: class tracking requires **QBO Plus or Advanced**, and the
`Class` column is **blank on overhead, payroll and hand-entered transactions** — so any
revenue-by-class report silently excludes part of the business.

---

## 7. Financial benchmarks to generate against

Marked **[V]** verified against a named published source, **[S]** secondary/consultant
source with definitional variance, **[E]** our reasoned estimate.

### 7.1 Where the published numbers actually come from

The honest finding on benchmarks: **the coaching organisations named in the brief
(Nexstar, BDR, Service Nation) do not publish usable open benchmark reports.** What exists
is self-promotional. Nexstar claims its members show 32% higher average ticket, an 85%
booking rate and a 10.2% EBITDA margin *versus non-members* — EBITDA, not net, and
self-reported. BDR's own blog contradicts itself across posts, giving industry average net
margin as "2.5% to 5%" in one place and "under 2%" in another, against "15% to 25%" for
its coached clients. **Treat all three as marketing, not benchmarks.**

The one figure with a real citation trail is the **ACCA 2024 contractor study**, reported
second-hand as a **median net profit margin of 5.8%** with a **top quartile averaging
13.2%**. A separate reference to an ACCA study gives ~6% average net and notes flat-rate
pricers averaged ~7% vs ~4% for others. **I could not open the ACCA study itself**, so
even this is one remove from the primary.

### 7.2 Figures to generate against

| Metric | Value | Conf | Note |
|---|---|---|---|
| Net profit margin | **6.0%** | **[V]** | ACCA 2024 median 5.8%; our quarter lands 6.04%. Sits correctly between "average" and "good" |
| Net margin, top quartile | 13.2% | [V] | ACCA — the headroom the demo can point at |
| Gross margin, **labour in COGS** | **34.5%** | **[E]** | our convention (§6.2). One CFO-benchmark source reports $1M–$5M HVAC contractors averaging **24% gross margin** on a comparable basis, so 34.5% is above-average but not implausible |
| Gross margin, labour excluded | 45–55% | [S] | the figure in most blogs. **Not our basis** — state the convention whenever comparing |
| Gross margin — service/repair | **46%** | [S] | published range 50–65%; we sit below because field labour is in cost |
| Gross margin — install/replacement | **28%** | [S] | published 35–45% (one source 38–48%) on a labour-excluded basis |
| Gross margin — membership | **62%** | [E] | recognised revenue against the cost of tune-up visits only |
| Field labour as % of revenue | **28%** | [S]→[E] | benchmark is 20–25%; **we deliberately run hot** because 25 techs on $5M is $200k revenue/tech, below the $250–300k norm. This is a *planted finding*, not an error |
| Field + admin labour | 37% | [E] | benchmark 28–32%; same cause |
| Total overhead as % of revenue | **27.0%** | **[S]** | sources give 15–22%, 16%, and a 25–32% target for $1M–$5M. 27% is inside the widest band |
| Advertising as % of revenue | **5.0%** | [S] | $250k/yr, inside the persona's $150–500k. Must tie to the marketing exports |
| Labour burden on field wages | **22–28%** of wages | **[S]** | sources agree 25–40% for trades, 25–35% typical |
| Employer payroll taxes | 8.12% of gross | [V] | 7.65% FICA + 0.6% FUTA + SUTA; sources give 8–13% total |
| Workers comp, HVAC | 7.25% of wages | [S] | wide spread: 4–8% / 8–12% / 9–14% |
| Merchant fees | 1.6% of revenue | [E] | consistent with card mix at this size |
| Revenue per field tech | **$200k/yr** | [E] | follows arithmetically from $5M ÷ 25 |

### 7.3 Revenue mix

Per `persona-and-mock-business.md`, adjusted for the accounting view:

| Line | Share of QB income | Note |
|---|---|---|
| Service (HVAC + plumbing) | 45.2% | |
| Install (HVAC + plumbing) | 47.9% | |
| Maintenance agreements | 7.8% | **recognised**, not sold |
| Discounts and refunds | (0.9%) | contra |

Note the divergence from the persona doc's 15% membership share. **That is deliberate and
correct**: 15% is roughly membership's share of *FSM-reported sales*, while the P&L shows
only the *recognised* portion, which is much smaller while the book is still growing. The
discrepancy between those two numbers is itself one of the gap mechanisms (§8.2).

Seasonality: Q4 is strong for HVAC (heating) — the sample quarter runs above the annual
monthly average. Shoulder months (Apr–May, Sep–Oct) should run 15–25% below.

---

## 8. The FSM-vs-QuickBooks revenue gap

This section is the demo payload. **Every mechanism below is a real, documented reason the
two systems disagree** — none is noise. Model them explicitly so drill-down lands on a
cause rather than a rounding plug.

### 8.1 The headline number

Target for the trailing twelve months:

```
ServiceTitan invoiced total (incl. sales tax)              5,418,000
  − Sales tax collected (liability in QB, not income)       (343,000)
  − Membership cash sold but deferred to future periods      (112,000)
  − Refunds and credit memos                                 (52,000)
  − Dealer financing fees netted against revenue              (31,000)
  − Invoices in batches not yet exported at cutoff            (18,000)
  + Completed-not-invoiced work accrued in QB                  24,000
  + Revenue entered only in QuickBooks                         76,000
  + Prior-year memberships recognised this year                 38,000
QuickBooks Total Income                                    5,000,000
```

**Gap = $418,000, or 7.7% of ServiceTitan's number.** Large enough to be alarming, fully
explicable line by line. Every one of those nine lines should be reachable by drill-down.

### 8.2 The mechanisms, in order of magnitude

**1 — Sales tax inside the invoice total. ~$343k/yr (6.9% of taxable revenue).**
ServiceTitan invoice totals include sales tax; QuickBooks posts tax to
`2250 Sales Tax Payable`, never to income. Anyone comparing an FSM "total invoiced" figure
to a QuickBooks revenue figure is off by the entire tax amount before anything else
happens. **This is the most common single cause and the easiest to explain.** Worse, the
integration can export tax **as an invoice line item instead of as a tax rate**, which both
mis-states income and breaks the sales tax liability report — a documented ServiceTitan→QBO
failure mode. Guidance found: the QuickBooks sales tax method should follow the accounting
method — manual for cash basis, automated for accrual.

**2 — Deferred membership revenue. ~$112k/yr net, and much larger in-month.**
A maintenance agreement is cash now and obligation later. The documented accrual treatment:
debit cash / credit `2400 Deferred Revenue` at sale, then debit deferred / credit
`4300 Maintenance Agreement Revenue` monthly or per visit over the term. ServiceTitan
reports the sale when it happens. The direct consequence, in the words of one practitioner
source, is that booking it as revenue at sale "inflates earned revenue in the sale month
and hides the future labour obligation." This is also *structurally* invisible: ServiceTitan
documentation states that **deferred revenue does not flow through standard invoice GL
entries**, so "you cannot get accurate recognised revenue from invoices alone."
Model the asymmetry across the arc: during the P4 membership push, FSM membership revenue
runs **2–3× the QuickBooks recognised figure**; by P6 the recognition catches up and the
monthly gap narrows, while the `2400` balance grows to ~$180–240k. The membership *count*
in the FSM and the *deferred balance* in QuickBooks are maintained by two separate
mechanisms with nothing forcing them to agree — generate them slightly out of step.

**3 — Cash vs accrual basis. ±$150–400k swing at any month-end; nets to ~zero annually.**
The largest *apparent* gap and the most misleading. ServiceTitan is effectively accrual —
revenue follows the completed, invoiced job. QuickBooks at this company size is very often
run on **cash basis**, recognising on payment. With 30–40 days of AR and financed installs
settling later, the two never agree in-month even when both are right. Sources confirm:
ServiceTitan "typically reflects a more accrual-based perspective ... QuickBooks will not
reflect that revenue until the payment is collected." **Generate the P&L on accrual** (set
`ReportBasis: Accrual`) but keep a sizeable AR balance so the cash-basis version of the
same report would differ — that contrast is a strong demo beat.

**4 — Revenue entered only in QuickBooks. ~$76k/yr (1.5%).**
Commercial and new-construction work, manufacturer rebates and co-op marketing credits,
equipment scrap and copper sales, an annual boiler contract the office bills by hand. None
of it ever enters the FSM. The sample `gl_transactions.csv` contains one such row
(`Invoice 2211, Meadowbrook HOA`, memo `Entered directly in QBO - not in ServiceTitan`,
blank `Class`) — note that the blank class is what makes it vanish from
revenue-by-business-unit reporting too.

**5 — Refunds, credit memos and warranty concessions. ~$52k/yr (1.0%).**
`mock-data-sources.md` already requires negative invoices that must not count as revenue.
The gap mechanism is subtler than the sign: ServiceTitan may hold the original invoice and
a separate adjustment while QuickBooks nets to contra-revenue `4900`, and **a credit can be
applied to a different invoice in each system** — so totals can tie while invoice-level
detail does not.

**6 — Prior-period memberships recognised this year. +$38k/yr.**
The mirror of mechanism 2. Revenue appears in this year's QuickBooks P&L from cash the FSM
recorded last year. Drill-down on `4300` finds a journal entry with no job behind it at all.

**7 — Dealer financing fees. ~$31k/yr.**
Consumer financing charges a dealer fee of roughly 3–9% of ticket. Where the bookkeeper
nets it against revenue rather than expensing it, QuickBooks income is lower than FSM
revenue by that amount. (`estimates.csv` already carries a financed flag — this is what
that flag should drive.) Same shape as merchant processing: ServiceTitan books the gross
invoice while the bank deposits net, so **a deposit matched to an invoice total never
reconciles**.

**8 — Invoices in unexported or errored batches at cutoff. ~$18k at any month-end.**
A batch sitting in `Posted` or in the error queue has not reached QuickBooks. Revenue
exists in the FSM and is simply absent from the GL until someone clears it. Documented
causes include a class on a business unit that does not exist in QuickBooks, and unmapped
price book items. Episodic, $10–50k, and it **reverses the following month** — generate one
such month in the arc so a year-over-year comparison shows the whipsaw.

**9 — Completed-not-invoiced work in progress. +$24k/yr; $20–40k in-month.**
Work finished near month-end and invoiced in the following period. Three different numbers
exist: FSM *completed* revenue, FSM *invoiced* revenue, and QuickBooks income. The
bookkeeper's accrual to `1250 Unbilled Revenue` (sample row `WIP-2026-11`) closes it in
QuickBooks only.

**10 — Unmapped price book items. Structural, direction: FSM job costing reads low.**
ServiceTitan's own help documentation states that if a price book item is not mapped to an
income GL account, it will not count as completed revenue on the job invoice. This makes
the FSM's *job costing* report disagree with the FSM's *invoice* report — before
QuickBooks is even involved. Worth one planted instance: it shows the gap is not simply
"FSM high, QuickBooks low".

**11 — Customer deposits on install jobs. Timing, $30–60k outstanding.**
A deposit taken at sale is a liability in `2500 Customer Deposits` until the job completes.
The FSM may show it against the job immediately.

**12 — Batch dates straddling a period boundary.**
A batch covering 27 Nov – 3 Dec posts **entirely in one period**. Pure cutoff artefact, and
one reason a month can never be made to tie exactly. The sample's `ST-4471` memo
(`invoiced revenue 10/26-11/01`) deliberately straddles.

**13 — Edits made directly in QuickBooks never flow back.**
ServiceTitan does not pull updates from QuickBooks. The bookkeeper's reclasses and
month-end adjustments exist on one side only. The sample's `ADJ-2026-11` pair (equipment
miscoded to materials by the AP clerk) is this case: it changes gross margin by job line
with **no corresponding change in the FSM at all**.

**14 — The structural one: summarised journal entries.**
Not a number, but the reason none of the above can be resolved inside QuickBooks. With
`Journal Entry Summary` export, the GL holds one line per batch per account per class.
There is no job, invoice, technician or customer key on a revenue line. **The gap cannot be
explained from either system alone** — which is precisely the product claim.

### 8.3 Generation rules

1. Make the gap **explicable, not random.** Every dollar of the $418k traces to one of the
   mechanisms above, and each mechanism's rows exist in the generated data.
2. Keep the **sign and direction** of each mechanism stable. Sales tax and deferral always
   reduce QuickBooks relative to the FSM; QuickBooks-only revenue and recognition always
   increase it.
3. Vary the **monthly** gap between roughly **4% and 12%** of FSM revenue, with the
   composition shifting across phases: deferral-dominated in P4–P5, cutoff-dominated
   wherever the unexported batch is planted.
4. Make **one month tie almost exactly** by coincidence. Nothing destroys trust in a
   reconciliation tool faster than a constant offset that looks like a hard-coded fudge.

---

## 9. Quirks and gotchas

**Report exports**
1. **Parent + sub-account + total rows triple-represent the same money.** Summing the
   account column double-counts. `6300 Vehicle Expense` in the sample reproduces this.
2. **Hierarchy is whitespace.** Not a column, not a level number. Strip-and-count leading
   spaces, or the hierarchy is lost. Any tool that trims whitespace on ingest destroys it
   irrecoverably.
3. **Accounts with no activity vanish from the P&L.** The row set is not stable between
   date ranges. A missing row is not a zero.
4. **Blank ≠ zero**, and both occur.
5. **Negatives in parentheses**, amounts with thousands separators — so every money cell is
   quoted text, not a number. `"(3,500.00)"` parses to nothing without preprocessing.
6. **A `TOTAL` row at the bottom** of payroll exports, after a blank row, with blank keys.
7. **Column names vary by QuickBooks version and by what the bookkeeper ticked.** A
   Centerbase guide states this outright. `Memo` vs `Memo/Description`, `Amount` vs
   `Debit`/`Credit`. Match headers loosely.
8. **Account labels carry numbers only if "show account numbers" is on.** If it is off,
   `Service Revenue - HVAC` is the only key you get — and account *names* are editable, so
   they drift. Generate with numbers on, and consider one year of history where a renamed
   account shows the drift.
9. **The real file is XLSX with merged cells and live formulas.** We generate CSV; say so.
10. **The current month is incomplete and the prior month may be unclosed.** Reports pulled
    before close move afterwards. "The number changed" is sometimes correct.

**GL detail**
11. **`-Split-` destroys the breakdown.** The accounts behind a multi-line transaction are
    simply not in the file.
12. **No `Balance` column** on Transaction Detail by Account.
13. **No job / invoice / technician key on summary JEs**, and `Name` is blank on them.
14. **`Class` is blank** on overhead, payroll and hand-entered rows — so revenue-by-class
    never sums to total revenue.
15. **Sign convention is "effect on this account"**, not debit/credit. Balance-sheet lines
    in a JE pair can read as one positive and one negative for the same movement.

**Payroll**
16. **`Last, First M.` with no key in common with the FSM.** §5.4.
17. **Blank hours on salaried rows** — a `Total Hours` sum under-reports paid time.
18. **Workers comp rate is class-driven**, so burden % differs sharply between a tech and a
    CSR. A flat burden assumption mis-states cost per tech.
19. **`Commission/Bonus` blank rather than `0.00`** on most rows.
20. **Gross Pay spans two GL accounts** (`5200` wages and `5700` commissions). Payroll does
    not tie to a single P&L line.

**Cross-file**
21. **The three files use different money formatting.** P&L and GL come through with
    separators and parentheses; payroll with plain decimals. Same system, same day, two
    conventions.
22. **`6100 Advertising and Marketing` must reconcile to the marketing exports** (Google
    Ads + LSA + Angi + offline) — with a legitimate residual for agency fees and print.
    Another deliberate near-miss worth generating.

---

## 10. CONFIDENCE

### Verified — a named source states it
- QBO Reports API exists at `/v3/company/<realmId>/reports/ProfitAndLoss` with
  `summarize_column_by` and date parameters; response is `Header` / `Columns` / `Rows` with
  recursive `Section` rows carrying `Header`/`Rows`/`Summary`, leaf `Data` rows, and one
  `ColData` per declared column (Intuit "Run reports" page, via search summary).
- Reports API excludes no-data and inactive accounts by default (Intuit).
- Intuit is reducing the supported report API surface to 29 reports in v2 (Intuit developer blog).
- QBO report export is Excel-first; Intuit's help pages document CSV for **lists**, not
  reports; a QuickBooks Team reply states P&L→CSV is unavailable in QBO.
- Exported reports open with company name / report name / date range above the real header.
- **Sub-accounts are indented by formatting, not a separate column**; no built-in way to get
  a clean hierarchy field out of a QBO report export was found.
- Excel report exports contain merged cells and formulas.
- Parent and total rows are mixed into the data and double-count if imported (PlanGuru).
- QuickBooks has a default subtotal-per-account setting on the P&L (Intuit community).
- Rows with collapsed sub-accounts are followed by a blank row — "how it's currently
  designed" (Intuit).
- Transaction Detail by Account: `Date, Transaction Type, Num, Name, Memo/Description,
  Account, Split, Amount`; `-Split-` for multi-account; **no Balance column**; Group by
  None gives flat output.
- GL report column names vary by QuickBooks version (Centerbase).
- Class tracking: one QuickBooks class per ServiceTitan business unit, entered in a
  `QuickBooksClass` field; colon for sub-classes; missing class causes an export error;
  requires QBO Plus/Advanced (ServiceTitan help docs).
- ServiceTitan offers `Journal Entry Summary` (recommended) and `Journal Entry Detail`
  export formats; exports include only posting lines; payments default to Undeposited Funds
  (ServiceTitan help docs).
- **ServiceTitan: deferred revenue does not flow through standard invoice GL entries;
  recognised revenue cannot be derived from invoices alone** (ServiceTitan help doc).
- **ServiceTitan: an unmapped price book item does not count as completed revenue**
  (ServiceTitan help doc).
- FSM↔QB gap causes: cash-vs-accrual basis, sync one-directionality, batch straddling,
  stuck/errored batches, sales tax exported as a line item, merchant fees on gross vs net,
  membership deferral, credits applied to different invoices (Waterford, Fintruction,
  Profit & Grit, ServiceTitan docs — all consultant/vendor, consistent with each other).
- Deferred revenue treatment: liability at sale, recognised monthly or per visit; QBO
  recurring-transaction automation; the recurring entry does not know about cancellations.
- Intuit publishes a trade-specific COA for Plumbing/Electrical/HVAC with columns
  `Acct #, Account Name, Tax Type, Tax Detail Type`, COGS at `500` (`510` Materials,
  `520` Labor, `530` Subcontractor Labor, `540` Equipment, `550` Other), expenses `6xx`.
- 4-digit contractor convention `4000`/`5000`/`6000`; `4100` HVAC install, `4110` HVAC
  service, `4200` plumbing install, `4210` plumbing service (CPA template).
- ServiceTitan advises leaving gaps between account numbers.
- Contractor Magazine: equipment, materials, subcontracts, commissions and **labour burden**
  in COGS; commissions in COGS only when tied to a sale; be consistent.
- Employer payroll taxes 7.65% FICA + 0.6% FUTA + 0.5–5% SUTA, total 8–13%.
- Labour burden 25–40% for trades, 25–35% typical.
- ACCA 2024 (**reported second-hand**): median HVAC net margin 5.8%, top quartile 13.2%.

### Inferred — reasoned from the above, not stated anywhere
- **The whole structure of `profit_and_loss.csv`** as a concrete CSV layout. Every
  individual characteristic is sourced; the assembled artefact is our reconstruction.
- `GROSS PROFIT` / `NET OPERATING INCOME` / `NET OTHER INCOME` / `NET INCOME` **in caps**,
  and their exact position and ordering. The ordering is confirmed; the capitalisation and
  the blank-row placement are inferred from QBO's modern report styling.
- Money formatting with separators and parentheses **in the CSV**. Correct for a Desktop
  CSV export; a QBO XLSX export delivers numeric cells. Our choice, for messiness.
- 3-space indent unit. Real exports use variable whitespace and spacer characters.
- `Oct 2026` period column label format.
- **The entire `payroll.csv` column list.** No primary Intuit document on Payroll Details
  columns was reachable. Assembled from the report's described contents plus standard
  payroll register fields. `Workers Comp` and `Total Employer Cost` as discrete columns are
  **our additions** — QBO may fold them into other items. Flag before relying on this.
- The 4-digit COA above. Synthesised from the 4-digit convention plus Intuit's category
  structure. Intuit's actual template is **3-digit** and we deliberately departed from it.
- Blank `Class` on overhead/payroll/hand-entered rows; `Num` blank on Expense and Deposit.
- 900–1,400 GL lines/month and 35–50k rows over 3 years.
- All per-line gross margin splits (service 46% / install 28% / membership 62%).
- Every dollar figure in §8.1. The *mechanisms* are documented; the *magnitudes* are ours.

### Unconfirmed — could not verify, do not rely on
- **Nothing in this spec was read from a primary document.** All of it is WebSearch result
  summaries. See the banner at the top.
- Exact QBO Payroll Details column headers and their spelling.
- Whether modern QBO offers a direct CSV download for the P&L in 2026. Evidence is
  contradictory: a QuickBooks Team reply says no, third-party guides describe an Excel
  dropdown → CSV route. **Does not affect us** — we generate CSV regardless.
- Whether the Intuit HVAC COA PDF's income and COGS sections match our 4-digit
  reconstruction. The excerpt cut off before them.
- The ACCA 2024 study's own figures, definitions and sample. Everything rests on
  second-hand reporting.
- Any Nexstar / BDR / Service Nation benchmark. **No open, methodologically stated
  benchmark report from any of the three was found.** Their published figures are
  self-promotional and in BDR's case self-contradictory.
- Category-level overhead breakdowns (marketing / vehicle / rent / admin as % of revenue)
  at a $5M HVAC company. **No source found.** Our §6.3 allocation is entirely reasoned.
- Fivetran's QuickBooks connector table and column names. The ERD is interactive and was
  not reachable; searches surfaced only `item` and `vendor`. **The brief expected this to be
  the best field list and it could not be obtained.**
- Whether real P&L exports delimit sections with exactly one blank row.
- Dealer financing fee range (3–9%) — plausible and widely repeated, not verified here.

### Sources
- Intuit, "Run reports" (QBO Reports API) — developer.intuit.com/app/developer/qbo/docs/workflows/run-reports
- Intuit developer blog, "Upcoming changes to Reports APIs" — medium.com/intuitdev
- Intuit, "Export your QuickBooks Online data" — quickbooks.intuit.com/learn-support/en-us/help-article/list-management/export-reports-lists-data-quickbooks-online
- Intuit, "Chart of Accounts: Plumbing, Electrical, and HVAC" (PDF, **not opened**) — digitalasset.intuit.com
- Intuit, "Customize payroll and employee reports"; "Reports included in your QuickBooks Online subscription"
- Intuit community: printing collapsed rows; P&L report subtotals; reports export flat with no grouping; Transaction Detail by Account; export reports
- PlanGuru, "Excel Import Utility for QuickBooks users" — help.planguru.com
- Centerbase, "QuickBooks General Ledger History" — support.centerbase.com
- MindBridge, "QuickBooks Online: Export the general ledger" — support.mindbridge.ai
- Thomson Reuters, "Prepare to import data from QuickBooks to Engagement Manager"
- Clearify, "Formatting financial statements"; Coefficient, QuickBooks P&L Excel use-cases
- ServiceTitan help: "Export journal entries to QuickBooks Online/Desktop"; "Batch, post, and export transactions"; "QBO Onboarding Step 7: Create classes"; "QBD Onboarding Step 6: Classes"; "Resolve GL account discrepancies in job costing reports"; "Close your books"
- ServiceTitan, "Chart of Accounts" (Contractor Playbook ch. 12) — servicetitan.com/guides/contractor-playbook/chart-accounts
- Waterford Business Solutions, "Why Your ServiceTitan Revenue Doesn't Match Your P&L" parts 1 and 2; "Setting Up ServiceTitan Integration with QBO"
- Fintruction, "ServiceTitan Month-End Close Checklist"; "ServiceTitan Membership Deferred Revenue"
- Profit & Grit, "Why ServiceTitan and QuickBooks Don't Match"; "HVAC Maintenance Agreement Accounting: Cash Now, Cost Later"
- Books and Trucks, "ServiceTitan to QuickBooks Online export errors"
- Contractor Magazine / Contracting Business, "Financial Structure: From Novice to Expert"
- ACCA 2024 contractor study, **as reported by** stephsbooks.com, levelcfo.com, ceofinanceacademy.com
- constructioncfo.net, "HVAC Margins and Overhead: What $1M to $5M Subs Make"
- pricebookr.com, "Contractor Profit Margins by Trade"; "How to Calculate Overhead for Contractors"
- marginplug.com, "The Real Cost of an HVAC Technician: Your Labor Burden"
- Nexstar Network press release (newswire.com); BDR blog, "HVAC Industry Trends"
- Relay, "HVAC accounting setup"; Steph's Books, "HVAC bookkeeping guide" / "HVAC Profit Margins"
- bankqbo.com, "How to Record Deferred Revenue in QuickBooks"; "Record Recurring Service Contract Revenue"
- zerotax.pro, "Chart of Accounts for Contractors"; deblanccpa.com contractor COA

---

## 11. Handoffs for Wave 2

1. **To W2 (ServiceTitan entities):** adopt the `technicians.csv` display names in §5.4
   exactly. Without that, the name-reconciliation demo does not exist.
2. **To W1 (ServiceTitan work & money):** `invoices.csv` totals must **include sales tax**
   and the ST-side annual invoiced total must be **$5,418,000** against QuickBooks'
   **$5,000,000**. The nine-line waterfall in §8.1 is the contract between the two sources.
3. **To W5/W6 (marketing):** total spend across Google Ads + LSA + Angi + offline should
   land **near but not equal to** `6100 Advertising and Marketing` ($250k/yr), with the
   residual attributable to agency fees and print.
4. **Open for Wave 2:** the accounting basis of the generated P&L. This spec assumes
   **accrual** with a material AR balance. If the demo wants the cash-vs-accrual contrast
   as a live beat, the generator needs to emit both bases — a decision, not a detail.
