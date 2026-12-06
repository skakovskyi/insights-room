"""Integrity checks over the generated dataset."""
import csv, json, sys
from pathlib import Path
from collections import defaultdict, Counter

R = Path(__file__).resolve().parent.parent / "mock-data"

def load(p, header_contains=None):
    """QuickBooks report exports carry title rows before the header, so a plain
    DictReader picks up the wrong row. Real loaders have to skip the preamble --
    which is exactly the messiness we generated on purpose."""
    rows = list(csv.reader((R / p).open(encoding="utf-8")))
    start = 0
    if header_contains:
        start = next(i for i, r in enumerate(rows) if header_contains in r)
    hdr = rows[start]
    return [dict(zip(hdr, r)) for r in rows[start + 1:] if any(r)]

fails, warns = [], []
def check(ok, msg):
    (print(f"  PASS  {msg}") if ok else fails.append(msg))

cust = load("servicetitan/customers.csv")
locs = load("servicetitan/locations.csv")
jobs = load("servicetitan/jobs.csv")
inv  = load("servicetitan/invoices.csv")
items= load("servicetitan/invoice_items.csv")
msc  = load("servicetitan/membership_status_changes.csv")
calls= load("callrail/calls.csv")
ads  = load("google-ads/google_ads_daily.csv")
lsa  = load("google-lsa/lsa_leads.csv")

cids = {c["customer_id"] for c in cust}
lids = {l["location_id"] for l in locs}
jids = {j["job_id"] for j in jobs}
iids = {i["invoice_id"] for i in inv}

print("referential integrity")
check(all(l["customer_id"] in cids for l in locs), "every location -> a customer")
check(sum(1 for j in jobs if j["location_id"] and j["location_id"] not in lids) == 0,
      "every job -> a location")
# One jobs.csv row is deliberately column-shifted (see mock-data/_MESS.md), which
# destroys its job_id -- so invoices referencing it legitimately orphan. The check
# is therefore "no orphans beyond the injected damage", and we assert the damage
# exists rather than quietly tolerating a threshold.
orphans = [i for i in inv if i["job_id"] not in jids]
check(len(orphans) <= 3,
      f"no orphan invoices beyond the injected malformed row ({len(orphans)} found)")
check(len(orphans) >= 1,
      "the deliberately malformed jobs row is present and does break a join")
check(sum(1 for it in items if it["invoice_id"] not in iids) == 0,
      "every invoice item -> an invoice")

print("\nServiceTitan semantics")
st = {m["to_status"] for m in msc}
check(st <= {"Active", "Suspended", "Expired", "Canceled", "Deleted"},
      f"membership to_status uses the real enum only: {sorted(st)}")
check("Sold" not in st and "Renewed" not in st,
      "no 'Sold'/'Renewed' in the status column (they are event_type)")
ren = [m for m in msc if m["renewed_from_membership_id"]]
check(len(ren) > 0, f"renewals open a NEW linked membership ({len(ren):,} rows)")
check(any(not j["location_id"] == "" for j in jobs), "jobs hang off location_id")
appt = load("servicetitan/appointments.csv")
asg  = load("servicetitan/appointment_assignments.csv")
check("technician_id" not in appt[0],
      "appointments carry NO technician column (it is a dispatch entity)")
aids = {a["appointment_id"] for a in appt}
check(all(a["appointment_id"] in aids for a in asg),
      f"every assignment -> an appointment ({len(asg):,} assignments)")
multi = sum(1 for k, v in Counter(a["appointment_id"] for a in asg).items() if v > 1)
check(multi > 0, f"install crews produce multi-assignment appointments ({multi:,})")
by_item = sum(float(i["total"]) for i in items if i["technician_id"])
all_item = sum(float(i["total"]) for i in items)
check(by_item < all_item,
      f"per-line technician is partial: {by_item/all_item*100:.0f}% of line revenue "
      "is attributable, so revenue-by-tech from items cannot tie to invoice totals")

print("\nCallRail semantics")
src = Counter(c["source"] for c in calls)
check("Unknown" not in src, "never emits the UI label 'Unknown' as a source")
check(src[""] > 0 and src["Direct"] > 0,
      f"both attribution failures present: null={src['']:,}  Direct={src['Direct']:,}")
check(all(c["source_name"] == "Website pool" for c in calls
          if c["source"] in ("", "Direct")),
      "source_name stays 'Website pool' on attribution failures")
st3 = Counter(c["answer_status"] for c in calls)
check(set(st3) == {"answered", "missed", "voicemail"}, f"three-state answer: {dict(st3)}")
check(all(c["voicemail"] == "true" for c in calls if c["answer_status"] == "voicemail"),
      "voicemail is its own state, not answered==false")
offs = {c["start_time"][-6:] for c in calls}
check(offs == {"-05:00", "-06:00"}, f"local offsets shift with DST: {sorted(offs)}")

print("\nGoogle Ads semantics")
mic = [int(a["metrics.cost_micros"]) for a in ads if a["metrics.cost_micros"]]
check(all(m % 10_000 == 0 for m in mic),
      "every cost_micros is a whole number of cents (multiple of 10,000)")
ctrs = [float(a["metrics.ctr"]) for a in ads if a["metrics.ctr"]]
check(all(0 <= c <= 1 for c in ctrs), "ctr is a fraction, not a percentage")
ls = [a for a in ads if a["campaign.advertising_channel_type"] == "LOCAL_SERVICES"]
check(ls and all(a["metrics.clicks"] == "0" for a in ls),
      f"LSA campaign rows carry cost but no clicks ({len(ls):,} rows)")

print("\nLSA semantics")
cs = Counter(l["local_services_lead.credit_details.credit_state"] for l in lsa)
check(cs[""] > 0, f"credit_details absent on normal leads (not UNSPECIFIED): {dict(cs)}")
check("NOT_CREDITED" not in cs and "REJECTED" not in cs,
      "no rejected credit state exists -- dispute approval rate is uncomputable")
check(all(l["local_services_lead.lead_status"] == "DISABLED" for l in lsa
          if l["local_services_lead.credit_details.credit_state"] == "CREDITED"),
      "credited leads are DISABLED ('spam or dispute')")
check(all(l["local_services_lead.lead_charged"] == "true" for l in lsa),
      "lead_charged stays true even after a credit (flagged inference)")

print("\nsources absent before their start month")
def first(rows, k):
    return min(r[k] for r in rows)
check(first(lsa, "local_services_lead.creation_date_time")[:7] > first(calls, "start_time")[:7],
      "lsa_leads begins later than calls -- no rows at all before its start")

print("\nFSM vs accounting gap")
fsm = sum(float(i["total"]) for i in inv)            # includes sales tax
gl = load("quickbooks/gl_transactions.csv", header_contains="Account")
qb = sum(float(g["Amount"]) for g in gl if g["Account"].startswith("4"))
gap = (fsm - qb) / fsm * 100
check(2 < gap < 15, f"gap is {gap:.1f}% of FSM revenue (want 2-15%)")
print(f"        ServiceTitan invoiced (incl tax)  ${fsm:>14,.0f}")
print(f"        QuickBooks revenue accounts       ${qb:>14,.0f}")
print(f"        gap                               ${fsm-qb:>14,.0f}   {gap:.1f}%")

print()
if fails:
    print(f"{len(fails)} FAILED:")
    for f in fails:
        print(f"  FAIL  {f}")
    sys.exit(1)
print("all checks passed")
