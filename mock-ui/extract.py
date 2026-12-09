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
papp=load("servicetitan/payment_applications.csv")
vbil=load("servicetitan/vendor_bills.csv")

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

# first invoiced job per customer -- CAC counts NEW CUSTOMERS, not jobs, and the
# two diverge sharply once repeat business is modelled properly.
first_job={}
for i in inv:
    d=pd(i["invoiceDate"]); c=i["customer.id"]
    if d and f(i["subTotal"])>0 and (c not in first_job or d<first_job[c]): first_job[c]=d
job_cust={j["id"]:j["customerId"] for j in jobs}
inv_of_job={}
for i in inv: inv_of_job.setdefault(i["job.id"],i["invoiceDate"])

# ---------------- the four engines, and the links between visits
# The operations guide describes the business as four engines sharing one customer
# base: service/repair, maintenance, replacement, commercial. Commercial is a
# customer type rather than a job type, so it overrides the job-type engine.
ctype_of={c["id"]:c["type"] for c in cust}
def engine_of(jtn, cust_id):
    if ctype_of.get(cust_id)=="Commercial": return 3
    if "Maintenance" in jtn: return 1
    if "Replacement" in jtn or "Install" in jtn or "Repipe" in jtn: return 2
    return 0

# Visits at the same address, in date order. Two links the source systems do not
# carry and the machine needs:
#  - a callback belongs to the job that FAILED, not to the tech who went back.
#    Crediting it to the returning tech punishes whoever fixes other people's work.
#  - a replacement estimate that follows a service or maintenance visit within 30
#    days was most likely set by that visit's tech: a tech-generated lead.
visits=defaultdict(list)
for j in jobs:
    d=pd(j["scheduledDate"])
    if j["jobStatus"]=="Completed" and d:
        visits[j["locationId"]].append((d,j["id"],jt_name.get(j["jobTypeId"],"?")))
for v in visits.values(): v.sort()
caused_cb=set()
for j in jobs:
    if j["id"] not in cb_jobs: continue
    d=pd(j["scheduledDate"])
    prior=[x for x in visits.get(j["locationId"],[])
           if x[1]!=j["id"] and x[2]!="Warranty Callback" and d and 0<(d-x[0]).days<=30]
    if prior: caused_cb.add(prior[-1][1])
job_by_id={j["id"]:j for j in jobs}
set_lead=set(); est_tech_set=set()
for e in est:
    j=job_by_id.get(e["jobId"]); d=pd(e["createdOn"])
    if not j or not d: continue
    prior=[x for x in visits.get(j["locationId"],[])
           if x[1]!=j["id"] and 0<=(d-x[0]).days<=30
           and engine_of(x[2],j["customerId"]) in (0,1) and x[2]!="Warranty Callback"]
    if prior: set_lead.add(prior[-1][1]); est_tech_set.add(e["id"])

J={k:[] for k in "dtlbcjkrxmvfeqgz"}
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
    fd0=first_job.get(j["customerId"])
    iv=pd(inv_of_job.get(j["id"],""))
    J["f"].append(1 if (fd0 and iv and iv==fd0) else 0)
    J["e"].append(engine_of(jtn,j["customerId"]))
    J["q"].append(1 if j["id"] in caused_cb else 0)
    J["g"].append(1 if j["id"] in set_lead else 0)
    J["z"].append(1 if ctype_of.get(j["customerId"])=="Commercial" else 0)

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
E={"d":[],"dec":[],"a":[],"s":[],"g":[]}
SS=["Open","Sold","Dismissed"]
for e in est:
    d=pd(e["createdOn"])
    if not d: continue
    dd=pd(e["decidedOn"]) if e.get("decidedOn") else None
    E["d"].append(di(d)); E["dec"].append(di(dd) if dd else -1)
    E["g"].append(1 if e["id"] in est_tech_set else 0)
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

# ---------------- cohorts: cumulative revenue per acquired customer
# Three years is a truncated window -- in this trade the biggest lifetime event is
# a system replacement every decade or so -- so this ships the OBSERVED curve
# rather than a projected LTV number, which would be a guess dressed as a metric.
coh_n=defaultdict(set); coh_rev=defaultdict(lambda: defaultdict(float))
for i in inv:
    d=pd(i["invoiceDate"]); c=i["customer.id"]
    if not d or c not in first_job: continue
    f0=first_job[c]; ck=f0.strftime("%Y-%m")
    coh_n[ck].add(c)
    coh_rev[ck][(d.year-f0.year)*12+(d.month-f0.month)]+=f(i["subTotal"])
COH=[]
for ck in sorted(coh_n):
    n=len(coh_n[ck])
    if n<25: continue
    age=(D1.year-int(ck[:4]))*12+(D1.month-int(ck[5:]))
    run=0.0; curve=[]
    for m in range(0,min(age,36)+1):
        run+=coh_rev[ck].get(m,0.0); curve.append(round(run/n))
    COH.append({"m":ck,"n":n,"age":age,"curve":curve})
newc=defaultdict(int)
for c,d in first_job.items(): newc[d.strftime("%Y-%m")]+=1

# ---------------- P&L by month
pl=defaultdict(lambda:[0.0,0.0,0.0])
for g in gl:
    if not g["Date"]: continue
    m=g["Date"][:7]; a=g["Account"]; v=f(g["Amount"])
    if a.startswith("4"): pl[m][0]+=v
    elif a.startswith("5"): pl[m][1]-=v
    elif a.startswith("6"): pl[m][2]-=v

# ---------------- receivables, payables, and the cash cycle
# Month-end AR has to be replayed from invoices and the payments applied against
# them: the export gives a balance as at the export date, not a history.
paid_on=defaultdict(list)
for a in papp:
    d=pd(a["appliedOn"])
    if d: paid_on[a["invoiceId"]].append((d,f(a["amount"])))
inv_meta=[(pd(i["invoiceDate"]),i["id"],f(i["total"]),i["customer.id"]) for i in inv
          if pd(i["invoiceDate"])]
ctype={c["id"]:c["type"] for c in cust}
months=sorted({d.strftime("%Y-%m") for d,_,_,_ in inv_meta})
CASH=[]
for mk in months:
    y,mo=int(mk[:4]),int(mk[5:])
    eom=date(y+(mo==12), (mo%12)+1, 1)-timedelta(days=1)
    som=date(y,mo,1)
    ar=0.0
    for d,iid,tot,_ in inv_meta:
        if d>eom: continue
        ar+=tot-sum(a for pday,a in paid_on.get(iid,()) if pday<=eom)
    billed=sum(tot for d,_,tot,_ in inv_meta if som<=d<=eom)
    collected=sum(a for iid,lst in paid_on.items() for pday,a in lst if som<=pday<=eom)
    # DSO on a trailing 90-day basis, which is what a contractor's accountant uses
    w0=eom-timedelta(days=89)
    rev90=sum(tot for d,_,tot,_ in inv_meta if w0<=d<=eom)
    ap=sum(f(b["amount"]) for b in vbil
           if pd(b["billDate"]) and pd(b["billDate"])<=eom
           and (not b["paidOn"] or pd(b["paidOn"])>eom))
    cogs90=sum(f(b["amount"]) for b in vbil
               if pd(b["billDate"]) and w0<=pd(b["billDate"])<=eom)
    CASH.append({"m":mk,"ar":round(ar),"ap":round(ap),
                 "billed":round(billed),"collected":round(collected),
                 "dso":round(ar/rev90*90,1) if rev90 else None,
                 "dpo":round(ap/cogs90*90,1) if cogs90 else None})

end=max(d for d,_,_,_ in inv_meta)
AGE=defaultdict(float); AGESEG=defaultdict(float)
for d,iid,tot,cid in inv_meta:
    b=tot-sum(a for pday,a in paid_on.get(iid,()) if pday<=end)
    if b<=0.5: continue
    a=(end-d).days
    AGE["current" if a<=30 else "31-60" if a<=60 else "61-90" if a<=90 else "90+"]+=b
    AGESEG[ctype.get(cid,"?")]+=b
SEGREV=defaultdict(float)
for d,iid,tot,cid in inv_meta: SEGREV[ctype.get(cid,"?")]+=tot
_tr=sum(SEGREV.values()) or 1
AR={"aging":[{"k":k,"v":round(AGE[k])} for k in ["current","31-60","61-90","90+"]],
    "segment":[{"k":k,"v":round(v),"revshare":round(SEGREV[k]/_tr*100,1)}
               for k,v in sorted(AGESEG.items())],
    "writeoffs":round(sum(f(p["total"]) for p in load("servicetitan/payments.csv")
                          if p["typeId"]=="Write-off"))}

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
         "mstatus":ST,"mevent":EV,"estatus":SS,
         "engine":["Service & repair","Maintenance","Replacement","Commercial"]},
 "jobs":J,"calls":C,"spend":S,"memb":M,"est":E,"odd":ODD,
 "cohorts":COH,"cash":CASH,"ar":AR,
 "newcust":[{"m":m,"n":n} for m,n in sorted(newc.items())],
 "pl":[{"m":m,"rev":round(v[0]),"cogs":round(v[1]),"opex":round(v[2])}
       for m,v in sorted(pl.items())],
 "headcount":len([t for t in techs if t["role"]!="?"]),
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
print(f"  cohorts {len(COH)} · new customers {sum(newc.values()):,} · P&L months {len(pl)}")
print(f"  cash months {len(CASH)} · latest DSO {CASH[-2]['dso']} · DPO {CASH[-2]['dpo']} · "
      f"AR ${CASH[-2]['ar']:,} · AP ${CASH[-2]['ap']:,}")
print(f"  first-job share of facts: {sum(J['f'])/len(J['f'])*100:.0f}%")
