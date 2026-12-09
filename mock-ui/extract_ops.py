"""Build the data-operations side of the prototype: what is expected, what arrived,
the raw rows, and the clean models built on them.

mock-data/ is one snapshot per file, so it has no delivery history. This script
gives it one: an onboarding backfill followed by scheduled arrivals, with every row
count taken from the real files (rows are assigned to the arrival that would have
carried them). The incidents are the ones the dataset already contains -- the two
malformed job rows, the re-sent calls file, the offline sheet with no November row --
plus a handful of transport failures that leave no trace in a snapshot.

Models are computed for real over the full files; only a recent slice of rows ships.
"""
import csv, json, re, hashlib, random, statistics
from pathlib import Path
from collections import defaultdict, Counter
from datetime import date, datetime, timedelta

R = Path(__file__).resolve().parent.parent / "mock-data"
OUT = Path(__file__).resolve().parent / "ops.json"
NOW = datetime(2026, 12, 5, 9, 12)          # the morning after the dataset ends
ONB = date(2026, 9, 8)                      # onboarding day: the backfill lands
RAW_N, MODEL_N = 110, 110                   # rows shipped per dataset / model
rnd = random.Random(11)

def read(p):
    return list(csv.reader((R / p).open(encoding="utf-8", newline="")))
def pd(s):
    try: return date.fromisoformat((s or "")[:10])
    except Exception: return None
def fl(v, d=0.0):
    try: return float(v)
    except Exception: return d
def dt(d, hm, jitter=0):
    h, m = map(int, hm.split(":"))
    return datetime(d.year, d.month, d.day, h, m) + timedelta(minutes=jitter)
iso = lambda x: x.strftime("%Y-%m-%dT%H:%M") if isinstance(x, datetime) else x.isoformat()

PEOPLE = {
    "gm": "Marguerite Olanrewaju", "om": "Deborah Castellanos",
    "bk": "Priya Nair", "ops": "Insights Room support", "sys": "Scheduled sync",
}

# ------------------------------------------------------------------ sources
SRC = [
 dict(id="st", name="ServiceTitan", how="api", cadence="Every night", due="02:00", grace_h=2,
      owner="gm", covers="Everything changed since the previous sync",
      conn="ServiceTitan API v2, tenant 8841207", inc="modifiedOn", fmt="JSON, paged",
      fail="Retry 3 times, then wait for the next night. The next sync reaches back to the last success."),
 dict(id="cr", name="CallRail", how="api", cadence="Every night", due="01:30", grace_h=2,
      owner="gm", covers="Calls and form submissions since the previous sync",
      conn="CallRail API v3, account 443-118-902", inc="start_time", fmt="JSON, paged",
      fail="Retry 3 times, then wait for the next night."),
 dict(id="ga", name="Google Ads", how="api", cadence="Every morning", due="05:00", grace_h=2,
      owner="om", covers="Yesterday, one row per campaign",
      conn="Google Ads API, customer 512-880-4471", inc="segments.date", fmt="GAQL report",
      fail="Retry, then alert the owner. Access is granted by a person and can expire."),
 dict(id="lsa", name="Local Services Ads", how="api", cadence="Every morning", due="05:10", grace_h=2,
      owner="om", covers="Leads created yesterday",
      conn="Google Ads API, local_services_lead", inc="creation_date_time", fmt="GAQL report",
      fail="Retry, then alert the owner."),
 dict(id="qb", name="QuickBooks ledger", how="api", cadence="Every night", due="03:00", grace_h=2,
      owner="bk", covers="Journal lines posted since the previous sync",
      conn="QuickBooks Online API, realm 9130 3518", inc="MetaData.LastUpdatedTime", fmt="JSON",
      fail="Retry 3 times, then wait for the next night."),
 dict(id="pay", name="Payroll", how="sftp", cadence="Every second Monday", due="08:00", grace_h=24,
      owner="bk", covers="The pay period that ended the previous Thursday",
      conn="sftp://drop.insightsroom.example/ridgeline/payroll/", inc="Pay Period End",
      fmt="CSV, pattern payroll_register_*.csv",
      fail="Poll hourly for a day, then tell the owner the file is missing."),
 dict(id="angi", name="Angi leads", how="bot", cadence="Every Monday", due="12:00", grace_h=12,
      owner="om", covers="Leads from the previous Monday to Sunday",
      conn="Forwarded to ridgeline@in.insightsroom.example", inc="date",
      fmt="CSV attachment from the Angi pro portal",
      fail="The inbox bot reminds the owner at the deadline and again the next morning."),
 dict(id="pl", name="QuickBooks P&L", how="upload", cadence="Monthly, by the 15th", due="17:00", grace_h=0,
      owner="bk", covers="The whole report, restated, after the prior month is closed",
      conn="Uploaded in this screen", inc="none: every upload replaces the last",
      fmt="Excel export of the Profit and Loss report",
      fail="Remind the owner on the 15th and every third day after."),
 dict(id="off", name="Offline spend sheet", how="sheet", cadence="Monthly, by the 3rd", due="17:00", grace_h=0,
      owner="om", covers="A row per campaign for the prior month",
      conn="Google Sheet 'Ridgeline offline marketing', tab Spend", inc="none: the sheet is read whole",
      fmt="Sheet range A:E",
      fail="Remind the owner on the 3rd. A month with no row is reported as missing, never as zero."),
]
SRCI = {s["id"]: s for s in SRC}
HOW = {"api": "API sync", "sftp": "SFTP drop", "bot": "Email to inbox bot",
       "upload": "Manual upload", "sheet": "Google Sheet"}

# ------------------------------------------------------------------ datasets
# id, source, file, key, time field, binding, grain, header marker
DS = [
 ("servicetitan.jobs", "st", "servicetitan/jobs.csv", "id", "createdOn", "event", "day"),
 ("servicetitan.appointments", "st", "servicetitan/appointments.csv", "id", "start", "event", "minute"),
 ("servicetitan.appointment_assignments", "st", "servicetitan/appointment_assignments.csv", "id", "assignedOn", "event", "minute"),
 ("servicetitan.estimates", "st", "servicetitan/estimates.csv", "id", "createdOn", "event", "day"),
 ("servicetitan.invoices", "st", "servicetitan/invoices.csv", "id", "invoiceDate", "event", "day"),
 ("servicetitan.invoice_items", "st", "servicetitan/invoice_items.csv", "id", "invoice date, via invoiceId", "event", "day"),
 ("servicetitan.payments", "st", "servicetitan/payments.csv", "id", "paidOn", "event", "day"),
 ("servicetitan.payment_applications", "st", "servicetitan/payment_applications.csv", "paymentId + invoiceId", "appliedOn", "event", "day"),
 ("servicetitan.timesheets", "st", "servicetitan/timesheets.csv", "id", "date", "event", "day"),
 ("servicetitan.membership_status_changes", "st", "servicetitan/membership_status_changes.csv", "id", "statusChangeAsOf", "event", "day"),
 ("servicetitan.vendor_bills", "st", "servicetitan/vendor_bills.csv", "id", "billDate", "event", "day"),
 ("servicetitan.customers", "st", "servicetitan/customers.csv", "id", "createdOn", "state", "day"),
 ("servicetitan.customer_contacts", "st", "servicetitan/customer_contacts.csv", "id", "customer createdOn", "state", "day"),
 ("servicetitan.locations", "st", "servicetitan/locations.csv", "id", "customer createdOn", "state", "day"),
 ("servicetitan.equipment", "st", "servicetitan/equipment.csv", "id", "customer createdOn", "state", "day"),
 ("servicetitan.technicians", "st", "servicetitan/technicians.csv", "id", "hireDate", "state", "day"),
 ("servicetitan.job_types", "st", "servicetitan/job_types.csv", "id", "none: reference list", "state", "day"),
 ("callrail.calls", "cr", "callrail/calls.csv", "id", "start_time", "event", "second"),
 ("callrail.form_submissions", "cr", "callrail/form_submissions.csv", "form_submission_id", "submitted_at", "event", "second"),
 ("google_ads.campaign_daily", "ga", "google-ads/google_ads_daily.csv", "segments.date + campaign.name", "segments.date", "event", "day"),
 ("google_lsa.leads", "lsa", "google-lsa/lsa_leads.csv", "local_services_lead.id", "local_services_lead.creation_date_time", "event", "second"),
 ("angi.leads", "angi", "marketplace/marketplace_leads.csv", "lead_id", "date", "event", "day"),
 ("offline.spend", "off", "offline-spend/offline_spend.csv", "sheet row", "Month", "event", "month"),
 ("quickbooks.gl_transactions", "qb", "quickbooks/gl_transactions.csv", "Num", "Date", "event", "day"),
 ("quickbooks.payroll", "pay", "quickbooks/payroll.csv", "Employee + Pay Period End", "Pay Period End", "event", "pay period"),
 ("quickbooks.profit_and_loss", "pl", "quickbooks/profit_and_loss.csv", "account + period", "period", "state", "month"),
]
DSI = {d[0]: i for i, d in enumerate(DS)}

# ---- load every file as (header, rows, source line numbers) -----------------
raw = {}
rejected = defaultdict(list)       # dataset -> [{line, text, reason}]
for (did, src, f, key, tf, bind, grain) in DS:
    rows = read(f)
    if did == "quickbooks.gl_transactions":
        s = next(i for i, r in enumerate(rows) if "Account" in r)
        hdr, body = rows[s], [(i + 1, r) for i, r in enumerate(rows) if i > s and any(r)]
    elif did == "quickbooks.profit_and_loss":
        continue
    else:
        hdr, body = rows[0], [(i + 1, r) for i, r in enumerate(rows) if i > 0 and any(r)]
    raw[did] = dict(h=hdr, rows=body)

# the two rows the contract refuses (planted by the generator, found here by rule)
h = raw["servicetitan.jobs"]["h"]; good = []
for ln, r in raw["servicetitan.jobs"]["rows"]:
    why = None
    if not re.fullmatch(r"\d+", r[0]) or not re.fullmatch(r"\d{6}", r[1]):
        why = "Columns are shifted one to the left: jobNumber is where id should be, and the row ends with an empty field. No key can be read."
    elif any(c and not pd(c) for c in (r[7], r[8], r[9])):
        bad = next(c for c in (r[7], r[8], r[9]) if c and not pd(c))
        why = f"scheduledDate is '{bad}', which is not a date. The row cannot be placed in time."
    if why: rejected["servicetitan.jobs"].append(dict(line=ln, text=",".join(r), why=why))
    else: good.append((ln, r))
raw["servicetitan.jobs"]["rows"] = good

# P&L: indentation-only hierarchy, wide by month -> one row per account x period
plrows = read("quickbooks/profit_and_loss.csv")
ps = next(i for i, r in enumerate(plrows) if r and r[0] == "" and len(r) > 5)
months = plrows[ps][1:]
def pmonth(lbl):
    try: return datetime.strptime(lbl, "%b %Y").date()
    except Exception: return None
PL_CUT = date(2026, 10, 1)                  # the latest upload is the October close
pl_long, section = [], ""
for i, r in enumerate(plrows[ps + 1:], ps + 2):
    if not r or not r[0].strip(): continue
    name = r[0]
    if not name.startswith(" ") and all(not c for c in r[1:]): section = name.strip(); continue
    lvl = "account" if name.startswith(" ") else "total"
    for m, v in zip(months, r[1:]):
        md = pmonth(m)
        if v and md: pl_long.append((i, [name.strip(), section if lvl == "account" else "", lvl, md.isoformat()[:7], v]))
raw["quickbooks.profit_and_loss"] = dict(h=["account", "section", "level", "period", "amount"], rows=pl_long)

def col(did, name): return raw[did]["h"].index(name)
def recs(did):
    hh = raw[did]["h"]
    return [dict(zip(hh, r)) for _, r in raw[did]["rows"]]

cust = recs("servicetitan.customers")
cust_day = {c["id"]: pd(c["createdOn"]) for c in cust}
loc = recs("servicetitan.locations"); loc_cust = {l["id"]: l["customerId"] for l in loc}
inv = recs("servicetitan.invoices"); inv_day = {i["id"]: pd(i["invoiceDate"]) for i in inv}
MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
def sheet_month(s):
    d = pd(s)
    if d: return d
    m = re.fullmatch(r"([A-Za-z]{3}) (\d{4})", s.strip())
    return date(int(m.group(2)), MON[m.group(1)], 1) if m else None

def day_fn(did):
    H = raw[did]["h"]; ix = lambda n: H.index(n)
    simple = {"servicetitan.jobs": "createdOn", "servicetitan.appointments": "start",
      "servicetitan.appointment_assignments": "assignedOn", "servicetitan.estimates": "createdOn",
      "servicetitan.invoices": "invoiceDate", "servicetitan.payments": "paidOn",
      "servicetitan.payment_applications": "appliedOn", "servicetitan.timesheets": "date",
      "servicetitan.membership_status_changes": "statusChangeAsOf", "servicetitan.vendor_bills": "billDate",
      "servicetitan.customers": "createdOn", "servicetitan.technicians": "hireDate",
      "callrail.calls": "start_time", "callrail.form_submissions": "submitted_at",
      "google_ads.campaign_daily": "segments.date",
      "google_lsa.leads": "local_services_lead.creation_date_time", "angi.leads": "date",
      "quickbooks.gl_transactions": "Date", "quickbooks.payroll": "Pay Period End"}
    if did in simple:
        i = ix(simple[did]); return lambda r: pd(r[i])
    if did == "servicetitan.invoice_items":
        i = ix("invoiceId"); return lambda r: inv_day.get(r[i])
    if did in ("servicetitan.customer_contacts", "servicetitan.locations"):
        i = ix("customerId"); return lambda r: cust_day.get(r[i])
    if did == "servicetitan.equipment":
        i = ix("locationId"); return lambda r: cust_day.get(loc_cust.get(r[i]))
    if did == "offline.spend":
        return lambda r: sheet_month(r[0])
    if did == "quickbooks.profit_and_loss":
        return lambda r: date.fromisoformat(r[3] + "-01")
    return lambda r: None

def key_fn(did):
    H = raw[did]["h"]
    if did == "servicetitan.payment_applications": return lambda ln, r: r[0] + "/" + r[1]
    if did == "google_ads.campaign_daily": return lambda ln, r: r[0] + " " + r[1]
    if did == "offline.spend": return lambda ln, r: "row " + str(ln)
    if did == "quickbooks.gl_transactions": i = H.index("Num"); return lambda ln, r: r[i]
    if did == "quickbooks.payroll": return lambda ln, r: r[0] + " " + r[2]
    if did == "quickbooks.profit_and_loss": return lambda ln, r: r[0] + " " + r[3]
    return lambda ln, r: r[0]

# ------------------------------------------------------------------ run calendar
def days(a, b):
    while a <= b:
        yield a; a += timedelta(days=1)

FAILED = {"st": {date(2026, 10, 21): "ServiceTitan returned 503 Service Unavailable on /jpm/v2/jobs. Retried 3 times over 40 minutes, then stopped."},
          "ga": {date(2026, 11, 3): "Google rejected the refresh token: access was revoked when the account password changed. Someone with access has to sign in again.",
                 date(2026, 11, 4): "Still not authorised. The owner was emailed at 05:00 and again at 13:00."}}
LATE_AT = {("st", date(2026, 11, 27)): ("05:47", "ServiceTitan was in a maintenance window until 05:30. The sync waited and ran when it lifted."),
           ("ga", date(2026, 11, 5)): ("09:41", "Deborah Castellanos signed in again at 09:38. This run fetched Nov 2, 3 and 4 together.")}

runs = []            # every arrival or failed attempt
slots = []           # every expectation
def add_run(src, at, covers, **kw):
    r = dict(src=src, at=at, covers=covers, parts=[], state="loaded", by="sys", how=SRCI[src]["how"],
             due=None, note="", error="", file="", kind="scheduled")
    r.update(kw); runs.append(r); return r

sched = {}           # src -> [(run, covers_through_date)] successful, ascending
# daily API sources
for s in ("st", "cr", "ga", "lsa", "qb"):
    S = SRCI[s]; ok = []
    b = add_run(s, dt(ONB, "14:%02d" % (5 + 7 * len(sched))), (None, ONB - timedelta(days=1)), kind="backfill", by="ops",
                note="Onboarding backfill. Everything the source would give, in one pass.")
    ok.append((b, ONB - timedelta(days=1)))
    last_ok = ONB - timedelta(days=1)
    for d in days(ONB + timedelta(days=1), NOW.date()):
        due = dt(d, S["due"])
        if due > NOW: continue
        if d in FAILED.get(s, {}):
            fr = add_run(s, due + timedelta(minutes=41 if s == "st" else 2), (last_ok + timedelta(days=1), d - timedelta(days=1)),
                         state="failed", due=due, error=FAILED[s][d])
            slots.append(dict(src=s, due=due, st="recovered", run=fr, at=None)); continue
        late = LATE_AT.get((s, d))
        at = dt(d, late[0]) if late else due + timedelta(minutes=rnd.randint(3, 11))
        r = add_run(s, at, (last_ok + timedelta(days=1), d - timedelta(days=1)), due=due, note=late[1] if late else "")
        ok.append((r, d - timedelta(days=1))); last_ok = d - timedelta(days=1)
        slots.append(dict(src=s, due=due, st="late" if at > due + timedelta(hours=S["grace_h"]) else "ontime", run=r, at=at))
    for d in days(NOW.date(), NOW.date() + timedelta(days=14)):
        due = dt(d, S["due"])
        if due > NOW: slots.append(dict(src=s, due=due, st="upcoming", run=None, at=None))
    sched[s] = ok
# recovered slots point at the run that eventually covered them
for sl in slots:
    if sl["st"] == "recovered":
        nxt = next(r for r, c in sched[sl["src"]] if r["at"] > sl["due"])
        sl["rec"] = nxt

# Angi: weekly export, forwarded by email
ok = []
b = add_run("angi", dt(ONB + timedelta(days=1), "10:22"), (None, date(2026, 9, 6)), kind="backfill", by="om", how="upload",
            file="angi_leads_all_time.csv", note="Onboarding backfill, uploaded by hand: the portal's full lead history.")
ok.append((b, date(2026, 9, 6)))
mon = date(2026, 9, 14)
while True:
    due = dt(mon, "12:00"); cov = (mon - timedelta(days=7), mon - timedelta(days=1))
    if due > NOW:
        if mon > NOW.date() + timedelta(days=14): break
        slots.append(dict(src="angi", due=due, st="upcoming", run=None, at=None)); mon += timedelta(days=7); continue
    at, note, st, state = dt(mon, "%02d:%02d" % (rnd.randint(8, 11), rnd.randint(0, 59))), "", "ontime", "loaded"
    if mon == date(2026, 11, 30):
        at, st = datetime(2026, 12, 2, 10, 14), "late"
        note = "The bot reminded Deborah Castellanos on Monday at 12:00 and Tuesday at 09:00. She forwarded the export on Wednesday."
    if mon == date(2026, 10, 12):
        note = ("Held on arrival: the export had a column named lead_fee where cost was expected. "
                "Insights Room support mapped lead_fee to cost at 15:20 and released it. The mapping now applies to every later file.")
    r = add_run("angi", at, cov, due=due, by="om", note=note,
                file="angi_leads_%s_%s.csv" % (cov[0].isoformat(), cov[1].isoformat()))
    if mon == date(2026, 10, 12): r["drift"] = "Column cost arrived as lead_fee. Mapped by hand, once."
    ok.append((r, cov[1])); slots.append(dict(src="angi", due=due, st=st, run=r, at=at)); mon += timedelta(days=7)
sched["angi"] = ok

# Payroll: biweekly register dropped on SFTP the Monday after the period ends
ends = sorted({pd(r[2]) for _, r in raw["quickbooks.payroll"]["rows"]})
ok = []
hist = [e for e in ends if e < ONB]
b = add_run("pay", dt(ONB + timedelta(days=1), "11:40"), (None, hist[-1]), kind="backfill", by="bk",
            file="payroll_register_2023-12_2026-09.csv", note="Onboarding backfill: one register covering every earlier pay period.")
ok.append((b, hist[-1]))
for e in ends:
    if e < ONB: continue
    mday = e + timedelta(days=4); due = dt(mday, "08:00")
    if due > NOW:
        slots.append(dict(src="pay", due=due, st="upcoming", run=None, at=None)); continue
    at = dt(mday, "06:%02d" % rnd.randint(2, 40))
    r = add_run("pay", at, (e - timedelta(days=13), e), due=due, file="payroll_register_%s.csv" % e.isoformat())
    ok.append((r, e)); slots.append(dict(src="pay", due=due, st="ontime", run=r, at=at))
sched["pay"] = ok

# P&L: the bookkeeper uploads the whole report after each close; each upload replaces the last
ok = []
for cut, at, due, st in [(date(2026, 8, 1), datetime(2026, 9, 10, 15, 2), None, None),
                         (date(2026, 9, 1), datetime(2026, 10, 14, 11, 26), datetime(2026, 10, 15, 17, 0), "ontime"),
                         (date(2026, 10, 1), datetime(2026, 11, 19, 16, 20), datetime(2026, 11, 15, 17, 0), "late")]:
    r = add_run("pl", at, (date(2022, 12, 1), (cut + timedelta(days=31)).replace(day=1) - timedelta(days=1)), due=due, by="bk",
                kind="backfill" if due is None else "scheduled", file="Ridgeline Profit and Loss %s.xlsx" % cut.strftime("%b %Y"),
                note="" if st != "late" else "Four days after the deadline. The bot reminded Priya Nair on the 15th and the 18th.")
    r["cut"] = cut; ok.append((r, cut))
    if due: slots.append(dict(src="pl", due=due, st=st, run=r, at=at))
slots.append(dict(src="pl", due=datetime(2026, 12, 15, 17, 0), st="upcoming", run=None, at=None))
sched["pl"] = ok

# Offline sheet: read whole whenever it changes; a row for the prior month is expected by the 3rd
ok = []
sheet_rows = raw["offline.spend"]["rows"]
for n, at, due, st in [(3, dt(ONB, "16:30"), None, None), (4, datetime(2026, 10, 2, 9, 51), datetime(2026, 10, 3, 17, 0), "ontime"),
                       (5, datetime(2026, 11, 3, 14, 8), datetime(2026, 11, 3, 17, 0), "ontime"),
                       (6, datetime(2026, 12, 2, 11, 33), None, None)]:
    r = add_run("off", at, (date(2026, 6, 1), None), due=due, by="om", kind="backfill" if n == 3 else "scheduled",
                file="Ridgeline offline marketing / Spend",
                note="" if n < 6 else "The sheet changed: a December row was added. There is still no row for November.")
    r["n"] = n; ok.append((r, n))
    if due: slots.append(dict(src="off", due=due, st=st, run=r, at=at))
slots.append(dict(src="off", due=datetime(2026, 12, 3, 17, 0), st="overdue", run=None, at=None,
                  note="The sheet was read on Dec 2 and has a December row, but none for November."))
slots.append(dict(src="off", due=datetime(2027, 1, 3, 17, 0), st="upcoming", run=None, at=None))
sched["off"] = ok

# ------------------------------------------------------------------ assign rows to deliveries
CR_REACH = date(2024, 8, 8)       # CallRail keeps 25 months; older calls only exist in an export file
crh = add_run("cr", dt(ONB + timedelta(days=1), "09:12"), (None, CR_REACH - timedelta(days=1)), kind="backfill", by="gm", how="upload",
              file="callrail_calls_export_2023-12-01_2024-08-07.csv",
              note="CallRail keeps 25 months of calls, so the API could not reach these. This is an account export the agency had kept.")
resend = add_run("cr", datetime(2026, 12, 5, 8, 47), (date(2023, 12, 1), date(2026, 12, 4)), kind="unscheduled", by="om", how="upload",
                 file="calls_2025-07_RESEND.csv", state="duplicate",
                 note="Every row in this file was already loaded with identical values, so nothing was added. "
                      "The file's checksum matched nothing seen before (its line endings differ), so the match was made row by row on the call id.")

deliveries = []
def add_dlv(run, did, rows, **kw):
    d = dict(run=run, ds=did, rows=rows, rej=0, state="loaded", note="", lo=None, hi=None)
    d.update(kw); run["parts"].append(d); deliveries.append(d); return d

row_dlv = {}                      # (dataset, key) -> delivery
ds_rows = {}                      # dataset -> [(day, line, key, row)] delivered rows only
for (did, src, f, key, tf, bind, grain) in DS:
    dayf, keyf = day_fn(did), key_fn(did)
    out = []; per = defaultdict(list)
    ok = sched[src]
    for ln, r in raw[did]["rows"]:
        d = dayf(r); k = keyf(ln, r)
        if did == "quickbooks.profit_and_loss":
            if d > PL_CUT: continue
            run = ok[-1][0]
        elif did == "offline.spend":
            run = ok[-1][0]
        elif did == "callrail.calls" and d and d < CR_REACH:
            run = crh
        else:
            if d is None: run = ok[0][0]
            else:
                run = next((rr for rr, c in ok if c >= d), None)
                if run is None: continue          # not delivered yet as of NOW
        per[id(run)].append((d, ln, k, r)); out.append((d or date.min, ln, k, r, run))
    ds_rows[did] = out
    byrun = {id(r): r for r, _ in ok}; byrun[id(crh)] = crh
    for rid, items in per.items():
        ds_days = [x[0] for x in items if x[0]]
        dl = add_dlv(byrun[rid], did, len(items), lo=min(ds_days) if ds_days else None, hi=max(ds_days) if ds_days else None)
        for d, ln, k, r in items: row_dlv[(did, k)] = dl

# superseded snapshots (P&L and the sheet replace themselves wholesale)
for r, cut in sched["pl"][:-1]:
    n = sum(1 for _, x in raw["quickbooks.profit_and_loss"]["rows"] if date.fromisoformat(x[3] + "-01") <= cut)
    add_dlv(r, "quickbooks.profit_and_loss", n, state="superseded", lo=date(2022, 12, 1), hi=cut)
    r["state"] = "superseded"
for r, n in sched["off"][:-1]:
    add_dlv(r, "offline.spend", n, state="superseded", lo=date(2026, 6, 1), hi=sheet_month(sheet_rows[n - 1][1][0]))
    r["state"] = "superseded"
add_dlv(resend, "callrail.calls", 0, state="duplicate", lo=date(2023, 12, 1), hi=date(2026, 12, 4),
        note="29,113 rows read. 29,113 already present and identical. 0 added.")
resend["read"] = len(raw["callrail.calls"]["rows"])

# rejected rows belong to the backfill that carried them
jb = next(d for d in deliveries if d["ds"] == "servicetitan.jobs" and d["run"]["kind"] == "backfill")
jb["rej"] = len(rejected["servicetitan.jobs"]); jb["state"] = "partial"
jb["note"] = "2 rows could not be read against the contract and are held. The other rows loaded."
# schema drift noticed on one ordinary night
dr = next(d for d in deliveries if d["ds"] == "servicetitan.jobs" and d["run"]["at"].date() == date(2026, 11, 12))
dr["note"] = "A field named priority appeared on every job. It is not in the contract, so it was kept out and noted. Nothing was rejected."
dr["run"]["drift"] = "New field priority on jobs. Not in the contract; ignored and noted."

# usual volume: the median of the previous four same-weekday arrivals for that dataset
hist = defaultdict(list)
for d in sorted(deliveries, key=lambda x: x["run"]["at"]):
    r = d["run"]
    if r["kind"] != "scheduled" or r["how"] != "api": continue
    span = (r["covers"][1] - r["covers"][0]).days if r["covers"][0] else 0
    k = (d["ds"], r["at"].weekday())
    if len(hist[k]) >= 3 and span == 0:
        d["usual"] = int(statistics.median(hist[k][-4:]))
    if span == 0: hist[k].append(d["rows"])

# ids, in arrival order
runs.sort(key=lambda r: r["at"])
for i, r in enumerate(runs): r["id"] = "run_%04d" % (i + 1)
n = 0
for r in runs:
    for d in r["parts"]:
        n += 1; d["id"] = "dlv_%05d" % n
bytes_per = {}
for (did, src, f, *_r) in DS:
    p = R / f; bytes_per[did] = p.stat().st_size / max(1, len(raw[did]["rows"]))
def chk(s): return hashlib.sha256(s.encode()).hexdigest()[:12]

# ------------------------------------------------------------------ models (computed over everything)
jobs = recs("servicetitan.jobs"); items = recs("servicetitan.invoice_items")
jt = {j["id"]: j["name"] for j in recs("servicetitan.job_types")}
appt = recs("servicetitan.appointments"); asg = recs("servicetitan.appointment_assignments")
techs = recs("servicetitan.technicians"); contacts = recs("servicetitan.customer_contacts")
calls = recs("callrail.calls"); forms = recs("callrail.form_submissions")
ads = recs("google_ads.campaign_daily"); lsa = recs("google_lsa.leads"); mkt = recs("angi.leads")
msc = recs("servicetitan.membership_status_changes"); pay = recs("quickbooks.payroll")
gl = recs("quickbooks.gl_transactions")
delivered = lambda did, k: (did, k) in row_dlv

CANON = {"A/C Repair": "AC Repair", "A/C Maintenance": "AC Maintenance", "A/C Replacement": "AC Replacement",
         "drain-cleaning": "Drain Clean"}
def trade_of(n):
    n = n.lower()
    return "Plumbing" if any(k in n for k in ("drain", "leak", "toilet", "faucet", "water heater", "repipe", "sewer", "plumb")) else "HVAC"
def line_of(n): return "Install" if any(k in n for k in ("Replacement", "Install", "Repipe")) else "Service"
CAMP = {"google_ads": "Google Ads", "google_lsa": "Local Services", "marketplace": "Angi", "organic": "Organic",
        "repeat": "Repeat / direct", "word_of_mouth": "Repeat / direct", "membership": "Repeat / direct",
        "offline": "Offline print", "Unknown / Not Set": "Unattributed"}
SRC_CH = {"google_paid": "Google Ads", "google_lsa": "Local Services", "angi": "Angi", "google_organic": "Organic",
          "Main Line": "Repeat / direct", "offline_print": "Offline print"}
num = lambda v: (round(fl(v), 2) if v not in ("", None) else None)

MODELS = []
def model(**kw): MODELS.append(kw); return kw

# customer: collapse to one row per household (name AND street), first record wins
grp = defaultdict(list)
cust = [c for c in cust if ("servicetitan.customers", c["id"]) in row_dlv]
for c in cust: grp[(re.sub(r"\s+", " ", c["name"]).strip().lower(), c["address.street"].strip().lower())].append(c)
phones = defaultdict(set)
for c in contacts:
    if "Phone" in c["type"]: phones[c["customerId"]].add(re.sub(r"\D", "", c["value"])[-10:])
cust_key = {}; rows = []
for g in grp.values():
    g.sort(key=lambda c: (c["createdOn"], int(c["id"]))); rep = g[0]; k = "C-" + rep["id"]
    for c in g: cust_key[c["id"]] = k
    ph = set().union(*[phones[c["id"]] for c in g])
    rows.append(dict(t=pd(rep["createdOn"]) or date.min, v=[k, rep["name"], rep["type"], rep["createdOn"][:10], rep["address.street"],
        rep["address.zip"], len(ph), len(g), ", ".join(c["id"] for c in g)],
        lin=[("servicetitan.customers", c["id"]) for c in g], flag=len(g) > 1))
merged = [r for r in rows if r["flag"]]
model(id="customer", name="Customer", kind="Collapse to a key", grain="One row per household",
      desc="The people Ridgeline serves, with the same household entered twice folded into one.",
      rule="Records sharing a name and a street are one household. The earliest record is kept as the representative; the others stay reachable through it. A shared name alone is not a match.",
      inputs=["servicetitan.customers", "servicetitan.customer_contacts"], cols=["customer_key", "name", "type", "first_seen", "street", "zip", "phones", "records_merged", "source_ids"],
      rows=rows, stats=[("Customer records read", len(cust)), ("Households out", len(rows)), ("Households entered more than once", len(merged)),
                        ("Records folded into another", len(cust) - len(rows))],
      exc=dict(title="Households entered more than once", n=len(merged), cols=["customer_key", "name", "street", "records_merged", "source_ids"],
               rows=[[r["v"][0], r["v"][1], r["v"][4], r["v"][7], r["v"][8]] for r in sorted(merged, key=lambda r: r["t"], reverse=True)[:60]],
               note="Folded, not dropped. An unmatched call creates a new contact in ServiceTitan, so duplicates are built into the source."),
      metrics=["New customers", "New vs returning customers", "Repeat customer share of revenue", "Acquisition cost"],
      config="""model customer {
    from      servicetitan.customers
    join      servicetitan.customer_contacts on customerId   # phones only
    key       lower(name), lower(address.street)
    collapse  first by createdOn                              # the earliest record represents the household
    keep      source_ids = every id folded into the key
}""")

# technician: FSM list reconciled to payroll, which shares no key with it
def flip(nm):
    if "," in nm:
        a, b = nm.split(",", 1); return (b.strip() + " " + a.strip()).strip()
    return nm
last_pay = {}
for p in pay:
    if delivered("quickbooks.payroll", p["Employee"] + " " + p["Pay Period End"]):
        nm = re.sub(r"\s+", " ", p["Employee"]).strip()
        if nm not in last_pay or p["Pay Period End"] > last_pay[nm]["Pay Period End"]: last_pay[nm] = p
by_sur = defaultdict(list)
for nm in last_pay: by_sur[flip(nm).split()[-1].lower()].append(nm)
rows = []; used = set()
for t in techs:
    sur = t["name"].split()[-1].lower(); cands = by_sur.get(sur, [])
    pn = next((c for c in cands if flip(c) == t["name"]), None)
    how = "Same name" if pn else None
    if not pn and len(cands) == 1: pn, how = cands[0], "Surname, then given name by hand"
    if pn: used.add(pn)
    lin = [("servicetitan.technicians", t["id"])]
    if pn: lin.append(("quickbooks.payroll", last_pay[pn]["Employee"] + " " + last_pay[pn]["Pay Period End"]))
    rows.append(dict(t=pd(t["hireDate"]) or date.min, v=["T-" + t["id"], t["name"], t["role"], t["hireDate"][:10], pn or "", how or "No payroll match",
                     t["active"] == "true"], lin=lin))
only = sorted(n for n in last_pay if n not in used)
model(id="technician", name="Technician", kind="Join without a shared key", grain="One row per field technician",
      desc="The ServiceTitan technician list, matched to the payroll register that spells the same people differently.",
      rule="Payroll writes 'Sanchez, Robert'; ServiceTitan writes 'Bob Sanchez'. Names are matched exactly first, then by surname where that is unambiguous. People on payroll with no technician record are kept as exceptions, never dropped.",
      inputs=["servicetitan.technicians", "quickbooks.payroll"], cols=["technician_key", "name", "role", "hire_date", "payroll_name", "matched_by", "active"],
      rows=rows, stats=[("Technicians read", len(techs)), ("Matched to payroll", sum(1 for r in rows if r["v"][4])),
                        ("Matched on surname only", sum(1 for r in rows if r["v"][5].startswith("Surname"))), ("On payroll, not a technician", len(only))],
      exc=dict(title="On payroll with no technician record", n=len(only), cols=["payroll_name", "last_pay_period_end", "gross_pay"],
               rows=[[n, last_pay[n]["Pay Period End"], num(last_pay[n]["Gross Pay"])] for n in only],
               note="Office and management pay. An inner join would drop these people and their labour cost with them."),
      metrics=["Revenue per technician", "Average ticket by tenure", "Callback rate", "Technician name reconciliation failures"],
      config="""model technician {
    from      servicetitan.technicians
    match     quickbooks.payroll
              on   name = flip(Employee)                    # "Sanchez, Robert" -> "Robert Sanchez"
              else surname(name) = surname(Employee) when unique
    collapse  payroll: last by Pay Period End
    unmatched keep as exception                              # never an inner join
}""")
tech_name = {t["id"]: t["name"] for t in techs}

# job: one row per job, with the type as the business means it
appt_job = {a["id"]: a["jobId"] for a in appt}; first_asg = {}
for a in asg:
    j = appt_job.get(a["appointmentId"])
    if j and j not in first_asg: first_asg[j] = a
rows = []; renamed = Counter()
for j in jobs:
    if not delivered("servicetitan.jobs", j["id"]): continue
    rawt = jt.get(j["jobTypeId"], "?"); can = CANON.get(rawt, rawt)
    if can != rawt: renamed[rawt + " -> " + can] += 1
    a = first_asg.get(j["id"])
    lin = [("servicetitan.jobs", j["id"]), ("servicetitan.job_types", j["jobTypeId"]), ("servicetitan.customers", j["customerId"])]
    if a and delivered("servicetitan.appointment_assignments", a["id"]): lin.append(("servicetitan.appointment_assignments", a["id"]))
    rows.append(dict(t=pd(j["scheduledDate"]) or date.min, v=[j["id"], j["jobNumber"], j["scheduledDate"][:10], j["jobStatus"], can, rawt,
        trade_of(can), line_of(can), j["businessUnit"], CAMP.get(j["campaignId"], "Unattributed"), cust_key.get(j["customerId"], ""),
        tech_name.get(a["technicianId"], "") if a else "", bool(j["invoiceId"])], lin=lin))
model(id="job", name="Job", kind="Join and conform", grain="One row per job",
      desc="Every job, with its type spelled one way, its trade and line worked out, and its channel named the way the business names it.",
      rule="Job types that were renamed in the price book are mapped back to one name. Trade and line come from the type. The channel comes from the campaign on the job. No amounts live here: money is on Invoice line.",
      inputs=["servicetitan.jobs", "servicetitan.job_types", "servicetitan.appointment_assignments", "customer"],
      cols=["job_id", "job_number", "date", "status", "job_type", "job_type_as_entered", "trade", "line", "unit", "channel", "customer_key", "lead_technician", "invoiced"],
      rows=rows, stats=[("Job rows read", len(rows) + len(rejected["servicetitan.jobs"])), ("Jobs out", len(rows)),
                        ("Held at the contract, never reached the model", len(rejected["servicetitan.jobs"])),
                        ("Job types mapped to another spelling", sum(renamed.values()))],
      exc=dict(title="Job types spelled more than one way", n=len(renamed), cols=["as_entered -> used", "jobs"],
               rows=[[k, v] for k, v in renamed.most_common()],
               note="The price book was edited in December 2025. The old and new spellings are the same work."),
      metrics=["Completed jobs", "Callback / warranty rate", "Cost per booked job", "Unattributed job share", "Scheduling lag"],
      config="""model job {
    from      servicetitan.jobs
    join      servicetitan.job_types on jobTypeId
    join      servicetitan.appointment_assignments via appointments, first by assignedOn
    join      customer on customerId in source_ids
    map       job_type  = conform(job_types.name, table: job_type_aliases)
    map       trade     = by_keyword(job_type)
    map       line      = "Install" when job_type ~ Replacement|Install|Repipe else "Service"
    map       channel   = conform(campaignId, table: channel_by_campaign)
    key       id
}""")
job_by_id = {j["id"]: j for j in jobs}

# invoice line: the money fact
inv_by = {i["id"]: i for i in inv}; rows = []
for it in items:
    if not delivered("servicetitan.invoice_items", it["id"]): continue
    iv = inv_by.get(it["invoiceId"]); j = job_by_id.get(iv["job.id"]) if iv else None
    can = CANON.get(jt.get(j["jobTypeId"], "?"), jt.get(j["jobTypeId"], "?")) if j else ""
    s = it["skuName"]
    ln = "Membership" if s.startswith("MEM") else ("Install" if len(s) > 1 and s[1] == "I" else "Service")
    lin = [("servicetitan.invoice_items", it["id"])]
    if iv: lin.append(("servicetitan.invoices", iv["id"]))
    if j: lin.append(("servicetitan.jobs", j["id"]))
    rows.append(dict(t=inv_day.get(it["invoiceId"]) or date.min, v=[it["id"], it["invoiceId"], iv["job.id"] if iv else "", (iv or {}).get("invoiceDate", "")[:10],
        s, it["description"], num(it["quantity"]), num(it["total"]), num(it["totalCost"]), tech_name.get(it["technicianId"], ""),
        can, trade_of(can) if can else "", ln, CAMP.get(j["campaignId"], "Unattributed") if j else "", fl(it["total"]) < 0], lin=lin))
model(id="invoice_line", name="Invoice line", kind="Join and conform", grain="One row per invoice line",
      desc="Each line billed, with its price and its cost, carrying the job, technician, trade, line and channel it belongs to. Revenue and margin are measured here.",
      rule="A line keeps its own price and cost and inherits everything else from its invoice and job. Refund lines stay in, flagged, with their negative amounts. Nothing is summed: adding up is the measure's job.",
      inputs=["servicetitan.invoice_items", "servicetitan.invoices", "job", "technician"],
      cols=["line_id", "invoice_id", "job_id", "date", "sku", "description", "quantity", "revenue", "cost", "technician", "job_type", "trade", "line", "channel", "is_refund"],
      rows=rows, stats=[("Invoice lines read", len(rows)), ("Lines out", len(rows)), ("Refund lines, flagged", sum(1 for r in rows if r["v"][14])),
                        ("Lines with no technician", sum(1 for r in rows if not r["v"][9]))],
      exc=dict(title="Refund lines", n=sum(1 for r in rows if r["v"][14]), cols=["line_id", "invoice_id", "date", "description", "revenue"],
               rows=[[r["v"][0], r["v"][1], r["v"][3], r["v"][5], r["v"][7]] for r in sorted([r for r in rows if r["v"][14]], key=lambda r: r["t"], reverse=True)[:60]],
               note="Kept and flagged. A revenue measure decides whether to net them; the model does not decide for it."),
      metrics=["Revenue", "Average ticket", "Gross margin", "Revenue per technician", "Agreements sold"],
      config="""model invoice_line {
    from      servicetitan.invoice_items
    join      servicetitan.invoices on invoiceId
    join      job on invoices.job.id
    join      technician on technicianId
    map       date      = invoices.invoiceDate
    map       line      = "Membership" when sku ~ ^MEM, "Install" when sku[1] = I, else "Service"
    map       is_refund = total < 0
    key       id
}""")

# call: cleaned, attributed, and matched to a job on phone number within a window
ph_cust = {}
for c in contacts:
    if "Phone" in c["type"]: ph_cust.setdefault(re.sub(r"\D", "", c["value"])[-10:], (c["customerId"], c["id"]))
jobs_by_cust = defaultdict(list)
for j in jobs:
    d = pd(j["createdOn"])
    if d: jobs_by_cust[j["customerId"]].append((d, j["id"]))
for v in jobs_by_cust.values(): v.sort()
WINDOW = 30; rows = []; mstat = Counter()
for c in calls:
    if not delivered("callrail.calls", c["id"]): continue
    d = pd(c["start_time"]); ph = re.sub(r"\D", "", c["customer_phone_number"])[-10:]
    ch = SRC_CH.get(c["source"]) or ("Unattributed: no web session" if c["source"] == "" else "Unattributed: session, origin unknown")
    lin = [("callrail.calls", c["id"])]; m = ph_cust.get(ph); jid, lag, st = "", None, "No customer with this number"
    if m:
        lin.append(("servicetitan.customer_contacts", m[1])); st = "Customer found, no job within %d days" % WINDOW
        for jd, j in jobs_by_cust.get(m[0], []):
            if d <= jd <= d + timedelta(days=WINDOW):
                jid, lag, st = j, (jd - d).days, "Matched to a job"
                if delivered("servicetitan.jobs", j): lin.append(("servicetitan.jobs", j))
                break
    mstat[st] += 1
    rows.append(dict(t=d, v=[c["id"], c["start_time"][:16].replace("T", " "), ch, c["answer_status"], int(c["duration"] or 0),
        c["first_call"] == "true", "Booked Appointment" in c["tags"], (c["agent_email"] or "").split("@")[0], cust_key.get(m[0], "") if m else "", jid, lag, st], lin=lin))
model(id="call", name="Call", kind="Join without a shared key", grain="One row per inbound call",
      desc="Every call, with its channel, and the job it led to where one can be found.",
      rule="CallRail and ServiceTitan share no key. A call is tied to a customer by phone number, then to that customer's first job created within 30 days. The two ways attribution fails in CallRail stay separate: no web session at all, and a session whose origin is unknown.",
      inputs=["callrail.calls", "servicetitan.customer_contacts", "job"],
      cols=["call_id", "started", "channel", "answer_status", "seconds", "first_call", "booked_tag", "answered_by", "customer_key", "job_id", "days_to_job", "match"],
      rows=rows, stats=[("Calls read", len(rows))] + [(k, v) for k, v in mstat.most_common()],
      exc=dict(title="Calls tagged as booked with no job found", n=sum(1 for r in rows if r["v"][6] and not r["v"][9]),
               cols=["call_id", "started", "channel", "answered_by", "match"],
               rows=[[r["v"][0], r["v"][1], r["v"][2], r["v"][7], r["v"][11]] for r in sorted([r for r in rows if r["v"][6] and not r["v"][9]], key=lambda r: r["t"], reverse=True)[:60]],
               note="The booked tag is applied by hand in CallRail, and the phone on the job is often not the phone that called."),
      metrics=["Booked-call rate", "Calls with no matching job", "Unattributed share", "Missed calls"],
      config="""model call {
    from      callrail.calls
    map       channel = conform(source, table: channel_by_source)
                        null     -> "Unattributed: no web session"
                        "Direct" -> "Unattributed: session, origin unknown"
    match     customer on last10(customer_phone_number) = last10(contacts.value)
    match     job on customer, first where createdOn in [start_time, start_time + 30d]
    unmatched keep, with the reason
    key       id
}""")

# lead: four source shapes, one row per lead
rows = []; n_in = 0; n_repeat = 0
for c in calls:
    if not delivered("callrail.calls", c["id"]): continue
    n_in += 1
    if c["first_call"] != "true": n_repeat += 1; continue
    ch = SRC_CH.get(c["source"]) or "Unattributed"
    rows.append(dict(t=pd(c["start_time"]), v=["call:" + c["id"], c["start_time"][:16].replace("T", " "), "Phone call", ch, None,
        c["answer_status"] == "answered", "Booked Appointment" in c["tags"]], lin=[("callrail.calls", c["id"])]))
for f_ in forms:
    if not delivered("callrail.form_submissions", f_["form_submission_id"]): continue
    n_in += 1
    rows.append(dict(t=pd(f_["submitted_at"]), v=["form:" + f_["form_submission_id"], f_["submitted_at"][:16].replace("T", " "), "Web form",
        SRC_CH.get(f_["source"], "Unattributed"), None, None, None], lin=[("callrail.form_submissions", f_["form_submission_id"])]))
for l in lsa:
    k = l["local_services_lead.id"]
    if not delivered("google_lsa.leads", k): continue
    n_in += 1
    rows.append(dict(t=pd(l["local_services_lead.creation_date_time"]), v=["lsa:" + k, l["local_services_lead.creation_date_time"][:16], "Purchased lead",
        "Local Services", num(l["ls_api.lead_price"]) if l["local_services_lead.lead_charged"] == "true" else 0.0, l["_contacted"] == "true", None],
        lin=[("google_lsa.leads", k)]))
for m in mkt:
    if not delivered("angi.leads", m["lead_id"]): continue
    n_in += 1
    rows.append(dict(t=pd(m["date"]), v=["angi:" + m["lead_id"], m["date"], "Purchased lead", "Angi", num(m["cost"]), m["contacted"] == "true", None],
        lin=[("angi.leads", m["lead_id"])]))
unc = [r for r in rows if r["v"][2] == "Purchased lead" and r["v"][5] is False]
model(id="lead", name="Lead", kind="Union of four shapes", grain="One row per lead",
      desc="First-time callers, web forms, Local Services leads and Angi leads, in one shape, so channels can be compared at all.",
      rule="Each source counts something different: calls, form posts, charged leads, purchased leads. A first-time call is a lead; a repeat call is not. What a lead cost stays on the row only where the source charges per lead.",
      inputs=["callrail.calls", "callrail.form_submissions", "google_lsa.leads", "angi.leads"],
      cols=["lead_key", "at", "kind", "channel", "cost", "contacted", "booked_tag"],
      rows=rows, stats=[("Source rows read", n_in), ("Leads out", len(rows)), ("Repeat calls, not leads", n_repeat), ("Purchased leads never contacted", len(unc))],
      exc=dict(title="Purchased leads never contacted", n=len(unc), cols=["lead_key", "at", "channel", "cost"],
               rows=[[r["v"][0], r["v"][1], r["v"][3], r["v"][4]] for r in sorted(unc, key=lambda r: r["t"], reverse=True)[:60]],
               note="Paid for and not reached. Angi and Local Services do not credit these."),
      metrics=["Leads by channel", "Cost per lead", "Purchased leads never contacted", "Booked-call rate"],
      config="""model lead {
    union
      callrail.calls             where first_call          as "Phone call"
      callrail.form_submissions                            as "Web form"
      google_lsa.leads           cost = lead_price when lead_charged   as "Purchased lead"
      angi.leads                 cost = cost               as "Purchased lead"
    map       channel = conform(source, table: channel_by_source)
    key       source + ":" + id
}""")

# spend item: what was paid, in whatever grain the source knows
rows = []
for a in ads:
    k = a["segments.date"] + " " + a["campaign.name"]
    if not delivered("google_ads.campaign_daily", k): continue
    ch = "Local Services" if a["campaign.advertising_channel_type"] == "LOCAL_SERVICES" else "Google Ads"
    rows.append(dict(t=pd(a["segments.date"]), v=["ads:" + k, a["segments.date"], "day", ch, a["campaign.name"], round(int(a["metrics.cost_micros"]) / 1e6, 2), "Google Ads report"],
        lin=[("google_ads.campaign_daily", k)]))
for m in mkt:
    if not delivered("angi.leads", m["lead_id"]): continue
    rows.append(dict(t=pd(m["date"]), v=["angi:" + m["lead_id"], m["date"], "day", "Angi", m["task"], num(m["cost"]), "Angi lead export"], lin=[("angi.leads", m["lead_id"])]))
CHN = {"direct mail": "Direct mail", "dm": "Direct mail", "truck wrap": "Truck wrap", "truck wraps": "Truck wrap", "radio": "Radio"}
for ln, r in sheet_rows:
    rows.append(dict(t=sheet_month(r[0]), v=["sheet:row " + str(ln), sheet_month(r[0]).isoformat()[:7], "month", "Offline print", CHN.get(r[1].strip().lower(), r[1]) + ": " + r[2],
        num(r[3]), "Offline spend sheet"], lin=[("offline.spend", "row " + str(ln))]))
model(id="spend_item", name="Spend item", kind="Union of three shapes", grain="One row per amount paid",
      desc="Advertising money from the Google Ads report, the Angi export and the offline sheet, in one shape and one unit.",
      rule="Google Ads cost arrives in millionths of a dollar and becomes dollars. Local Services cost is read from the Ads report, where it is one campaign with cost and no clicks, so the per-lead prices in the Local Services export are not counted twice. The sheet only knows the month, and the row says so.",
      inputs=["google_ads.campaign_daily", "angi.leads", "offline.spend"],
      cols=["spend_key", "period", "grain", "channel", "campaign", "spend", "source"],
      rows=rows, stats=[("Source rows read", len(rows)), ("Spend items out", len(rows)), ("Known only to the month", len(sheet_rows)),
                        ("Months with no offline row", 1)],
      exc=dict(title="Periods with no data", n=1, cols=["channel", "period", "state"],
               rows=[["Offline print", "2026-11", "No row in the sheet. Treated as missing, not as zero spend."]],
               note="A measure over this month says 'no data' for Offline print. Dividing by an assumed zero would make the channel look free."),
      metrics=["Marketing spend", "Cost per lead", "Cost per booked job", "Acquisition cost", "Marketing % of revenue"],
      config="""model spend_item {
    union
      google_ads.campaign_daily  spend = cost_micros / 1e6      grain day
          channel = "Local Services" when channel_type = LOCAL_SERVICES else "Google Ads"
      angi.leads                 spend = cost                   grain day
      offline.spend              spend = Amount                 grain month
          period  = parse(Month, "yyyy-MM-dd" | "MMM yyyy")
          channel = conform(Channel, table: offline_channel_aliases)
    gaps      report, never fill
}""")

# membership: status history collapsed to where each agreement stands now
by_m = defaultdict(list)
for m in msc:
    if delivered("servicetitan.membership_status_changes", m["id"]): by_m[m["membershipId"]].append(m)
rows = []; stat = Counter()
for mid, ev in by_m.items():
    ev.sort(key=lambda m: (m["statusChangeAsOf"], int(m["id"]))); last, first = ev[-1], ev[0]; stat[last["toStatus"]] += 1
    rows.append(dict(t=pd(last["statusChangeAsOf"]), v=["M-" + mid, cust_key.get(last["customerId"], ""), last["plan"], last["toStatus"], last["statusChangeAsOf"],
        first["statusChangeAsOf"], num(first["price"]), last["billingFrequency"], ("M-" + first["renewedFromMembershipId"]) if first["renewedFromMembershipId"] else "", len(ev)],
        lin=[("servicetitan.membership_status_changes", m["id"]) for m in ev]))
model(id="membership", name="Membership", kind="Collapse to a key", grain="One row per agreement",
      desc="Where each service agreement stands today, worked out from its history of status changes.",
      rule="ServiceTitan delivers changes, not agreements, and no end date. The latest change per agreement is its current state. A renewal opens a new agreement linked to the old one, so both rows exist.",
      inputs=["servicetitan.membership_status_changes", "customer"],
      cols=["membership_key", "customer_key", "plan", "status", "status_since", "sold_on", "price", "billing", "renewed_from", "changes"],
      rows=rows, stats=[("Status changes read", sum(len(v) for v in by_m.values())), ("Agreements out", len(rows))] + [("Now " + k.lower(), v) for k, v in stat.most_common()],
      exc=None, metrics=["Active memberships", "Member months", "Renewal rate by cohort", "Cancellation rate"],
      config="""model membership {
    from      servicetitan.membership_status_changes
    key       membershipId
    collapse  last by statusChangeAsOf                       # the latest change is the current state
    keep      sold_on = first statusChangeAsOf, changes = count of rows folded
    join      customer on customerId in source_ids
}""")

# ledger entry: the report file read as data
rows = []
SEC = lambda a: {"4": "Income", "5": "Cost of goods sold", "6": "Expense", "2": "Liability"}.get(a[:1], "Other")
for g in gl:
    if not delivered("quickbooks.gl_transactions", g["Num"]): continue
    acct = g["Account"]; m = re.match(r"Job (\d+)", g["Memo/Description"])
    rows.append(dict(t=pd(g["Date"]), v=[g["Num"], g["Date"], acct.split(" ", 1)[0], acct.split(" ", 1)[1], SEC(acct), g["Class"], num(g["Amount"]),
        m.group(1) if m else "", g["Memo/Description"]], lin=[("quickbooks.gl_transactions", g["Num"])]))
model(id="ledger_entry", name="Ledger entry", kind="Parse and conform", grain="One row per journal line",
      desc="QuickBooks journal lines with the account split into number, name and section, and the job number pulled out of the memo where there is one.",
      rule="The ledger has no job, invoice or technician key: ServiceTitan posts one summarised line per batch. The job number survives only as text in the memo, and is lifted from there. Sections come from the account number.",
      inputs=["quickbooks.gl_transactions"], cols=["entry_key", "date", "account_no", "account", "section", "class", "amount", "job_number", "memo"],
      rows=rows, stats=[("Journal lines read", len(rows)), ("Entries out", len(rows)), ("With a job number in the memo", sum(1 for r in rows if r["v"][7])),
                        ("With no job number", sum(1 for r in rows if not r["v"][7]))],
      exc=None, metrics=["QuickBooks revenue", "ServiceTitan vs QuickBooks variance", "Net margin", "Deferred membership revenue"],
      config="""model ledger_entry {
    from      quickbooks.gl_transactions                     # header preamble skipped by the dataset contract
    map       account_no, account = split(Account, " ", 1)
    map       section    = by_prefix(account_no, 4: Income, 5: Cost of goods sold, 6: Expense, 2: Liability)
    map       job_number = extract(Memo/Description, "Job (\\d+)")
    key       Num
}""")

# ------------------------------------------------------------------ slices that ship
need = defaultdict(set)
for m in MODELS:
    m["total"] = len(m["rows"])
    keep = sorted(m["rows"], key=lambda r: r["t"] or date.min, reverse=True)[:MODEL_N]
    if m["id"] == "customer":
        keep = keep[:MODEL_N - 30] + sorted(merged, key=lambda r: r["t"], reverse=True)[:30]
    m["rows"] = keep
    for r in keep:
        r["lin"] = [x for x in r["lin"] if x in row_dlv][:8]
        for did, k in r["lin"]: need[did].add(k)

def ctype(vals):
    v = [x for x in vals if x != ""]
    if not v: return "text"
    if all(x in ("true", "false") for x in v): return "boolean"
    if all(re.fullmatch(r"-?\d+", x) for x in v): return "integer"
    if all(re.fullmatch(r"-?\d+(\.\d+)?", x) for x in v): return "decimal"
    if all(re.fullmatch(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d.*", x) for x in v): return "timestamp"
    if all(re.fullmatch(r"\d{4}-\d\d-\d\d", x) for x in v): return "date"
    return "text"

COLNOTE = {
 ("callrail.calls", "source"): "Empty when there was no web session; 'Direct' when there was one of unknown origin. Never 'Unknown'.",
 ("callrail.calls", "source_name"): "Stays 'Website pool' even when source is empty. Do not fall back to it.",
 ("callrail.calls", "tags"): "'Booked Appointment' is applied by hand. There is no booked field.",
 ("callrail.calls", "start_time"): "Company-local time with an offset that moves with daylight saving.",
 ("google_ads.campaign_daily", "metrics.cost_micros"): "Millionths of a dollar.",
 ("servicetitan.invoice_items", "cost"): "The only place job-level cost exists.",
 ("servicetitan.jobs", "campaignId"): "'Unknown / Not Set' is a real stored value here.",
 ("servicetitan.invoices", "total"): "Includes sales tax. Negative on refunds.",
 ("offline.spend", "Month"): "Typed by hand: both 2026-06-01 and 'Jul 2026' occur.",
 ("offline.spend", "Channel"): "Typed by hand: 'Direct Mail', 'direct mail' and 'DM' are one channel.",
 ("quickbooks.payroll", "Employee"): "'Last, First'. Shares no key with the technician list.",
 ("quickbooks.profit_and_loss", "level"): "Read from indentation: the export has no parent column.",
 ("google_lsa.leads", "_contacted"): "Not from Google: joined from the call log at export.",
}
datasets = []
for (did, src, f, key, tf, bind, grain) in DS:
    allr = ds_rows[did]; hh = raw[did]["h"]
    srt = sorted(allr, key=lambda x: (x[0], x[1]))
    take = {x[2]: x for x in srt[-RAW_N:]}
    for x in allr:
        if x[2] in need[did]: take[x[2]] = x
    api = SRCI[src]["how"] == "api"
    rows = []; meta = []
    for d, ln, k, r, run in sorted(take.values(), key=lambda x: (x[0], x[1]), reverse=True):
        dl = row_dlv[(did, k)]
        how = dl["run"]["how"]
        ref = ("id " + k) if how == "api" else (("row %d" % (ln - 1)) if how == "sheet" else "line %d" % ln)
        rows.append(list(r)); meta.append([dl["id"], k, ref])
    cols = []
    for i, cname in enumerate(hh):
        vals = [x[3][i] if i < len(x[3]) else "" for x in allr]
        cols.append(dict(n=cname, t=ctype(vals), fill=round(100 * sum(1 for v in vals if v != "") / max(1, len(vals))),
                         note=COLNOTE.get((did, cname), "")))
    datasets.append(dict(id=did, src=src, key=key, tf=tf, bind=bind, grain=grain, total=len(allr), cols=cols, rows=rows, meta=meta,
                         rejected=[dict(r, dlv=jb["id"]) for r in rejected.get(did, [])],
                         lo=min((x[0] for x in allr if x[0] != date.min), default=None), hi=max((x[0] for x in allr), default=None)))

for m in MODELS:
    last = max((row_dlv[x]["run"]["at"] for r in m["rows"] for x in r["lin"]), default=NOW)
    m["built"] = iso(max(last, max(r["at"] for r in runs if r["state"] == "loaded" and r["src"] in
                                   {DS[DSI[i]][1] for i in m["inputs"] if i in DSI})) + timedelta(minutes=4))
    m["rows"] = [dict(v=r["v"], lin=[[DSI[d], k] for d, k in r["lin"]]) for r in m["rows"]]

# ------------------------------------------------------------------ output
def run_out(r):
    rows = sum(d["rows"] for d in r["parts"])
    return dict(id=r["id"], src=r["src"], at=iso(r["at"]), due=iso(r["due"]) if r["due"] else None, state=r["state"], kind=r["kind"],
        by=PEOPLE[r["by"]], how=r["how"], note=r["note"], error=r["error"], file=r["file"], drift=r.get("drift", ""),
        read=r.get("read"), c0=iso(r["covers"][0]) if r["covers"][0] else None, c1=iso(r["covers"][1]) if r["covers"][1] else None,
        rows=rows, rej=sum(d["rej"] for d in r["parts"]),
        bytes=int(sum(d["rows"] * bytes_per[d["ds"]] for d in r["parts"])) if r["how"] != "api" else None,
        sum=chk(r["id"] + r["file"]) if r["how"] not in ("api", "sheet") else None,
        parts=[dict(id=d["id"], ds=DSI[d["ds"]], rows=d["rows"], rej=d["rej"], state=d["state"], note=d["note"],
                    lo=iso(d["lo"]) if d["lo"] else None, hi=iso(d["hi"]) if d["hi"] else None, usual=d.get("usual"))
               for d in sorted(r["parts"], key=lambda d: DSI[d["ds"]])])

out = dict(
    now=iso(NOW), onboarded=ONB.isoformat(), how=HOW,
    sources=[dict(s, owner=PEOPLE[s["owner"]], datasets=[i for i, d in enumerate(DS) if d[1] == s["id"]]) for s in SRC],
    runs=[run_out(r) for r in runs],
    slots=[dict(src=s["src"], due=iso(s["due"]), st=s["st"], run=s["run"]["id"] if s.get("run") else None,
                at=iso(s["at"]) if s.get("at") else None, rec=s["rec"]["id"] if s.get("rec") else None, note=s.get("note", ""))
           for s in sorted(slots, key=lambda s: s["due"])],
    datasets=datasets,
    models=[dict(id=m["id"], name=m["name"], kind=m["kind"], grain=m["grain"], desc=m["desc"], rule=m["rule"], inputs=m["inputs"],
                 cols=m["cols"], rows=m["rows"], total=m["total"], stats=m["stats"], exc=m["exc"], metrics=m["metrics"],
                 config=m["config"], built=m["built"]) for m in MODELS],
)
OUT.write_text(json.dumps(out, separators=(",", ":"), default=str))
print(f"ops.json {OUT.stat().st_size/1024:.0f} KB")
print(f"  runs {len(runs)} · deliveries {len(deliveries)} · slots {len(slots)}")
print("  slot states", dict(Counter(s['st'] for s in slots)))
print("  run states", dict(Counter(r['state'] for r in runs)))
flag = [d for d in deliveries if d.get("usual") and max(d["rows"], d["usual"]) >= 30 and not (0.4 <= d["rows"] / max(1, d["usual"]) <= 2.5)]
print("  volume outside 0.4x-2.5x of usual:", len(flag))
for d in datasets: print(f"  {d['id']:42s} {d['total']:>7,} rows · {len(d['rows'])} shipped")
for m in out["models"]: print(f"  model {m['id']:14s} {m['total']:>7,} · {len(m['rows'])} shipped · {m['stats']}")
