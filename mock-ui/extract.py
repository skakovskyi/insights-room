"""Build the fact table the prototype aggregates client-side.

Columnar rather than row-objects: the UI needs arbitrary period, grain, filter and
decomposition, which means group-by in the browser, and columnar arrays are both
smaller on the wire and faster to scan.
"""
import csv, json, re
from pathlib import Path
from collections import defaultdict, Counter
from datetime import date, timedelta

R = Path(__file__).resolve().parent.parent / "mock-data"
OUT = Path(__file__).resolve().parent / "data.json"

def load(p, hdr=None):
    rows = list(csv.reader((R / p).open(encoding="utf-8")))
    s = next(i for i, r in enumerate(rows) if hdr in r) if hdr else 0
    h = rows[s]
    return [dict(zip(h, r)) for r in rows[s+1:] if any(r)]

def pd(s):
    try: return date.fromisoformat(s[:10])
    except Exception: return None

def f(v, d=0.0):
    try: return float(v)
    except Exception: return d

jobs=load("servicetitan/jobs.csv"); inv=load("servicetitan/invoices.csv")
items=load("servicetitan/invoice_items.csv"); est=load("servicetitan/estimates.csv")
asg=load("servicetitan/appointment_assignments.csv"); appt=load("servicetitan/appointments.csv")
techs=load("servicetitan/technicians.csv"); jt=load("servicetitan/job_types.csv")
msc=load("servicetitan/membership_status_changes.csv"); eq=load("servicetitan/equipment.csv")
cust=load("servicetitan/customers.csv"); pay=load("quickbooks/payroll.csv")
calls=load("callrail/calls.csv"); ads=load("google-ads/google_ads_daily.csv")
lsa=load("google-lsa/lsa_leads.csv"); mkt=load("marketplace/marketplace_leads.csv")
gl=load("quickbooks/gl_transactions.csv","Account")

days=[pd(j["scheduledDate"]) for j in jobs if pd(j["scheduledDate"])]
D0,D1=min(days),max(days)
di=lambda d:(d-D0).days

# ---------------- dimensions
TRADE=["HVAC","Plumbing"]; LINE=["Service","Install","Membership"]
jt_name={j["id"]:j["name"] for j in jt}
JT=sorted(set(jt_name.values())); jt_i={n:i for i,n in enumerate(JT)}
BU=["Main","Southeast"]; bu_i={n:i for i,n in enumerate(BU)}
CH=["Google Ads","Local Services","Angi","Organic","Repeat / direct","Offline print","Unattributed"]
ch_i={n:i for i,n in enumerate(CH)}
campaign_ch={"google_ads":"Google Ads","google_lsa":"Local Services","marketplace":"Angi",
  "organic":"Organic","repeat":"Repeat / direct","word_of_mouth":"Repeat / direct",
  "membership":"Repeat / direct","offline":"Offline print","Unknown / Not Set":"Unattributed"}
TK=[{"name":t["name"],"role":t["role"].replace(" Technician",""),
     "hire":di(pd(t["hireDate"])) if pd(t["hireDate"]) else -400} for t in techs]
tk_i={t["id"]:i for i,t in enumerate(techs)}

def trade_of(name):
    n=name.lower()
    return 1 if any(k in n for k in ("drain","leak","toilet","faucet","water heater","repipe","sewer","plumb")) else 0

# ---------------- job facts
inv_by_job=defaultdict(lambda:[0.0,0.0])
items_by_inv=defaultdict(list)
for it in items: items_by_inv[it["invoiceId"]].append(it)
inv_job={}
for i in inv:
    inv_job[i["id"]]=i["job.id"]
    its=items_by_inv.get(i["id"],[])
    inv_by_job[i["job.id"]][0]+=sum(f(x["total"]) for x in its)
    inv_by_job[i["job.id"]][1]+=sum(f(x["totalCost"]) for x in its)
memb_jobs=set()
for i in inv:
    if any(x["skuName"]=="MEM-AGR" for x in items_by_inv.get(i["id"],[])):
        memb_jobs.add(i["job.id"])
appt_job={a["id"]:a["jobId"] for a in appt}
job_tech=defaultdict(list)
for a in asg:
    j=appt_job.get(a["appointmentId"])
    if j: job_tech[j].append(a["technicianId"])
line_of={}
for it in items:
    s=it["skuName"]
    line_of[s]=2 if s.startswith("MEM") else (1 if len(s)>1 and s[1]=="I" else 0)
cb_jobs={j["id"] for j in jobs if jt_name.get(j["jobTypeId"])=="Warranty Callback"}

J={k:[] for k in "dtlbcjkrxmv"}
for j in jobs:
    if j["jobStatus"]!="Completed": continue
    d=pd(j["scheduledDate"])
    if not d: continue
    rev,cost=inv_by_job.get(j["id"],[0.0,0.0])
    its=[]
    jtn=jt_name.get(j["jobTypeId"],"?")
    ln=1 if "Replacement" in jtn or "Install" in jtn or "Repipe" in jtn else 0
    tl=job_tech.get(j["id"],[])
    J["d"].append(di(d)); J["t"].append(trade_of(jtn)); J["l"].append(ln)
    J["b"].append(bu_i.get(j["businessUnit"],0))
    J["c"].append(ch_i.get(campaign_ch.get(j["campaignId"],"Unattributed"),6))
    J["j"].append(jt_i.get(jtn,0))
    J["k"].append(tk_i.get(tl[0],-1) if tl else -1)
    J["r"].append(round(rev)); J["x"].append(round(cost))
    J["m"].append(1 if j["id"] in memb_jobs else 0)
    J["v"].append(1 if j["id"] in cb_jobs else 0)

# ---------------- calls, aggregated daily x channel x outcome
src_ch={"google_paid":"Google Ads","google_lsa":"Local Services","angi":"Angi",
  "google_organic":"Organic","Main Line":"Repeat / direct","offline_print":"Offline print",
  "Direct":"Unattributed","":"Unattributed"}
cagg=defaultdict(lambda:[0,0,0])   # calls, answered, booked
for c in calls:
    d=pd(c["start_time"])
    if not d: continue
    k=(di(d),ch_i.get(src_ch.get(c["source"],"Unattributed"),6))
    cagg[k][0]+=1
    if c["answer_status"]=="answered": cagg[k][1]+=1
    if "Booked Appointment" in (c["tags"] or ""): cagg[k][2]+=1
C={"d":[],"c":[],"n":[],"a":[],"b":[]}
for (d,c),(n,a,b) in sorted(cagg.items()):
    C["d"].append(d); C["c"].append(c); C["n"].append(n); C["a"].append(a); C["b"].append(b)

# ---------------- spend + purchased leads, daily x channel
sagg=defaultdict(lambda:[0.0,0,0])   # spend, leads, uncontacted
for a in ads:
    d=pd(a["segments.date"])
    if not d: continue
    ch="Local Services" if a["campaign.advertising_channel_type"]=="LOCAL_SERVICES" else "Google Ads"
    sagg[(di(d),ch_i[ch])][0]+=int(a["metrics.cost_micros"])/1e6
for l in lsa:
    d=pd(l["local_services_lead.creation_date_time"])
    if not d: continue
    k=(di(d),ch_i["Local Services"]); sagg[k][1]+=1
    if l["_contacted"]=="false": sagg[k][2]+=1
for m in mkt:
    d=pd(m["date"])
    if not d: continue
    k=(di(d),ch_i["Angi"]); sagg[k][0]+=f(m["cost"]); sagg[k][1]+=1
    if m["contacted"]=="false": sagg[k][2]+=1
S={"d":[],"c":[],"v":[],"l":[],"u":[]}
for (d,c),(v,l,u) in sorted(sagg.items()):
    S["d"].append(d); S["c"].append(c); S["v"].append(round(v,2)); S["l"].append(l); S["u"].append(u)

# ---------------- memberships
M={"d":[],"s":[],"e":[],"c":[]}   # day, to-status idx, event idx, cohort day
ST=["Active","Expired","Canceled"]; EV=["New Sale","Renewal","Expiration","Cancellation"]
sold={}
for m in msc:
    if m["toStatus"]=="Active": sold[m["membershipId"]]=m["statusChangeAsOf"]
for m in sorted(msc,key=lambda x:x["statusChangeAsOf"]):
    d=pd(m["statusChangeAsOf"])
    if not d or m["toStatus"] not in ST: continue
    co=pd(sold.get(m["membershipId"],"")) if sold.get(m["membershipId"]) else None
    M["d"].append(di(d)); M["s"].append(ST.index(m["toStatus"]))
    M["e"].append(EV.index(m["eventType"]) if m["eventType"] in EV else 0)
    M["c"].append(di(co) if co else -1)

# ---------------- estimates (aging)
E={"d":[],"dec":[],"a":[],"s":[]}
SS=["Open","Sold","Dismissed"]
for e in est:
    d=pd(e["createdOn"])
    if not d: continue
    dd=pd(e["decidedOn"]) if e.get("decidedOn") else None
    E["d"].append(di(d)); E["dec"].append(di(dd) if dd else -1)
    E["a"].append(round(f(e["subtotal"]))); E["s"].append(SS.index(e["status.name"]) if e["status.name"] in SS else 0)

# ---------------- oddities
# Detection has to exclude the cases that are uninteresting by construction, or
# the signals view fills with shrugs and stops being read.
invoiced={i["job.id"] for i in inv}
est_jobs={e["jobId"] for e in est}      # an estimate visit that didn't sell
uninv=[j for j in jobs
       if j["jobStatus"]=="Completed" and j["id"] not in invoiced
       and jt_name.get(j["jobTypeId"]) != "Warranty Callback"    # warranty work is free
       and j["id"] not in est_jobs]                              # no sale, so nothing to bill
notech=[]
for i in inv:
    its=items_by_inv.get(i["id"],[])
    if not its or f(i["total"])<=0: continue
    if all(x["skuName"]=="MEM-AGR" for x in its): continue        # agreements have no tech
    if not any(x["technicianId"] for x in its):
        notech.append(i)
booked_calls={c["customer_phone_number"] for c in calls if "Booked Appointment" in (c["tags"] or "")}
payroll_names={re.sub(r"\s+"," ",p["Employee"]).strip() for p in pay}
tech_legal={t["name"] for t in techs}
def flip(n):
    if "," in n:
        a,b=n.split(",",1); return (b.strip()+" "+a.strip()).strip()
    return n
# Two different problems hide behind "unmatched": a surname that exists in the
# technician list means the NAME differs (reconcilable); a surname that does not
# means the PERSON is absent from the FSM entirely (overhead labour an inner join
# would silently drop). Only the second is a finding.
tech_surnames={n.split()[-1].lower() for n in tech_legal}
flipped={flip(n) for n in payroll_names}
absent=sorted(n for n in flipped - tech_legal if n.split()[-1].lower() not in tech_surnames)
namediff=sorted(n for n in flipped - tech_legal if n.split()[-1].lower() in tech_surnames)
unmatched=absent
jt_first=defaultdict(lambda:"9999")
for j in jobs:
    n=jt_name.get(j["jobTypeId"],"?"); d=j["scheduledDate"][:7]
    if d and d<jt_first[n]: jt_first[n]=d
late_types=[{"type":n,"first":d} for n,d in sorted(jt_first.items(),key=lambda kv:kv[1]) if d>"2025-06"]
# A shared name is not a duplicate -- with 14k customers, common names collide
# constantly. A duplicate is the same household: name AND street.
cust_keys=Counter((re.sub(r"\s+"," ",c["name"]).strip().lower(),
                   c["address.street"].strip().lower()) for c in cust)
dupes=sum(1 for k,n in cust_keys.items() if n>1)

ODD={
 "uninvoiced":{"n":len(uninv),"value":round(sum(inv_by_job.get(j["id"],[0,0])[0] for j in uninv)),
   "rows":[{"job":j["jobNumber"],"d":di(pd(j["scheduledDate"])) if pd(j["scheduledDate"]) else 0,
            "bu":j["businessUnit"],"type":jt_name.get(j["jobTypeId"],"?")} for j in uninv[-40:]]},
 "notech":{"n":len(notech),"value":round(sum(f(i["total"]) for i in notech)),
   "rows":[{"inv":i["referenceNumber"],"d":di(pd(i["invoiceDate"])) if pd(i["invoiceDate"]) else 0,
            "amt":round(f(i["total"]))} for i in notech[-40:]]},
 "payroll_unmatched":{"n":len(unmatched),"rows":[{"name":n} for n in unmatched[:40]]},
 "payroll_namediff":{"n":len(namediff),"rows":[{"name":n} for n in namediff[:40]]},
 "new_job_types":{"n":len(late_types),"rows":late_types[:20]},
 "duplicate_customers":{"n":dupes},
}

# ---------------- reconciliation + completeness
fsm=sum(f(i["total"]) for i in inv)
qb=sum(f(g["Amount"]) for g in gl if g["Account"].startswith("4"))
rec_m=defaultdict(lambda:[0.0,0.0])
for i in inv:
    if i["invoiceDate"]: rec_m[i["invoiceDate"][:7]][0]+=f(i["total"])
for g in gl:
    if g["Account"].startswith("4") and g["Date"]: rec_m[g["Date"][:7]][1]+=f(g["Amount"])

OUTD={
 "span":{"d0":D0.isoformat(),"d1":D1.isoformat(),"days":di(D1)+1},
 "dims":{"trade":TRADE,"line":LINE,"bu":BU,"channel":CH,"jobtype":JT,"tech":TK,
         "mstatus":ST,"mevent":EV,"estatus":SS},
 "jobs":J,"calls":C,"spend":S,"memb":M,"est":E,"odd":ODD,
 "recon":{"fsm":round(fsm),"qb":round(qb),
          "monthly":[{"m":m,"fsm":round(v[0]),"qb":round(v[1])} for m,v in sorted(rec_m.items())]},
 "completeness":[{"field":k,"pct":round(sum(1 for e in eq if e[k])/len(eq)*100)}
                 for k in ["manufacturer","model","serialNumber","installedOn",
                           "manufacturerWarrantyEnd","cost"]],
 "counts":{"jobs":len(J["d"]),"invoices":len(inv),"items":len(items),"calls":len(calls),
           "customers":len(cust),"techs":len(techs)},
}
OUT.write_text(json.dumps(OUTD,separators=(",",":")))
print(f"wrote {OUT} {OUT.stat().st_size/1024:.0f} KB")
print(f"  job facts {len(J['d']):,} · call-days {len(C['d']):,} · spend-days {len(S['d']):,}")
print(f"  memb events {len(M['d']):,} · estimates {len(E['d']):,}")
print(f"  oddities: " + ", ".join(f"{k}={v.get('n')}" for k,v in ODD.items()))
