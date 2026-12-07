"""Aggregate mock-data into the figures the mock UI needs."""
import csv, json, re
from pathlib import Path
from collections import defaultdict, Counter
from datetime import date, datetime

R = Path("/home/user/insights-room/mock-data")

def load(p, header_contains=None):
    rows = list(csv.reader((R / p).open(encoding="utf-8")))
    s = 0
    if header_contains:
        s = next(i for i, r in enumerate(rows) if header_contains in r)
    h = rows[s]
    return [dict(zip(h, r)) for r in rows[s+1:] if any(r)]

def ym(s):
    return s[:7] if s and len(s) >= 7 and s[4] == "-" else None


def pd(s):
    """Defensive date parse: the dataset deliberately contains one impossible date
    and one column-shifted row (see mock-data/_MESS.md)."""
    try:
        return date.fromisoformat(s[:10])
    except Exception:
        return None

def f(v, d=0.0):
    try: return float(v)
    except: return d

jobs = load("servicetitan/jobs.csv")
inv  = load("servicetitan/invoices.csv")
items= load("servicetitan/invoice_items.csv")
est  = load("servicetitan/estimates.csv")
asg  = load("servicetitan/appointment_assignments.csv")
appt = load("servicetitan/appointments.csv")
techs= load("servicetitan/technicians.csv")
jt   = load("servicetitan/job_types.csv")
msc  = load("servicetitan/membership_status_changes.csv")
pay  = load("servicetitan/payments.csv")
papp = load("servicetitan/payment_applications.csv")
eq   = load("servicetitan/equipment.csv")
calls= load("callrail/calls.csv")
ads  = load("google-ads/google_ads_daily.csv")
lsa  = load("google-lsa/lsa_leads.csv")
mkt  = load("marketplace/marketplace_leads.csv")
off  = load("offline-spend/offline_spend.csv")
gl   = load("quickbooks/gl_transactions.csv", "Account")

D = {}
jt_name = {j["id"]: j["name"] for j in jt}
job_by_id = {j["id"]: j for j in jobs}
inv_line = {}
for i in inv:
    inv_line[i["id"]] = i

# ---------- monthly revenue, jobs, ticket
months = sorted({ym(i["invoiceDate"]) for i in inv if i["invoiceDate"]})
rev_m = defaultdict(float); jobs_m = defaultdict(int); line_m = defaultdict(lambda: defaultdict(float))
for i in inv:
    m = ym(i["invoiceDate"])
    if not m: continue
    rev_m[m] += f(i["subTotal"])
for j in jobs:
    if j["jobStatus"] == "Completed":
        jobs_m[ym(j["scheduledDate"])] += 1
# line from invoice items task code prefix
line_of_code = {}
for it in items:
    sku = it["skuName"]
    line_of_code[sku] = ("membership" if sku.startswith("MEM") else
                         "install" if sku[1] == "I" else "service")
for it in items:
    i = inv_line.get(it["invoiceId"])
    if not i or not i["invoiceDate"]: continue
    line_m[ym(i["invoiceDate"])][line_of_code[it["skuName"]]] += f(it["total"])

D["months"] = months
D["revenue_monthly"] = [round(rev_m[m]) for m in months]
D["jobs_monthly"] = [jobs_m[m] for m in months]
D["mix_monthly"] = {k: [round(line_m[m][k]) for m in months]
                    for k in ("service","install","membership")}

# ---------- calls / booking
booked_m = defaultdict(int); ans_m = defaultdict(int); calls_m = defaultdict(int)
unattr_m = defaultdict(int)
ch_leads = Counter(); ch_booked = Counter()
src_to_ch = {"google_paid":"Google Ads","google_lsa":"Local Services","angi":"Angi",
             "google_organic":"Organic","Main Line":"Repeat / direct",
             "offline_print":"Offline print","Direct":"Unattributed","":"Unattributed"}
for c in calls:
    m = ym(c["start_time"]); calls_m[m]+=1
    if c["answer_status"]=="answered": ans_m[m]+=1
    bk = "Booked Appointment" in (c["tags"] or "")
    if bk: booked_m[m]+=1
    if c["source"] in ("","Direct"): unattr_m[m]+=1
    ch = src_to_ch.get(c["source"], "Other")
    ch_leads[ch]+=1
    if bk: ch_booked[ch]+=1
D["booked_rate_monthly"] = [round(booked_m[m]/ans_m[m]*100,1) if ans_m[m] else 0 for m in months]
D["calls_monthly"] = [calls_m[m] for m in months]
D["unattributed_share"] = round(sum(unattr_m.values())/max(1,sum(calls_m.values()))*100,1)

# ---------- spend by channel
spend = defaultdict(float)
for a in ads:
    ch = "Local Services" if a["campaign.advertising_channel_type"]=="LOCAL_SERVICES" else "Google Ads"
    spend[ch] += int(a["metrics.cost_micros"])/1e6
spend["Angi"] = sum(f(m["cost"]) for m in mkt)
spend["Offline print"] = sum(f(re.sub(r"[^0-9.]","",o["Amount"] or "0")) for o in off)
lsa_leads_n = len(lsa); lsa_credited = sum(1 for l in lsa if l["local_services_lead.credit_details.credit_state"]=="CREDITED")
lsa_uncont = sum(1 for l in lsa if l["_contacted"]=="false")
mkt_uncont = sum(1 for m in mkt if m["contacted"]=="false")

paid_channels = ["Google Ads","Local Services","Angi","Offline print"]
rows = []
for ch in paid_channels:
    leads = {"Google Ads": ch_leads["Google Ads"], "Local Services": lsa_leads_n,
             "Angi": len(mkt), "Offline print": ch_leads["Offline print"]}[ch]
    bk = ch_booked[ch] if ch in ("Google Ads","Offline print") else None
    if ch == "Local Services": bk = ch_booked["Local Services"]
    if ch == "Angi": bk = ch_booked["Angi"]
    rows.append({"channel": ch, "spend": round(spend[ch]), "leads": leads,
                 "booked": bk,
                 "cpl": round(spend[ch]/leads,2) if leads else None,
                 "cpbj": round(spend[ch]/bk) if bk else None})
D["channels"] = rows
D["uncontacted"] = [{"channel":"Local Services","uncontacted":lsa_uncont,"total":lsa_leads_n},
                    {"channel":"Angi","uncontacted":mkt_uncont,"total":len(mkt)}]
D["lsa_credit_rate"] = round(lsa_credited/max(1,lsa_leads_n)*100,1)

# ---------- technicians
tech_by_id = {t["id"]: t for t in techs}
appt_job = {a["id"]: a["jobId"] for a in appt}
job_tech = defaultdict(set)
for a in asg:
    jid = appt_job.get(a["appointmentId"])
    if jid: job_tech[jid].add(a["technicianId"])
rev_by_tech = defaultdict(float); n_by_tech = defaultdict(int)
for it in items:
    if it["technicianId"]:
        rev_by_tech[it["technicianId"]] += f(it["total"])
for j in jobs:
    if j["jobStatus"]!="Completed": continue
    for t in job_tech.get(j["id"], ()):
        n_by_tech[t]+=1
cb_by_tech = defaultdict(int)
for j in jobs:
    if jt_name.get(j["jobTypeId"])=="Warranty Callback":
        for t in job_tech.get(j["id"], ()): cb_by_tech[t]+=1
est_by_tech = defaultdict(lambda:[0,0])
for e in est:
    t = e["soldBy"]
    est_by_tech[t][0]+=1
    if e["status.name"]=="Sold": est_by_tech[t][1]+=1
tech_rows=[]
for t in techs:
    i=t["id"]; n=n_by_tech[i]
    if n<20: continue
    pres,sold = est_by_tech[i]
    tech_rows.append({"name":t["name"],"role":t["role"].replace(" Technician",""),
        "jobs":n,"revenue":round(rev_by_tech[i]),
        "ticket":round(rev_by_tech[i]/n) if n else 0,
        "close":round(sold/pres*100) if pres else None,
        "callback":round(cb_by_tech[i]/n*100,1),
        "hire":t["hireDate"][:10]})
tech_rows.sort(key=lambda r:-r["ticket"])
D["techs"]=tech_rows

# tenure bands
inv_by_job=defaultdict(float)
for i in inv:
    inv_by_job[i["job.id"]]+=f(i["subTotal"])
band_rev=defaultdict(float); band_n=defaultdict(int)
for j in jobs:
    if j["jobStatus"]!="Completed" or not j["scheduledDate"]: continue
    jd=pd(j["scheduledDate"])
    if not jd: continue
    for t in job_tech.get(j["id"], ()):
        tt=tech_by_id.get(t)
        if not tt: continue
        hd=pd(tt["hireDate"])
        if not hd: continue
        wk=(jd-hd).days/7
        b = "0-4 wk" if wk<4 else "4-8 wk" if wk<8 else "8-16 wk" if wk<16 else "16-52 wk" if wk<52 else "1 yr+"
        band_rev[b]+=inv_by_job[j["id"]]; band_n[b]+=1
order=["0-4 wk","4-8 wk","8-16 wk","16-52 wk","1 yr+"]
D["tenure"]=[{"band":b,"ticket":round(band_rev[b]/band_n[b]) if band_n[b] else 0,"jobs":band_n[b]} for b in order]

# ---------- memberships: active over time + cohort renewal
ev=sorted(msc,key=lambda m:m["statusChangeAsOf"])
active=0; act_m={}
for e in ev:
    if e["toStatus"]=="Active": active+=1
    elif e["toStatus"] in ("Expired","Canceled"): active-=1
    act_m[e["statusChangeAsOf"][:7]]=active
D["active_memberships"]=[{"m":m,"n":act_m[m]} for m in sorted(act_m) if m in months]
sold_month={}
for e in msc:
    if e["toStatus"]=="Active": sold_month[e["membershipId"]]=e["statusChangeAsOf"][:7]
coh=defaultdict(lambda:[0,0])
for e in msc:
    if e["fromStatus"]=="Active" and e["toStatus"]=="Expired":
        c=sold_month.get(e["membershipId"])
        if not c: continue
        coh[c][0]+=1
        if e["eventType"]=="Renewal": coh[c][1]+=1
D["cohorts"]=[{"cohort":c,"due":coh[c][0],"renewed":coh[c][1],
               "rate":round(coh[c][1]/coh[c][0]*100) if coh[c][0] else 0}
              for c in sorted(coh) if coh[c][0]>=8]

# ---------- margin
mg=defaultdict(lambda:[0.0,0.0])
for it in items:
    i=inv_line.get(it["invoiceId"])
    if not i or not i["invoiceDate"]: continue
    m=ym(i["invoiceDate"]); ln=line_of_code[it["skuName"]]
    mg[(m,ln)][0]+=f(it["total"]); mg[(m,ln)][1]+=f(it["totalCost"])
D["margin_monthly"]={ln:[round((mg[(m,ln)][0]-mg[(m,ln)][1])/mg[(m,ln)][0]*100,1)
                         if mg[(m,ln)][0] else None for m in months]
                     for ln in ("service","install")}
jtm=defaultdict(lambda:[0.0,0.0])
for it in items:
    i=inv_line.get(it["invoiceId"]);
    if not i: continue
    j=job_by_id.get(i["job.id"])
    if not j: continue
    n=jt_name.get(j["jobTypeId"],"?")
    jtm[n][0]+=f(it["total"]); jtm[n][1]+=f(it["totalCost"])
D["margin_by_type"]=sorted([{"type":k,"revenue":round(v[0]),
                             "margin":round((v[0]-v[1])/v[0]*100,1)}
                            for k,v in jtm.items() if v[0]>80000],
                           key=lambda r:-r["margin"])
# price-book vs P&L
pb_rev=sum(f(i["total"]) for i in items); pb_cost=sum(f(i["totalCost"]) for i in items)
gl_rev=sum(f(g["Amount"]) for g in gl if g["Account"].startswith("4"))
gl_cogs=-sum(f(g["Amount"]) for g in gl if g["Account"].startswith("5"))
D["margin_compare"]={"pricebook":round((pb_rev-pb_cost)/pb_rev*100,1),
                     "pl":round((gl_rev-gl_cogs)/gl_rev*100,1)}
fsm_total=sum(f(i["total"]) for i in inv)
D["reconciliation"]={"fsm":round(fsm_total),"qb":round(gl_rev),
                     "gap_pct":round((fsm_total-gl_rev)/fsm_total*100,1)}
zc=sum(1 for i in items if i["skuName"].endswith("-LBR") and i["cost"]=="0.00")
D["zero_cost_labour"]={"n":zc,"of":sum(1 for i in items if i["skuName"].endswith("-LBR"))}

# ---------- capacity
sched=Counter(j["scheduledDate"][:10] for j in jobs if j["scheduledDate"])
hire=[h for h in (pd(t["hireDate"]) for t in techs if t["role"]=="Service Technician") if h]
cap_m=defaultdict(lambda:[0,0])
for ds,n in sched.items():
    d0=pd(ds)
    if not d0: continue
    m=ds[:7]
    avail=sum(1 for h in hire if h<=d0)*3.3
    cap_m[m][0]+=n; cap_m[m][1]+=avail
D["capacity"]=[{"m":m,"booked":cap_m[m][0],"available":round(cap_m[m][1])}
               for m in months if m in cap_m]
lag=defaultdict(lambda:[0,0])
for j in jobs:
    if not j["createdOn"] or not j["scheduledDate"]: continue
    d1=pd(j["createdOn"]); d2=pd(j["scheduledDate"])
    if not d1 or not d2: continue
    m=j["createdOn"][:7]; lag[m][0]+=(d2-d1).days; lag[m][1]+=1
D["lag_monthly"]=[round(lag[m][0]/lag[m][1],1) if m in lag and lag[m][1] else None for m in months]

# ---------- data health
D["completeness"]=[{"field":k,"pct":round(sum(1 for e in eq if e[k])/len(eq)*100)}
                   for k in ["manufacturer","model","serialNumber","installedOn",
                             "manufacturerWarrantyEnd","cost"]]
D["counts"]={"jobs":len(jobs),"invoices":len(inv),"items":len(items),"calls":len(calls),
             "customers":len(load("servicetitan/customers.csv")),"techs":len(techs),
             "lsa":len(lsa),"marketplace":len(mkt)}
D["span"]={"from":months[0],"to":months[-1]}

out=Path("/home/user/insights-room/mock-ui/data.json")
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(D,separators=(",",":")))
print("wrote", out, f"{out.stat().st_size/1024:.0f} KB")
for k in ("span","reconciliation","margin_compare","zero_cost_labour","unattributed_share","lsa_credit_rate"):
    print(" ",k,D[k])
print("  channels:")
for r in D["channels"]: print("   ",r)
print("  tenure:", D["tenure"])
