# Mock data generator

Implements `docs/mock-scenario-detailed.md`.

```
config.py   phase parameters, seasonality, reference data, event definitions
world.py    causal day-by-day simulation -> canonical records
writers/    format adapters (canonical -> each source's real file format)
```

Run: `python3 main.py` (writes to `mock-data/`).

## Design

Leads are driven by channel spend and cost-per-lead; bookings are capped by
technician capacity; **revenue is an outcome, not an input**. That is what makes the
P2 capacity crunch emerge rather than being asserted. `target_runrate` per phase is
a calibration target, and the arc currently lands within ±8% of it at every phase.

Seeded RNG and run-date-relative span, so output is reproducible for a rehearsed
demo but never looks stale.

## Calibration log

Issues found and fixed while getting the arc to track target — recorded because each
was a modelling error, not a tuning knob:

| Symptom | Cause | Fix |
|---|---|---|
| Revenue 50% over target, tickets ~$975 | line items priced from a book list that summed well above the target average ticket | distribute a target ticket across chosen items in proportion to book price |
| Volumes far too low | all demand driven by ad spend | added a non-paid demand model — repeat customers, organic, word of mouth, membership visits. Established shops get most service work from the existing base |
| P5/P6 25% short | gap math counted marketplace leads as booking like any other, starving the fill | one `_lead_book_rate()` used by both the gap math and the per-lead decision |
| First months thin | no pre-existing customer base, so repeat demand started at zero | seed ~2,200 customers and 180 agreements with pre-span history |
| Membership revenue missing | agreements posted to GL only, never invoiced | invoice at point of sale (FSM) *and* defer in GL (QuickBooks) — which is also the revenue-gap story |
| Mix unreachable | 15–18% membership share implied a ~40% attach rate | membership is the agreement fee only: 2–7% of revenue |
| P1 25% short | founding crew dated to span start, so every veteran was treated as a ramping new hire | staff present at span open get pre-span hire dates |

## Validation

`python3 validate.py` — 24 checks over the generated dataset: referential integrity,
and the source-specific semantics the format research turned up. Notably it asserts
the things that would mark the data as fake to someone who knows these systems:

- membership `to_status` uses only the real enum (`Active|Suspended|Expired|Canceled|Deleted`) — `Sold` and `Renewed` are event types, not statuses
- a renewal opens a **new linked** membership rather than extending the old one
- jobs hang off `location_id`, not `customer_id`
- CallRail never emits the UI label `Unknown`; both real attribution failures appear (`null` and `Direct`), and `source_name` stays `Website pool` on both
- answer status is three-state; voicemail is not `answered == false`
- call timestamps carry company-local offsets that shift with DST
- every `cost_micros` is a whole number of cents (a multiple of 10,000); rates are fractions, not percents
- the LSA campaign appears in the Ads file with cost but **no clicks**
- `credit_details` is absent on normal leads, and no rejected state exists — so a dispute approval rate is genuinely uncomputable from this data
- purchased-lead sources have **no rows at all** before their start month

The validator itself has to skip the QuickBooks report preamble to read the GL, which
is the generated messiness doing its job.
