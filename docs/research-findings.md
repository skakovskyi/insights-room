# Research findings that change the plan

From the Wave 1 format research. This file records only what **changes a decision** —
the field-level detail lives in `docs/formats/`.

> **Research limitation, applies to everything below.** `WebFetch` is blocked in this
> session (the environment allows no outbound hosts), so every worker had to rely on
> `WebSearch` result summaries. **No primary document was read directly.** The
> summaries did quote vendor documentation substantively, so the core is sound, but
> field lists are reconstructions. Allowing `developer.intuit.com`,
> `apidocs.callrail.com`, `support.callrail.com`, `help.servicetitan.com` and
> `developers.thumbtack.com` would materially improve them.

---

## 1. A planned demo beat does not survive arithmetic

**E5 as written is wrong.** The scenario had marketplace leads as the villain —
cheap per lead, bad per booked job. The research kills it:

| Channel | CPL | Close rate | Cost per booked job |
|---|---|---|---|
| Marketplace (Angi) | ~$46 net of credits | ~11% | **~$420** |
| Paid search | ~$84–120 | ~20% | **~$420–600** |
| LSA | ~$71 | 25–35% | **~$203–284** |

Marketplace CPL ($25–90) is far *cheaper* than paid search CPL ($104–183 published),
so on cost per booked job **marketplace ties paid search and LSA wins outright.** If
cost per booked job is the headline chart, the villain never appears.

**What not to do:** lower the marketplace close rate until the pitch works. The
researched band is 6–20% and the direction (shared leads close at roughly half of
paid search, because the lead goes to 3–5 contractors) is multiply attested. Fitting
data to a sales argument is the one thing a provenance product cannot afford to do.

**Replacement — E5 becomes two findings, both better sourced:**

- **E5a — LSA is underfunded relative to its efficiency.** The actionable insight is
  budget reallocation, and it's supportable: LSA's 25–35% close rate is published.
  "You cannot see this today, and when you can, you move money" is a strong beat.
- **E5b — a third of purchased leads were never contacted.** Contractors reach only
  **30–50%** of leads they pay for, and the dominant failure modes
  (never answered, customer hired someone else) are **not creditable**. This is a
  *process* finding rather than a channel finding, it's independently attested, and
  it's more actionable than either.

Also learned, and worth modelling: "close rate on leads reached" (~24%) and "on leads
purchased" (~11%) are different numbers and most published sources don't say which
they mean. That ambiguity is itself demonstrable.

**Weakest link, flagged:** "marketplace leads skew to price shoppers / lower ticket"
is essentially unsourced — searched for specifically and not found, with a neutral
counter-argument that Angi prices leads *by job size*. Model any ticket skew modestly
(10–20%) and never present it as researched.

## 2. Two structural gifts for the pitch

**ServiceTitan's default GL export is summarised.** Its `Journal Entry Summary` mode
posts one line per batch per account per class — **no job, invoice, technician or
customer key on a revenue line, and `Name` blank.** So the FSM-versus-accounting gap
is not merely hard to explain inside their existing tools; it is *structurally
impossible* to explain there. That is the product claim, documented from the vendor's
own help material rather than asserted by us.

**CallRail retains only 25 months.** Three years of call history cannot exist in
CallRail at all — it requires account-level exports into something you own. A real,
demonstrable reason to own a warehouse, and it arrives unprompted from their own
product limits.

## 3. Attribution is reconstructive — confirmed, and worse than assumed

No foreign key between CallRail and ServiceTitan, as expected. The native integration
is a **one-way push into ServiceTitan** (`ExternalCallAttributions`), carrying
last-touch web-session data only; nothing documented comes back — no job id, no
booked flag, no revenue.

The new part: **even inside ServiceTitan the link isn't automatic.**

- `ConvertLead` is explicit and **does not fire when a job is booked from the call** —
  a synced call can sit beside a booked job with nothing joining them
- attribution runs on DNIS and breaks **silently** if a number isn't linked in both
  Settings→Phones and Settings→Operations→Campaigns
- an unmatched call **creates a new contact**, so duplicate customers are a built-in
  failure mode rather than sloppiness
- ServiceTitan's own dynamic number insertion **conflicts** with third-party DNI

So the join must be phone number + time window, deliberately imperfect, with a ragged
conversion lag (~70% same day, ~15% 1–7d, ~10% 8–45d, ~5% 46–180d). That lag
distribution matters: a fixed 24-hour join window systematically under-reports
high-ticket replacement work, which is a finding in itself.

## 4. Schema corrections to apply

| Correction | Why it matters |
|---|---|
| **`source` is `null` (no session) or `"Direct"` (session, origin unknown) — never `"Unknown"`** | "Unknown Source" is a UI label, not a stored value. Two distinct failure modes that must not be collapsed |
| `source_name` stays populated as `"Website pool"` even when `source` is null | anyone who falls back to `source_name` files a third of their calls under "Website pool" |
| Answer status is **three-state** (`answered` / `missed` / `voicemail`), not boolean | voicemail must not be derived from `answered == false` |
| There is **no first-class booked field** — it's a manually applied tag | so ~10–20% of genuinely booked calls lack the tag. That inconsistency is a selling point, not noise |
| CallRail timestamps are ISO-8601 **with offset in company-local time**, while `milestones` are UTC | mixed conventions inside one payload, and the offset moves with DST |
| QuickBooks P&L hierarchy is **indentation only** — no parent column, no level | the only structured form is the Reports API JSON. Explains why their bookkeeper's export is unusable as data |
| QBO does not export P&L to CSV (Excel only; Desktop does CSV) | we generate CSV anyway for file-drop realism, but the doc says so rather than implying fidelity |

## 5. Benchmark reality — correcting my earlier advice

I suggested Nexstar, BDR and Service Nation as good benchmark sources. **They aren't.**
Nexstar's figures are self-reported and versus non-members (and are EBITDA, not net);
BDR's blog contradicts itself (industry net margin "2.5–5%" in one post, "under 2%" in
another, against "15–25%" for its clients). Treat all three as marketing.

The only figure with a citation trail: **ACCA 2024 — median net margin 5.8%, top
quartile 13.2%.** Everything else in the financial model is reasoned estimate, and
should be labelled as such wherever it reaches a prospect.

**Gross margin convention matters.** Putting field labour in COGS — required to get
gross margin by job line — lands gross margin at **34.5%**, not the 45–55% in HVAC
blogs, which exclude field labour. State the convention explicitly or any benchmark
comparison in the demo will be wrong.

## 6. The FSM-versus-accounting gap, as a contract between sources

Researched mechanisms with magnitudes, totalling a **7.7% gap** on ~$5.4M FSM
revenue. This is now the contract the two generators must honour:

```
ServiceTitan invoiced total (incl. sales tax)     5,418,000
 - Sales tax collected                             (343,000)   largest, 6.9%
 - Membership cash sold but deferred                (112,000)
 - Refunds and credit memos                          (52,000)
 - Dealer financing fees netted                      (31,000)
 - Invoices in batches unexported at cutoff          (18,000)
 + Completed-not-invoiced WIP accrued                  24,000
 + Revenue entered only in QuickBooks                  76,000
 + Prior-year memberships recognised this year         38,000
QuickBooks Total Income                           5,000,000
```

Two generation rules worth keeping: the monthly gap should vary **4–12%** with its
composition shifting by phase, and **one month should tie almost exactly by
coincidence** — a constant offset reads as a hard-coded fudge.

Direction is not always FSM-high: an unmapped price-book item makes FSM job costing
read *low*. Worth one planted instance so the gap doesn't look like a single bias.

## 7. Housekeeping

- **Metro standardised on Nashville, TN**, which the generator already uses. Workers
  independently chose Columbus OH and Raleigh–Durham NC; their sample files will be
  reconciled.
- **Revenue per tech is ~$200k** against a $250–300k norm. Keep it — it's a planted
  finding, not an error, and the generator already produces it.
- Payroll uses `Last, First M.` with no shared key to the technician list, including
  four cases where the FSM spelling is simply **wrong**. Two payroll rows (GM, office
  manager) have no FSM counterpart, so an inner join silently drops overhead payroll.
