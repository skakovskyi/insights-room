"""Build the data-operations side of the prototype: what is expected, what arrived,
the raw rows, and the clean models built on them.

mock-data/ is one snapshot per file, so it has no delivery history. This script
gives it one: an onboarding backfill followed by scheduled arrivals, with every row
count taken from the real files (rows are assigned to the arrival that would have
carried them). The incidents are the ones the dataset already contains -- the two
malformed job rows, the re-sent calls file, the offline sheet with no November row --
plus a handful of transport failures that leave no trace in a snapshot.

Models are computed for real over the full files; only a recent slice of rows ships.

Everything a screen shows comes from one of four places, and nothing else:
  configuration   names, descriptions, schedules, contracts, model definitions, checks
  the engine      counters and check results, the same shape for every object of a kind
  the source      error messages, quoted as received
  a person        notes, with an author and a time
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

# P&L is parsed below; every other file is validated against a contract after it.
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

# ---- the contract: a type per column, required fields, accepted values --------------
# Types are what the column holds in at least 99% of rows; a real deployment declares them.
# Rows that break the contract are held: kept as delivered, with the rules they failed.
TYPES = [("boolean", lambda x: x in ("true", "false")),
         ("integer", lambda x: re.fullmatch(r"-?\d+", x) is not None),
         ("decimal", lambda x: re.fullmatch(r"-?\d+(\.\d+)?", x) is not None),
         ("timestamp", lambda x: re.fullmatch(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d.*", x) is not None and pd(x) is not None),
         ("date", lambda x: re.fullmatch(r"\d{4}-\d\d-\d\d", x) is not None and pd(x) is not None)]
TYPE_OK = dict(TYPES)
def infer(vals):
    v = [x for x in vals if x != ""]
    if not v: return "text"
    for name, ok in TYPES:
        if sum(1 for x in v if ok(x)) >= 0.99 * len(v): return name
    return "text"
ACCEPT = {("servicetitan.jobs", "jobStatus"): ["Scheduled", "Dispatched", "Working", "Hold", "Completed", "Canceled"],
          ("callrail.calls", "answer_status"): ["answered", "missed", "voicemail"],
          ("servicetitan.membership_status_changes", "toStatus"): ["Active", "Suspended", "Expired", "Canceled", "Deleted"]}
contract = {}
for (did, src, f, key, tf, bind, grain) in DS:
    H = raw[did]["h"]; body = raw[did]["rows"]
    req = {H[0]} | ({tf} if tf in H else set())
    cols = [dict(n=c, t=infer([r[i] if i < len(r) else "" for _, r in body]), req=c in req, accept=ACCEPT.get((did, c)))
            for i, c in enumerate(H)]
    contract[did] = cols
    good = []
    for ln, r in body:
        fails = []
        if len(r) != len(H): fails.append(dict(col="(row)", rule="%d fields" % len(H), got="%d fields" % len(r)))
        for c, v in zip(cols, r):
            if v == "":
                if c["req"]: fails.append(dict(col=c["n"], rule="required", got="empty"))
            elif c["t"] != "text" and not TYPE_OK[c["t"]](v): fails.append(dict(col=c["n"], rule=c["t"], got=v))
            elif c["accept"] and v not in c["accept"]: fails.append(dict(col=c["n"], rule="one of " + ", ".join(c["accept"]), got=v))
        if fails: rejected[did].append(dict(line=ln, text=",".join(r), fails=fails))
        else: good.append((ln, r))
    raw[did]["rows"] = good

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

# What a failed or late attempt leaves behind is the source's own message and a log of
# what the platform did about it. Nothing here is explanation written after the fact.
FAILED = {"st": {date(2026, 10, 21): ("HTTP 503 Service Unavailable  GET /jpm/v2/tenant/8841207/jobs",
                    [(0, "attempt", "Attempt 1 failed: HTTP 503"), (10, "attempt", "Attempt 2 failed: HTTP 503"),
                     (41, "attempt", "Attempt 3 failed: HTTP 503"), (41, "stop", "Stopped after 3 attempts (failure policy)")])},
          "ga": {date(2026, 11, 3): ("400 invalid_grant: Token has been expired or revoked",
                    [(0, "attempt", "Attempt 1 failed: 400 invalid_grant"), (2, "stop", "Not retried: credentials are not accepted"),
                     (2, "notify", "Owner notified by email")]),
                 date(2026, 11, 4): ("400 invalid_grant: Token has been expired or revoked",
                    [(0, "attempt", "Attempt 1 failed: 400 invalid_grant"), (2, "notify", "Owner notified by email")])}}
LATE_AT = {("st", date(2026, 11, 27)): ("05:47", [(-227, "attempt", "Attempt 1 failed: HTTP 503, Retry-After 12600"),
                                                  (-17, "attempt", "Attempt 2 failed: HTTP 503"), (0, "attempt", "Attempt 3 succeeded")]),
           ("ga", date(2026, 11, 5)): ("09:41", [(-3, "config", "Connection re-authorised", "om"),
                                                 (0, "attempt", "Sync resumed from the last success, 2026-11-01")])}

def log(r, minutes, kind, text, by=None, base=None):
    r["ev"].append(dict(t=(base or r["at"]) + timedelta(minutes=minutes), k=kind, x=text, by=PEOPLE[by] if by else None))
runs = []            # every arrival or failed attempt
slots = []           # every expectation
def add_run(src, at, covers, **kw):
    r = dict(src=src, at=at, covers=covers, parts=[], state="loaded", by="sys", how=SRCI[src]["how"],
             due=None, error="", file="", kind="scheduled", ev=[], notes=[])
    r.update(kw); runs.append(r); return r

sched = {}           # src -> [(run, covers_through_date)] successful, ascending
# daily API sources
for s in ("st", "cr", "ga", "lsa", "qb"):
    S = SRCI[s]; ok = []
    b = add_run(s, dt(ONB, "14:%02d" % (5 + 7 * len(sched))), (None, ONB - timedelta(days=1)), kind="backfill", by="ops")
    ok.append((b, ONB - timedelta(days=1)))
    last_ok = ONB - timedelta(days=1)
    for d in days(ONB + timedelta(days=1), NOW.date()):
        due = dt(d, S["due"])
        if due > NOW: continue
        if d in FAILED.get(s, {}):
            fr = add_run(s, due + timedelta(minutes=41 if s == "st" else 2), (last_ok + timedelta(days=1), d - timedelta(days=1)),
                         state="failed", due=due, error=FAILED[s][d][0])
            for e in FAILED[s][d][1]: log(fr, e[0], e[1], e[2], base=due)
            slots.append(dict(src=s, due=due, st="recovered", run=fr, at=None)); continue
        late = LATE_AT.get((s, d))
        at = dt(d, late[0]) if late else due + timedelta(minutes=rnd.randint(3, 11))
        r = add_run(s, at, (last_ok + timedelta(days=1), d - timedelta(days=1)), due=due)
        for e in (late[1] if late else []): log(r, e[0], e[1], e[2], e[3] if len(e) > 3 else None)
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
            file="angi_leads_all_time.csv")
ok.append((b, date(2026, 9, 6)))
mon = date(2026, 9, 14)
while True:
    due = dt(mon, "12:00"); cov = (mon - timedelta(days=7), mon - timedelta(days=1))
    if due > NOW:
        if mon > NOW.date() + timedelta(days=14): break
        slots.append(dict(src="angi", due=due, st="upcoming", run=None, at=None)); mon += timedelta(days=7); continue
    at, st, state = dt(mon, "%02d:%02d" % (rnd.randint(8, 11), rnd.randint(0, 59))), "ontime", "loaded"
    if mon == date(2026, 11, 30): at, st = datetime(2026, 12, 2, 10, 14), "late"
    r = add_run("angi", at, cov, due=due, by="om",
                file="angi_leads_%s_%s.csv" % (cov[0].isoformat(), cov[1].isoformat()))
    if mon == date(2026, 11, 30):
        log(r, 0, "notify", "Deadline passed. Reminder sent to the owner", base=due)
        log(r, 21 * 60, "notify", "Reminder sent to the owner", base=due)
    if mon == date(2026, 10, 12):
        r["drift"] = "missing column: cost · unexpected column: lead_fee"
        log(r, 0, "hold", "Held: columns do not match the contract (missing cost, unexpected lead_fee)")
        log(r, int((datetime(2026, 10, 12, 15, 20) - at).total_seconds() // 60), "config", "Column alias added to the contract: lead_fee -> cost", "ops")
        log(r, int((datetime(2026, 10, 12, 15, 20) - at).total_seconds() // 60), "release", "Released and loaded", "ops")
    ok.append((r, cov[1])); slots.append(dict(src="angi", due=due, st=st, run=r, at=at)); mon += timedelta(days=7)
sched["angi"] = ok

# Payroll: biweekly register dropped on SFTP the Monday after the period ends
ends = sorted({pd(r[2]) for _, r in raw["quickbooks.payroll"]["rows"]})
ok = []
hist = [e for e in ends if e < ONB]
b = add_run("pay", dt(ONB + timedelta(days=1), "11:40"), (None, hist[-1]), kind="backfill", by="bk",
            file="payroll_register_2023-12_2026-09.csv")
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
                kind="backfill" if due is None else "scheduled", file="Ridgeline Profit and Loss %s.xlsx" % cut.strftime("%b %Y"))
    if st == "late":
        log(r, 0, "notify", "Deadline passed. Reminder sent to the owner", base=due)
        log(r, 3 * 1440, "notify", "Reminder sent to the owner", base=due)
        r["notes"].append(dict(by=PEOPLE["bk"], at=at + timedelta(minutes=3), text="October close ran late, we were waiting on the Synchrony statement."))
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
                file="Ridgeline offline marketing / Spend")
    log(r, 0, "attempt", "Sheet changed since the last read: %d rows now" % n)
    r["n"] = n; ok.append((r, n))
    if due: slots.append(dict(src="off", due=due, st=st, run=r, at=at))
present = sorted({sheet_month(r[0]).isoformat()[:7] for _, r in sheet_rows})
slots.append(dict(src="off", due=datetime(2026, 12, 3, 17, 0), st="overdue", run=None, at=None, last=ok[-1][0],
                  rule="offline.spend has a row for every month", period="2026-11", present=present))
slots.append(dict(src="off", due=datetime(2027, 1, 3, 17, 0), st="upcoming", run=None, at=None))
sched["off"] = ok

# ------------------------------------------------------------------ assign rows to deliveries
CR_REACH = date(2024, 8, 8)       # CallRail keeps 25 months; older calls only exist in an export file
crh = add_run("cr", dt(ONB + timedelta(days=1), "09:12"), (None, CR_REACH - timedelta(days=1)), kind="backfill", by="gm", how="upload",
              file="callrail_calls_export_2023-12-01_2024-08-07.csv")
crh["notes"].append(dict(by=PEOPLE["gm"], at=crh["at"] + timedelta(minutes=6),
    text="CallRail only keeps 25 months. This is the export our old agency had, it covers the part the API cannot reach."))
resend = add_run("cr", datetime(2026, 12, 5, 8, 47), (date(2023, 12, 1), date(2026, 12, 4)), kind="unscheduled", by="om", how="upload",
                 file="calls_2025-07_RESEND.csv", state="duplicate")

deliveries = []
def add_dlv(run, did, rows, **kw):
    d = dict(run=run, ds=did, rows=rows, rej=0, state="loaded", lo=None, hi=None)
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
add_dlv(resend, "callrail.calls", 0, state="duplicate", lo=date(2023, 12, 1), hi=date(2026, 12, 4))
resend["read"] = len(raw["callrail.calls"]["rows"]); resend["dupes"] = resend["read"]

# rejected rows belong to the backfill that carried them
held_dlv = {}
for did, rr in rejected.items():
    b = next(d for d in deliveries if d["ds"] == did and d["run"]["kind"] == "backfill")
    b["rej"] = len(rr); b["state"] = "partial"; held_dlv[did] = b
# schema drift noticed on one ordinary night
dr = next(d for d in deliveries if d["ds"] == "servicetitan.jobs" and d["run"]["at"].date() == date(2026, 11, 12))
dr["run"]["drift"] = "unexpected field: priority (servicetitan.jobs)"
log(dr["run"], 0, "check", "Unexpected field priority on servicetitan.jobs: ignored (unknown fields policy: ignore and report)")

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
# A build reports the same counters for every step of the same kind: a join says how
# many rows found a partner, a collapse how many rows it folded, a mapping how many
# distinct values it rewrote. Nothing below is prose about the data.
def step(op, text, *counts):
    return dict(op=op, text=text, counts=[dict(k=c[0], n=c[1], f=(c[2] if len(c) > 2 else None)) for c in counts])
def checks_for(cols, rows, spec):
    out = []
    for rule in spec:
        kind, cname = rule[0], rule[1]; i = cols.index(cname); sev = rule[-1]
        if kind == "unique":
            seen = Counter(r["v"][i] for r in rows); fail = sum(n - 1 for n in seen.values() if n > 1); f = None
            txt = "unique(%s)" % cname
        elif kind == "not_null":
            fail = sum(1 for r in rows if r["v"][i] in ("", None)); f = [i, "(empty)"]; txt = "not_null(%s)" % cname
        else:
            fail = sum(1 for r in rows if r["v"][i] not in rule[2]); f = None; txt = "accepted(%s in %s)" % (cname, ", ".join(rule[2]))
        out.append(dict(rule=txt, sev=sev, fail=fail, of=len(rows), f=f if fail else None))
    return out
def mapped(pairs):
    """pairs of (value in, value out) -> distinct values seen, rewritten, passed through"""
    d = {}
    for a, b in pairs: d[a] = b
    return len(d), sum(1 for a, b in d.items() if a != b), sum(1 for a, b in d.items() if a == b)

# customer: collapse to one row per household (name AND street), first record wins
cust = [c for c in cust if ("servicetitan.customers", c["id"]) in row_dlv]
grp = defaultdict(list)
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
C = ["customer_key", "name", "type", "first_seen", "street", "zip", "phones", "records_merged", "source_ids"]
model(id="customer", name="Customer", grain="One row per household", key=False,
      desc="The people Ridgeline serves. The same household entered twice is folded into one row.",
      inputs=["servicetitan.customers", "servicetitan.customer_contacts"], cols=C, rows=rows,
      steps=[step("from", "servicetitan.customers", ("rows read", len(cust))),
             step("join", "servicetitan.customer_contacts on customerId, phones only",
                  ("with a phone", sum(1 for r in rows if r["v"][6]), [6, ">0"]), ("without", sum(1 for r in rows if not r["v"][6]), [6, "=0"])),
             step("collapse", "key lower(name), lower(address.street) · first by createdOn",
                  ("keys out", len(rows)), ("keys holding more than one row", len(merged), [7, ">1"]), ("rows folded into another", len(cust) - len(rows)))],
      checks=checks_for(C, rows, [("unique", "customer_key", "stop"), ("not_null", "zip", "warn"), ("accepted", "type", ["Residential", "Commercial"], "warn")]),
      config="""model customer {
    from      servicetitan.customers
    join      servicetitan.customer_contacts on customerId   # phones only
    key       lower(name), lower(address.street)
    collapse  first by createdOn
    keep      source_ids = every id folded into the key
    check     unique(customer_key)                 on fail stop
    check     not_null(zip)                        on fail warn
    check     accepted(type in Residential, Commercial)  on fail warn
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
    how = "name" if pn else None
    if not pn and len(cands) == 1: pn, how = cands[0], "surname"
    if pn: used.add(pn)
    lin = [("servicetitan.technicians", t["id"])]
    if pn: lin.append(("quickbooks.payroll", last_pay[pn]["Employee"] + " " + last_pay[pn]["Pay Period End"]))
    rows.append(dict(t=pd(t["hireDate"]) or date.min, v=["T-" + t["id"], t["name"], t["role"], t["hireDate"][:10], pn or "", how or "unmatched",
                     t["active"] == "true"], lin=lin))
only = sorted(n for n in last_pay if n not in used)
C = ["technician_key", "name", "role", "hire_date", "payroll_name", "matched_on", "active"]
model(id="technician", name="Technician", grain="One row per field technician", key=False,
      desc="The ServiceTitan technician list, matched to the payroll register, which shares no key with it.",
      inputs=["servicetitan.technicians", "quickbooks.payroll"], cols=C, rows=rows,
      steps=[step("from", "servicetitan.technicians", ("rows read", len(techs))),
             step("collapse", "quickbooks.payroll · key Employee · last by Pay Period End", ("keys out", len(last_pay))),
             step("match", "quickbooks.payroll · rule 1: name = flip(Employee) · rule 2: surname, when unique",
                  ("matched by rule 1", sum(1 for r in rows if r["v"][5] == "name"), [5, "name"]),
                  ("matched by rule 2", sum(1 for r in rows if r["v"][5] == "surname"), [5, "surname"]),
                  ("unmatched here", sum(1 for r in rows if r["v"][5] == "unmatched"), [5, "unmatched"]),
                  ("unmatched on the other side", len(only), dict(keys=only, of="quickbooks.payroll · Employee")))],
      checks=checks_for(C, rows, [("unique", "technician_key", "stop"), ("not_null", "payroll_name", "warn")]),
      config="""model technician {
    from      servicetitan.technicians
    match     quickbooks.payroll (collapse last by Pay Period End)
              on   name = flip(Employee)                    # "Sanchez, Robert" -> "Robert Sanchez"
              else surname(name) = surname(Employee) when unique
    unmatched keep, both sides
    check     unique(technician_key)               on fail stop
    check     not_null(payroll_name)               on fail warn
}""")
tech_name = {t["id"]: t["name"] for t in techs}

# job: one row per job, with the type as the business means it
appt_job = {a["id"]: a["jobId"] for a in appt}; first_asg = {}
for a in asg:
    j = appt_job.get(a["appointmentId"])
    if j and j not in first_asg: first_asg[j] = a
rows = []; renamed = 0
for j in jobs:
    if not delivered("servicetitan.jobs", j["id"]): continue
    rawt = jt.get(j["jobTypeId"], ""); can = CANON.get(rawt, rawt)
    renamed += can != rawt
    a = first_asg.get(j["id"])
    lin = [("servicetitan.jobs", j["id"]), ("servicetitan.job_types", j["jobTypeId"]), ("servicetitan.customers", j["customerId"])]
    if a and delivered("servicetitan.appointment_assignments", a["id"]): lin.append(("servicetitan.appointment_assignments", a["id"]))
    rows.append(dict(t=pd(j["scheduledDate"]) or date.min, v=[j["id"], j["jobNumber"], j["scheduledDate"][:10], j["jobStatus"], can, rawt,
        trade_of(can), line_of(can), j["businessUnit"], CAMP.get(j["campaignId"], ""), cust_key.get(j["customerId"], ""),
        tech_name.get(a["technicianId"], "") if a else "", bool(j["invoiceId"])], lin=lin, camp=j["campaignId"]))
# Three things the source does not carry and the measures need. Worked out per address, in date order:
#  - the kind of work: commercial is a customer type, so it overrides the job type
#  - which visit a warranty callback belongs to: the last one at the address in the 30 days before it
#  - which visit set a replacement lead: the last service or maintenance visit in the 30 days before an estimate
ctype = {c["id"]: c["type"] for c in recs("servicetitan.customers")}
def kind_of(n, cid):
    if ctype.get(cid) == "Commercial": return "Commercial"
    if "Maintenance" in n: return "Maintenance"
    return "Replacement" if any(k in n for k in ("Replacement", "Install", "Repipe")) else "Service & repair"
visits = defaultdict(list)
for j in jobs:
    d = pd(j["scheduledDate"])
    if j["jobStatus"] == "Completed" and d: visits[j["locationId"]].append((d, j["id"], jt.get(j["jobTypeId"], "?")))
for v in visits.values(): v.sort()
caused = set(); set_lead = set(); jraw = {j["id"]: j for j in jobs}
for j in jobs:
    if jt.get(j["jobTypeId"]) != "Warranty Callback": continue
    d = pd(j["scheduledDate"])
    prior = [x for x in visits.get(j["locationId"], []) if x[1] != j["id"] and x[2] != "Warranty Callback" and d and 0 < (d - x[0]).days <= 30]
    if prior: caused.add(prior[-1][1])
for e in recs("servicetitan.estimates"):
    j = jraw.get(e["jobId"]); d = pd(e["createdOn"])
    if not j or not d: continue
    prior = [x for x in visits.get(j["locationId"], []) if x[1] != j["id"] and 0 <= (d - x[0]).days <= 30
             and kind_of(x[2], j["customerId"]) in ("Service & repair", "Maintenance") and x[2] != "Warranty Callback"]
    if prior: set_lead.add(prior[-1][1])
job_kind = {}
for r in rows:
    j = jraw[r["v"][0]]; job_kind[j["id"]] = kind_of(jt.get(j["jobTypeId"], "?"), j["customerId"])
    r["v"] += [job_kind[j["id"]], j["id"] in caused, j["id"] in set_lead]
C = ["job_id", "job_number", "date", "status", "job_type", "job_type_as_entered", "trade", "line", "unit", "channel", "customer_key", "lead_technician", "invoiced",
     "work_kind", "caused_callback", "set_replacement_lead"]
JT_ALIASES = sorted({(r["v"][5], r["v"][4]) for r in rows if r["v"][5] != r["v"][4]})
mt = mapped((r["v"][5], r["v"][4]) for r in rows); mc = mapped((r["camp"], r["v"][9] or r["camp"]) for r in rows)
model(id="job", name="Job", grain="One row per job", key=True,
      desc="Every job, with its type spelled one way, its trade and line worked out, and its channel named the way the business names it. No amounts: money is on Invoice line.",
      inputs=["servicetitan.jobs", "servicetitan.job_types", "servicetitan.appointment_assignments", "customer"], cols=C, rows=rows,
      steps=[step("from", "servicetitan.jobs", ("rows read", len(rows))),
             step("join", "servicetitan.job_types on jobTypeId", ("matched", sum(1 for r in rows if r["v"][5])), ("no match", sum(1 for r in rows if not r["v"][5]))),
             step("join", "servicetitan.appointment_assignments via appointments · first by assignedOn",
                  ("matched", sum(1 for r in rows if r["v"][11])), ("no match", sum(1 for r in rows if not r["v"][11]), [11, "(empty)"])),
             step("join", "customer on customerId in source_ids", ("matched", sum(1 for r in rows if r["v"][10])), ("no match", sum(1 for r in rows if not r["v"][10]), [10, "(empty)"])),
             step("map", "job_type = lookup(job_types.name, job_type_aliases)", ("distinct values in", mt[0]), ("rewritten by the table", mt[1]),
                  ("passed through", mt[2]), ("rows rewritten", renamed)),
             step("map", "channel = lookup(campaignId, channel_by_campaign)", ("distinct values in", mc[0]), ("mapped", mc[0] - sum(1 for r in rows if not r["v"][9] and 0)),
                  ("not in the table", len({r["camp"] for r in rows if not r["v"][9]}), [9, "(empty)"])),
             step("map", "work_kind = Commercial by customer type, else by job type",
                  *[(k, sum(1 for r in rows if r["v"][13] == k), [13, k]) for k in ("Service & repair", "Maintenance", "Replacement", "Commercial")]),
             step("link", "caused_callback = last visit at the address in the 30 days before a Warranty Callback",
                  ("callbacks", sum(1 for r in rows if r["v"][4] == "Warranty Callback")), ("visits marked", sum(1 for r in rows if r["v"][14]), [14, "yes"])),
             step("link", "set_replacement_lead = last service or maintenance visit in the 30 days before an estimate at the address",
                  ("visits marked", sum(1 for r in rows if r["v"][15]), [15, "yes"]))],
      checks=checks_for(C, rows, [("unique", "job_id", "stop"), ("not_null", "channel", "warn"), ("not_null", "lead_technician", "warn"),
                                  ("accepted", "trade", ["HVAC", "Plumbing"], "warn"),
                                  ("accepted", "work_kind", ["Service & repair", "Maintenance", "Replacement", "Commercial"], "warn")]),
      config="""model job {
    from      servicetitan.jobs
    join      servicetitan.job_types on jobTypeId
    join      servicetitan.appointment_assignments via appointments, first by assignedOn
    join      customer on customerId in source_ids
    map       job_type  = lookup(job_types.name, table: job_type_aliases, else: keep)
    map       trade     = by_keyword(job_type, table: trade_keywords)
    map       line      = "Install" when job_type ~ Replacement|Install|Repipe else "Service"
    map       channel   = lookup(campaignId, table: channel_by_campaign)
    map       work_kind = "Commercial" when customer.type = Commercial, "Maintenance" when job_type ~ Maintenance,
                          "Replacement" when job_type ~ Replacement|Install|Repipe, else "Service & repair"
    link      caused_callback      = last visit at locationId within 30 days before a Warranty Callback
    link      set_replacement_lead = last Service & repair or Maintenance visit at locationId within 30 days before an estimate
    key       id
    check     unique(job_id)                       on fail stop
    check     not_null(channel)                    on fail warn
    check     not_null(lead_technician)            on fail warn
    check     accepted(trade in HVAC, Plumbing)    on fail warn
    check     accepted(work_kind in Service & repair, Maintenance, Replacement, Commercial)  on fail warn
}""")
for r in rows:
    if not r["v"][9]: r["v"][9] = "Unattributed"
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
    rows.append(dict(t=inv_day.get(it["invoiceId"]) or date.min, v=[it["id"], it["invoiceId"], iv["job.id"] if iv and j else "", (iv or {}).get("invoiceDate", "")[:10],
        s, it["description"], num(it["quantity"]), num(it["total"]), num(it["totalCost"]), tech_name.get(it["technicianId"], ""),
        can, trade_of(can) if can else "", ln, CAMP.get(j["campaignId"], "Unattributed") if j else "", fl(it["total"]) < 0], lin=lin))
first_day = {}
for i in inv:
    d = pd(i["invoiceDate"]); c = i["customer.id"]
    if d and fl(i["subTotal"]) > 0 and (c not in first_day or d < first_day[c]): first_day[c] = d
inv_of_job = {}
for i in inv: inv_of_job.setdefault(i["job.id"], pd(i["invoiceDate"]))
for r in rows:
    j = job_by_id.get(r["v"][2]) if r["v"][2] else None
    fdy = first_day.get(j["customerId"]) if j else None
    r["v"] += [job_kind.get(j["id"], "") if j else "", bool(j and fdy and inv_of_job.get(j["id"]) == fdy)]
C = ["line_id", "invoice_id", "job_id", "date", "sku", "description", "quantity", "revenue", "cost", "technician", "job_type", "trade", "line", "channel", "is_refund",
     "work_kind", "first_job"]
model(id="invoice_line", name="Invoice line", grain="One row per invoice line", key=True,
      desc="Each line billed, with its price and cost, carrying the job, technician, trade, line and channel it belongs to. Revenue and margin are measured here.",
      inputs=["servicetitan.invoice_items", "servicetitan.invoices", "job", "technician"], cols=C, rows=rows,
      steps=[step("from", "servicetitan.invoice_items", ("rows read", len(rows))),
             step("join", "servicetitan.invoices on invoiceId", ("matched", sum(1 for r in rows if r["v"][3])), ("no match", sum(1 for r in rows if not r["v"][3]))),
             step("join", "job on invoices.job.id", ("matched", sum(1 for r in rows if r["v"][2])), ("no match", sum(1 for r in rows if not r["v"][2]), [2, "(empty)"])),
             step("join", "technician on technicianId", ("matched", sum(1 for r in rows if r["v"][9])), ("no match", sum(1 for r in rows if not r["v"][9]), [9, "(empty)"])),
             step("map", "is_refund = total < 0", ("true", sum(1 for r in rows if r["v"][14]), [14, "yes"]), ("false", sum(1 for r in rows if not r["v"][14]))),
             step("map", "first_job = the job's invoice is the customer's first with an amount", ("true", sum(1 for r in rows if r["v"][16]), [16, "yes"]),
                  ("false", sum(1 for r in rows if not r["v"][16])))],
      checks=checks_for(C, rows, [("unique", "line_id", "stop"), ("not_null", "job_id", "warn"), ("not_null", "technician", "warn"), ("not_null", "cost", "warn")]),
      config="""model invoice_line {
    from      servicetitan.invoice_items
    join      servicetitan.invoices on invoiceId
    join      job on invoices.job.id
    join      technician on technicianId
    map       date      = invoices.invoiceDate
    map       line      = "Membership" when sku ~ ^MEM, "Install" when sku[1] = I, else "Service"
    map       is_refund = total < 0
    map       work_kind = job.work_kind
    map       first_job = invoices.invoiceDate = min(invoiceDate) of the customer's invoices with subTotal > 0
    key       id
    check     unique(line_id)                      on fail stop
    check     not_null(job_id)                     on fail warn
    check     not_null(technician)                 on fail warn
    check     not_null(cost)                       on fail warn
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
CALL_CH = dict(SRC_CH); CALL_CH[""] = "Unattributed: no session"; CALL_CH["Direct"] = "Unattributed: unknown origin"
for c in calls:
    if not delivered("callrail.calls", c["id"]): continue
    d = pd(c["start_time"]); ph = re.sub(r"\D", "", c["customer_phone_number"])[-10:]
    ch = CALL_CH.get(c["source"], "")
    lin = [("callrail.calls", c["id"])]; m = ph_cust.get(ph); jid, lag, st = "", None, "no customer"
    if m:
        lin.append(("servicetitan.customer_contacts", m[1])); st = "no job in window"
        for jd, j in jobs_by_cust.get(m[0], []):
            if d <= jd <= d + timedelta(days=WINDOW):
                jid, lag, st = j, (jd - d).days, "matched"
                if delivered("servicetitan.jobs", j): lin.append(("servicetitan.jobs", j))
                break
    mstat[st] += 1
    rows.append(dict(t=d, v=[c["id"], c["start_time"][:16].replace("T", " "), ch, c["answer_status"], int(c["duration"] or 0),
        c["first_call"] == "true", "Booked Appointment" in c["tags"], (c["agent_email"] or "").split("@")[0], cust_key.get(m[0], "") if m else "", jid, lag, st],
        lin=lin, src=c["source"]))
C = ["call_id", "started", "channel", "answer_status", "seconds", "first_call", "booked_tag", "answered_by", "customer_key", "job_id", "days_to_job", "job_match"]
mc = mapped((r["src"], r["v"][2] or r["src"]) for r in rows)
model(id="call", name="Call", grain="One row per inbound call", key=False,
      desc="Every call, with its channel, and the job it led to where one can be found. CallRail and ServiceTitan share no key.",
      inputs=["callrail.calls", "servicetitan.customer_contacts", "job"], cols=C, rows=rows,
      steps=[step("from", "callrail.calls", ("rows read", len(rows))),
             step("map", "channel = lookup(source, channel_by_source)", ("distinct values in", mc[0]), ("mapped", mc[0] - len({r["src"] for r in rows if not r["v"][2]})),
                  ("not in the table", len({r["src"] for r in rows if not r["v"][2]}), [2, "(empty)"])),
             step("match", "customer on last10(customer_phone_number) = last10(contacts.value)",
                  ("matched", len(rows) - mstat["no customer"]), ("unmatched", mstat["no customer"], [11, "no customer"])),
             step("match", "job on customer · first where createdOn in [start_time, start_time + 30d]",
                  ("matched", mstat["matched"], [11, "matched"]), ("unmatched", mstat["no job in window"], [11, "no job in window"]),
                  ("not attempted (no customer)", mstat["no customer"]))],
      checks=checks_for(C, rows, [("unique", "call_id", "stop"), ("not_null", "channel", "warn"), ("accepted", "answer_status", ["answered", "missed", "voicemail"], "warn")]),
      config="""model call {
    from      callrail.calls
    map       channel = lookup(source, table: channel_by_source)
    match     customer on last10(customer_phone_number) = last10(contacts.value)
    match     job on customer, first where createdOn in [start_time, start_time + 30d]
    unmatched keep, with job_match = the step that found nothing
    key       id
    check     unique(call_id)                      on fail stop
    check     not_null(channel)                    on fail warn
    check     accepted(answer_status in answered, missed, voicemail)  on fail warn
}""")

# lead: four source shapes, one row per lead
rows = []; br = Counter(); n_repeat = 0
for c in calls:
    if not delivered("callrail.calls", c["id"]): continue
    if c["first_call"] != "true": n_repeat += 1; continue
    br["calls"] += 1
    rows.append(dict(t=pd(c["start_time"]), v=["call:" + c["id"], c["start_time"][:16].replace("T", " "), "Phone call", SRC_CH.get(c["source"], "Unattributed"), None,
        c["answer_status"] == "answered", "Booked Appointment" in c["tags"]], lin=[("callrail.calls", c["id"])]))
for f_ in forms:
    if not delivered("callrail.form_submissions", f_["form_submission_id"]): continue
    br["forms"] += 1
    rows.append(dict(t=pd(f_["submitted_at"]), v=["form:" + f_["form_submission_id"], f_["submitted_at"][:16].replace("T", " "), "Web form",
        SRC_CH.get(f_["source"], "Unattributed"), None, None, None], lin=[("callrail.form_submissions", f_["form_submission_id"])]))
for l in lsa:
    k = l["local_services_lead.id"]
    if not delivered("google_lsa.leads", k): continue
    br["lsa"] += 1
    rows.append(dict(t=pd(l["local_services_lead.creation_date_time"]), v=["lsa:" + k, l["local_services_lead.creation_date_time"][:16], "Purchased lead",
        "Local Services", num(l["ls_api.lead_price"]) if l["local_services_lead.lead_charged"] == "true" else 0.0, l["_contacted"] == "true", None],
        lin=[("google_lsa.leads", k)]))
for m in mkt:
    if not delivered("angi.leads", m["lead_id"]): continue
    br["angi"] += 1
    rows.append(dict(t=pd(m["date"]), v=["angi:" + m["lead_id"], m["date"], "Purchased lead", "Angi", num(m["cost"]), m["contacted"] == "true", None],
        lin=[("angi.leads", m["lead_id"])]))
C = ["lead_key", "at", "kind", "channel", "cost", "contacted", "booked_tag"]
model(id="lead", name="Lead", grain="One row per lead", key=True,
      desc="First-time callers, web forms, Local Services leads and Angi leads in one shape, so channels can be compared at all.",
      inputs=["callrail.calls", "callrail.form_submissions", "google_lsa.leads", "angi.leads"], cols=C, rows=rows,
      steps=[step("union", "callrail.calls where first_call", ("rows read", br["calls"] + n_repeat), ("kept", br["calls"]), ("dropped by the filter", n_repeat)),
             step("union", "callrail.form_submissions", ("rows read", br["forms"])),
             step("union", "google_lsa.leads · cost = lead_price when lead_charged", ("rows read", br["lsa"])),
             step("union", "angi.leads · cost = cost", ("rows read", br["angi"])),
             step("key", "source + ':' + id", ("rows out", len(rows)))],
      checks=checks_for(C, rows, [("unique", "lead_key", "stop"), ("not_null", "channel", "warn"), ("not_null", "contacted", "warn")]),
      config="""model lead {
    union
      callrail.calls             where first_call          kind "Phone call"
      callrail.form_submissions                            kind "Web form"
      google_lsa.leads           cost = lead_price when lead_charged   kind "Purchased lead"
      angi.leads                 cost = cost               kind "Purchased lead"
    map       channel = lookup(source, table: channel_by_source)
    key       source + ":" + id
    check     unique(lead_key)                     on fail stop
    check     not_null(channel)                    on fail warn
    check     not_null(contacted)                  on fail warn
}""")

# spend item: what was paid, in whatever grain the source knows
rows = []; br = Counter()
for a in ads:
    k = a["segments.date"] + " " + a["campaign.name"]
    if not delivered("google_ads.campaign_daily", k): continue
    br["ads"] += 1
    ch = "Local Services" if a["campaign.advertising_channel_type"] == "LOCAL_SERVICES" else "Google Ads"
    rows.append(dict(t=pd(a["segments.date"]), v=["ads:" + k, a["segments.date"], "day", ch, a["campaign.name"], round(int(a["metrics.cost_micros"]) / 1e6, 2), "google_ads.campaign_daily"],
        lin=[("google_ads.campaign_daily", k)]))
for m in mkt:
    if not delivered("angi.leads", m["lead_id"]): continue
    br["angi"] += 1
    rows.append(dict(t=pd(m["date"]), v=["angi:" + m["lead_id"], m["date"], "day", "Angi", m["task"], num(m["cost"]), "angi.leads"], lin=[("angi.leads", m["lead_id"])]))
CHN = {"direct mail": "Direct mail", "dm": "Direct mail", "truck wrap": "Truck wrap", "truck wraps": "Truck wrap", "radio": "Radio"}
fmts = Counter("yyyy-MM-dd" if pd(r[0]) else "MMM yyyy" for _, r in sheet_rows)
for ln, r in sheet_rows:
    rows.append(dict(t=sheet_month(r[0]), v=["sheet:row " + str(ln), sheet_month(r[0]).isoformat()[:7], "month", "Offline print", CHN.get(r[1].strip().lower(), r[1]) + ": " + r[2],
        num(r[3]), "offline.spend"], lin=[("offline.spend", "row " + str(ln))]))
mo = mapped((r[1], CHN.get(r[1].strip().lower(), r[1])) for _, r in sheet_rows)
C = ["spend_key", "period", "grain", "channel", "campaign", "spend", "source"]
model(id="spend_item", name="Spend item", grain="One row per amount paid", key=True,
      desc="Advertising money from the Google Ads report, the Angi export and the offline sheet, in one shape and one unit. Each row keeps the grain its source knows.",
      inputs=["google_ads.campaign_daily", "angi.leads", "offline.spend"], cols=C, rows=rows,
      steps=[step("union", "google_ads.campaign_daily · spend = cost_micros / 1e6 · grain day", ("rows read", br["ads"])),
             step("union", "angi.leads · spend = cost · grain day", ("rows read", br["angi"])),
             step("union", "offline.spend · spend = Amount · grain month", ("rows read", len(sheet_rows))),
             step("map", "period = parse(Month, 'yyyy-MM-dd' | 'MMM yyyy')", *[("parsed as " + k, v) for k, v in fmts.most_common()], ("not parsed", 0)),
             step("map", "channel = lookup(Channel, offline_channel_aliases)", ("distinct values in", mo[0]), ("rewritten by the table", mo[1]), ("passed through", mo[2])),
             step("key", "source + ':' + key", ("rows out", len(rows)))],
      checks=checks_for(C, rows, [("unique", "spend_key", "stop"), ("not_null", "spend", "warn"), ("accepted", "grain", ["day", "month"], "stop")]),
      config="""model spend_item {
    union
      google_ads.campaign_daily  spend = cost_micros / 1e6      grain day
          channel = "Local Services" when channel_type = LOCAL_SERVICES else "Google Ads"
      angi.leads                 spend = cost                   grain day
      offline.spend              spend = Amount                 grain month
          period  = parse(Month, "yyyy-MM-dd" | "MMM yyyy")
          channel = lookup(Channel, table: offline_channel_aliases, else: keep)
    key       source + ":" + key
    check     unique(spend_key)                    on fail stop
    check     not_null(spend)                      on fail warn
    check     accepted(grain in day, month)        on fail stop
}""")

# membership: status history collapsed to where each agreement stands now
by_m = defaultdict(list)
for m in msc:
    if delivered("servicetitan.membership_status_changes", m["id"]): by_m[m["membershipId"]].append(m)
rows = []
for mid, ev in by_m.items():
    ev.sort(key=lambda m: (m["statusChangeAsOf"], int(m["id"]))); last, first = ev[-1], ev[0]
    rows.append(dict(t=pd(last["statusChangeAsOf"]), v=["M-" + mid, cust_key.get(last["customerId"], ""), last["plan"], last["toStatus"], last["statusChangeAsOf"],
        first["statusChangeAsOf"], num(first["price"]), last["billingFrequency"], ("M-" + first["renewedFromMembershipId"]) if first["renewedFromMembershipId"] else "", len(ev)],
        lin=[("servicetitan.membership_status_changes", m["id"]) for m in ev]))
C = ["membership_key", "customer_key", "plan", "status", "status_since", "sold_on", "price", "billing", "renewed_from", "changes"]
nin = sum(len(v) for v in by_m.values())
model(id="membership", name="Membership", grain="One row per agreement", key=False,
      desc="Where each service agreement stands today, worked out from its history of status changes. The source delivers changes, not agreements, and no end date.",
      inputs=["servicetitan.membership_status_changes", "customer"], cols=C, rows=rows,
      steps=[step("from", "servicetitan.membership_status_changes", ("rows read", nin)),
             step("collapse", "key membershipId · last by statusChangeAsOf", ("keys out", len(rows)),
                  ("keys holding more than one row", sum(1 for r in rows if r["v"][9] > 1), [9, ">1"]), ("rows folded into another", nin - len(rows))),
             step("join", "customer on customerId in source_ids", ("matched", sum(1 for r in rows if r["v"][1])), ("no match", sum(1 for r in rows if not r["v"][1]), [1, "(empty)"]))],
      checks=checks_for(C, rows, [("unique", "membership_key", "stop"), ("not_null", "customer_key", "warn"),
                                  ("accepted", "status", ["Active", "Suspended", "Expired", "Canceled", "Deleted"], "stop")]),
      config="""model membership {
    from      servicetitan.membership_status_changes
    key       membershipId
    collapse  last by statusChangeAsOf
    keep      sold_on = first statusChangeAsOf, changes = count of rows folded
    join      customer on customerId in source_ids
    check     unique(membership_key)               on fail stop
    check     not_null(customer_key)               on fail warn
    check     accepted(status in Active, Suspended, Expired, Canceled, Deleted)  on fail stop
}""")

# ledger entry: the report file read as data
rows = []
SEC = lambda a: {"4": "Income", "5": "Cost of goods sold", "6": "Expense", "2": "Liability"}.get(a[:1], "")
for g in gl:
    if not delivered("quickbooks.gl_transactions", g["Num"]): continue
    acct = g["Account"]; m = re.match(r"Job (\d+)", g["Memo/Description"])
    rows.append(dict(t=pd(g["Date"]), v=[g["Num"], g["Date"], acct.split(" ", 1)[0], acct.split(" ", 1)[1], SEC(acct), g["Class"], num(g["Amount"]),
        m.group(1) if m else "", g["Memo/Description"]], lin=[("quickbooks.gl_transactions", g["Num"])]))
C = ["entry_key", "date", "account_no", "account", "section", "class", "amount", "job_number", "memo"]
model(id="ledger_entry", name="Ledger entry", grain="One row per journal line", key=False,
      desc="QuickBooks journal lines with the account split into number, name and section, and the job number lifted out of the memo where there is one.",
      inputs=["quickbooks.gl_transactions"], cols=C, rows=rows,
      steps=[step("from", "quickbooks.gl_transactions", ("rows read", len(rows))),
             step("map", "account_no, account = split(Account, ' ', 1)", ("split", len(rows)), ("not split", 0)),
             step("map", "section = lookup(prefix(account_no, 1), ledger_sections)", ("distinct values in", len({r["v"][2][:1] for r in rows})),
                  ("mapped", len({r["v"][2][:1] for r in rows if r["v"][4]})), ("not in the table", len({r["v"][2][:1] for r in rows if not r["v"][4]}), [4, "(empty)"])),
             step("map", "job_number = extract(Memo/Description, 'Job (\\d+)')", ("found", sum(1 for r in rows if r["v"][7])), ("not found", sum(1 for r in rows if not r["v"][7]), [7, "(empty)"]))],
      checks=checks_for(C, rows, [("unique", "entry_key", "stop"), ("not_null", "section", "warn"), ("not_null", "amount", "stop")]),
      config="""model ledger_entry {
    from      quickbooks.gl_transactions
    map       account_no, account = split(Account, " ", 1)
    map       section    = lookup(prefix(account_no, 1), table: ledger_sections)
    map       job_number = extract(Memo/Description, "Job (\\d+)")
    key       Num
    check     unique(entry_key)                    on fail stop
    check     not_null(section)                    on fail warn
    check     not_null(amount)                     on fail stop
}""")

# ------------------------------------------------------------------ slices that ship
def fmatch(v, f):
    """the row filter a counter carries, in the same small language the table's filter boxes use"""
    if f == "(empty)": return v in ("", None)
    if f == "yes": return v is True
    if f[0] in "<>=" and isinstance(v, (int, float)) and not isinstance(v, bool):
        return {">": v > float(f[1:]), "<": v < float(f[1:]), "=": v == float(f[1:])}[f[0]]
    return str(v) == f
need = defaultdict(set)
for m in MODELS:
    m["total"] = len(m["rows"])
    srt = sorted(m["rows"], key=lambda r: r["t"] or date.min, reverse=True)
    keep = srt[:MODEL_N]; have = {id(r) for r in keep}
    # every counter that points at rows gets a few of those rows in the slice, so "see the rows" has something to show
    for f in [c["f"] for s_ in m["steps"] for c in s_["counts"]] + [c["f"] for c in m["checks"]]:
        if not isinstance(f, list): continue
        hit = [r for r in srt if fmatch(r["v"][f[0]], f[1])]
        for r in hit[:max(0, 8 - sum(1 for r in keep if fmatch(r["v"][f[0]], f[1])))]:
            if id(r) not in have: keep.append(r); have.add(id(r))
    m["rows"] = keep
    for r in keep:
        r["lin"] = [x for x in r["lin"] if x in row_dlv][:8]
        for did, k in r["lin"]: need[did].add(k)

# Descriptions are configuration: someone wrote them when the dataset was set up.
COLDESC = {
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
KEY_DS = {"servicetitan.jobs", "servicetitan.invoice_items", "callrail.calls", "google_ads.campaign_daily"}
PACK = "Home services 0.3"
# What was changed here after the pack was applied. Everything else is as the pack ships it.
CHANGES = {
 "angi.leads": [("2026-10-12T15:20", "ops", "contract: column alias lead_fee -> cost")],
 "servicetitan.jobs": [("2026-09-09T10:02", "ops", "contract: accepted values added for jobStatus")],
 "job": [("2026-09-10T11:15", "ops", "table job_type_aliases: 4 rows added")],
 "call": [("2026-09-22T16:40", "ops", "match job: window 14d -> 30d")],
 "spend_item": [("2026-09-09T14:31", "ops", "table offline_channel_aliases: 5 rows added")],
 "off": [("2026-09-15T09:12", "gm", "schedule: deadline 5th -> 3rd of the month")],
 "ga": [("2026-11-05T09:38", "om", "connection: re-authorised")],
}
def cfg(oid): return dict(pack=PACK, changes=[dict(at=a, by=PEOPLE[b], what=w) for a, b, w in CHANGES.get(oid, [])])

src_slots = defaultdict(list)
for sl in slots: src_slots[sl["src"]].append(sl)
datasets = []
for (did, src, f, key, tf, bind, grain) in DS:
    allr = ds_rows[did]; hh = raw[did]["h"]
    srt = sorted(allr, key=lambda x: (x[0], x[1]))
    take = {x[2]: x for x in srt[-RAW_N:]}
    for x in allr:
        if x[2] in need[did]: take[x[2]] = x
    # where each row sat in the original it arrived in: its position among everything that delivery
    # carried, held rows included. Line 1 of a file is its header, so record n is on line n + 1.
    held = rejected.get(did, [])
    inside = defaultdict(list)
    for x in allr: inside[row_dlv[(did, x[2])]["id"]].append((x[1], x[2], None))
    for h in held: inside[held_dlv[did]["id"]].append((h["line"], None, h))
    pos = {}
    for xs in inside.values():
        for i, (ln, k, h) in enumerate(sorted(xs, key=lambda x: x[0])):
            if h is None: pos[k] = i + 1
            else: h["pos"] = i + 1
    def place(how, n): return "record %d" % n if how == "api" else ("row %d" % (n + 1) if how == "sheet" else "line %d" % (n + 1))
    for h in held: h["ref"] = place(held_dlv[did]["run"]["how"], h["pos"])
    rows = []; meta = []
    for d, ln, k, r, run in sorted(take.values(), key=lambda x: (x[0], x[1]), reverse=True):
        dl = row_dlv[(did, k)]
        rows.append(list(r)); meta.append([dl["id"], k, place(dl["run"]["how"], pos[k]), pos[k]])
    cols = []
    for i, c in enumerate(contract[did]):
        vals = [x[3][i] if i < len(x[3]) else "" for x in allr]
        cols.append(dict(n=c["n"], t=c["t"], req=c["req"], accept=c["accept"],
                         fill=round(100 * sum(1 for v in vals if v != "") / max(1, len(vals))), desc=COLDESC.get((did, c["n"]), "")))
    # the checks a dataset declares, with their standing result
    dls = [d for d in deliveries if d["ds"] == did]
    arr = len({id(d["run"]) for d in dls})
    kc = Counter(x[2] for x in allr); dup = sum(n - 1 for n in kc.values() if n > 1)
    vol = [d for d in dls if d.get("usual")]
    out_vol = [d for d in vol if max(d["rows"], d["usual"]) >= 30 and not (0.4 <= d["rows"] / max(1, d["usual"]) <= 2.5)]
    past = [s for s in src_slots[src] if s["st"] in ("ontime", "late", "recovered")]
    drift = sum(1 for d in dls if d["run"].get("drift") and (did.split(".")[-1] in d["run"]["drift"] or len(d["run"]["parts"]) == 1))
    checks = [
        dict(rule="columns match the contract", sev="hold the arrival", fail=drift, of=arr, unit="arrivals", open=False),
        dict(rule="types, required fields, accepted values", sev="hold the row", fail=len(held), of=len(allr) + len(held), unit="rows", open=bool(held), tab="held" if held else None),
        dict(rule="unique(%s)" % key, sev="hold the row", fail=dup, of=len(allr), unit="rows", open=dup > 0),
        dict(rule="row count within 0.4x to 2.5x of usual", sev="warn", fail=len(out_vol), of=len(vol), unit="arrivals", open=False),
    ]
    if did == "offline.spend":
        ms = sorted({x[0].isoformat()[:7] for x in allr}); span_n = (int(ms[-1][:4]) - int(ms[0][:4])) * 12 + int(ms[-1][5:]) - int(ms[0][5:]) + 1
        checks.append(dict(rule="a row for every month", sev="warn", fail=span_n - len(ms), of=span_n, unit="months", open=True,
                           detail="absent: " + ", ".join(sorted(set("%04d-%02d" % (int(ms[0][:4]) + (int(ms[0][5:]) - 1 + i) // 12, (int(ms[0][5:]) - 1 + i) % 12 + 1) for i in range(span_n)) - set(ms)))))
    datasets.append(dict(id=did, src=src, key=key, tf=tf, bind=bind, grain=grain, total=len(allr), cols=cols, rows=rows, meta=meta,
                         star=did in KEY_DS, cfg=cfg(did), checks=checks,
                         rejected=[dict(r, dlv=held_dlv[did]["id"]) for r in held],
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
        by=PEOPLE[r["by"]], how=r["how"], error=r["error"], file=r["file"], drift=r.get("drift", ""),
        ev=[dict(t=iso(e["t"]), k=e["k"], x=e["x"], by=e["by"]) for e in sorted(r["ev"], key=lambda e: e["t"])],
        notes=[dict(by=n["by"], at=iso(n["at"]), text=n["text"]) for n in r["notes"]],
        read=r.get("read"), dupes=r.get("dupes"), c0=iso(r["covers"][0]) if r["covers"][0] else None, c1=iso(r["covers"][1]) if r["covers"][1] else None,
        rows=rows, rej=sum(d["rej"] for d in r["parts"]),
        bytes=int(sum(d["rows"] * bytes_per[d["ds"]] for d in r["parts"])) if r["how"] != "api" else None,
        sum=chk(r["id"] + r["file"]) if r["how"] not in ("api", "sheet") else None,
        parts=[dict(id=d["id"], ds=DSI[d["ds"]], rows=d["rows"], rej=d["rej"], state=d["state"],
                    lo=iso(d["lo"]) if d["lo"] else None, hi=iso(d["hi"]) if d["hi"] else None, usual=d.get("usual"))
               for d in sorted(r["parts"], key=lambda d: DSI[d["ds"]])])

# lookup tables: configuration that people edit more often than anything else
def table(tid, frm, to, rows, used, miss, origin, changes=()):
    return dict(id=tid, cols=[frm, to], rows=[list(x) for x in rows], used=used, miss=miss,
                cfg=dict(pack=PACK if origin == "pack" else None, changes=[dict(at=a, by=PEOPLE[b], what=w) for a, b, w in changes]))
TABLES = [
    table("job_type_aliases", "job_types.name", "job_type", JT_ALIASES, ["job"], "keep the value as entered", "local",
          [("2026-09-10T11:15", "ops", "%d rows added" % len(JT_ALIASES))]),
    table("channel_by_campaign", "campaignId", "channel", sorted(CAMP.items()), ["job"], "leave channel empty", "local",
          [("2026-09-08T15:40", "ops", "%d rows added" % len(CAMP))]),
    table("channel_by_source", "source", "channel", sorted(SRC_CH.items()), ["call", "lead"], "leave channel empty", "local",
          [("2026-09-08T15:44", "ops", "%d rows added" % len(SRC_CH))]),
    table("offline_channel_aliases", "Channel", "channel", sorted(CHN.items()), ["spend_item"], "keep the value as entered", "local",
          [("2026-09-09T14:31", "ops", "%d rows added" % len(CHN))]),
    table("ledger_sections", "first digit of account_no", "section",
          [("2", "Liability"), ("4", "Income"), ("5", "Cost of goods sold"), ("6", "Expense")], ["ledger_entry"], "leave section empty", "pack"),
]

out = dict(
    now=iso(NOW), onboarded=ONB.isoformat(), how=HOW, pack=PACK, tables=TABLES,
    sources=[dict(s, owner=PEOPLE[s["owner"]], cfg=cfg(s["id"]), datasets=[i for i, d in enumerate(DS) if d[1] == s["id"]]) for s in SRC],
    runs=[run_out(r) for r in runs],
    slots=[dict(src=s["src"], due=iso(s["due"]), st=s["st"], run=s["run"]["id"] if s.get("run") else None,
                at=iso(s["at"]) if s.get("at") else None, rec=s["rec"]["id"] if s.get("rec") else None,
                rule=s.get("rule"), period=s.get("period"), present=s.get("present"), last=s["last"]["id"] if s.get("last") else None)
           for s in sorted(slots, key=lambda s: s["due"])],
    datasets=datasets,
    models=[dict(id=m["id"], name=m["name"], grain=m["grain"], desc=m["desc"], inputs=m["inputs"], star=m["key"], cfg=cfg(m["id"]),
                 cols=m["cols"], rows=m["rows"], total=m["total"], steps=m["steps"], checks=m["checks"],
                 config=m["config"], built=m["built"]) for m in MODELS],
)
OUT.write_text(json.dumps(out, separators=(",", ":"), default=str))
print(f"ops.json {OUT.stat().st_size/1024:.0f} KB")
print(f"  runs {len(runs)} · deliveries {len(deliveries)} · slots {len(slots)}")
print("  held:", {k: len(v) for k, v in rejected.items()})
for d in datasets:
    bad = [(c["rule"], c["fail"]) for c in d["checks"] if c["fail"]]
    if bad: print(f"  {d['id']:40s}", bad)
for m in out["models"]:
    print(f"  model {m['id']:13s} {m['total']:>7,}", [(c['rule'], c['fail']) for c in m['checks'] if c['fail']])
    for st in m["steps"]: print("       ", st["op"], "|", st["text"][:60], "|", [(c["k"], c["n"]) for c in st["counts"]])
