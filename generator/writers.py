"""Format adapters: canonical records -> each source's real file shape.

Every quirk below is deliberate and traced to `docs/formats/*.md`. The notes matter:
they are the difference between files that read as real and files that read as
generated.
"""
from __future__ import annotations
import csv, json, io
from datetime import date, datetime, timedelta
from pathlib import Path


def _d(v):
    if isinstance(v, datetime):
        return v.isoformat(timespec="seconds")
    if isinstance(v, date):
        return v.isoformat()
    if v is None:
        return ""
    if isinstance(v, bool):
        return "true" if v else "false"
    return v


def write_csv(path: Path, rows: list[dict], cols: list[str], preamble: list[str] | None = None):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        if preamble:
            w = csv.writer(f)
            for line in preamble:
                w.writerow([line])
            w.writerow([])
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({c: _d(r.get(c)) for c in cols})


# ----------------------------------------------------------------- ServiceTitan
def servicetitan(out: dict, root: Path):
    d = root / "servicetitan"
    write_csv(d / "customers.csv", out["customers"],
              ["customer_id", "name", "type", "created_on", "street", "city",
               "state", "zip"])
    # Phone/email live on a separate contacts resource in ServiceTitan, not on the
    # customer. Flattening them onto the customer is exactly why phone matching
    # against CallRail is lossy, so the split is modelled.
    contacts = []
    for c in out["customers"]:
        contacts.append({"customer_contact_id": c["customer_id"] * 10 + 1,
                         "customer_id": c["customer_id"], "type": "MobilePhone",
                         "value": c["phone"], "memo": ""})
        if c.get("email"):
            contacts.append({"customer_contact_id": c["customer_id"] * 10 + 2,
                             "customer_id": c["customer_id"], "type": "Email",
                             "value": c["email"], "memo": ""})
    write_csv(d / "customer_contacts.csv", contacts,
              ["customer_contact_id", "customer_id", "type", "value", "memo"])
    write_csv(d / "locations.csv", out["locations"],
              ["location_id", "customer_id", "name", "street", "city", "state",
               "zip", "business_unit"])
    # `active` is the only termination signal ServiceTitan carries -- there is no
    # terminated_on field anywhere in the API.
    write_csv(d / "technicians.csv", out["techs"],
              ["technician_id", "name", "role", "hire_date", "active"])
    write_csv(d / "jobs.csv", out["jobs"],
              ["job_id", "job_number", "location_id", "customer_id", "business_unit",
               "job_type", "status", "created_on", "scheduled_date", "completed_on",
               "technician_id", "campaign", "original_job_id"])
    # NB: no technician column. ServiceTitan has no technicianId on an appointment;
    # assignment is a separate dispatch entity, below.
    write_csv(d / "appointments.csv", out["appointments"],
              ["appointment_id", "job_id", "start", "duration_minutes", "status"])
    write_csv(d / "appointment_assignments.csv", out["appointment_assignments"],
              ["assignment_id", "appointment_id", "technician_id",
               "technician_name", "assigned_on", "status"])
    write_csv(d / "estimates.csv", out["estimates"],
              ["estimate_id", "job_id", "presented_on", "amount", "status",
               "sold_by_id", "financed"])
    write_csv(d / "invoices.csv", out["invoices"],
              ["invoice_id", "job_id", "customer_id", "invoice_date", "subtotal",
               "tax", "total", "status", "business_unit"])
    write_csv(d / "invoice_items.csv", out["invoice_items"],
              ["invoice_item_id", "invoice_id", "task_code", "description",
               "quantity", "unit_price", "unit_cost", "technician_id", "total"])
    write_csv(d / "payments.csv", out["payments"],
              ["payment_id", "invoice_id", "paid_on", "amount", "method"])
    write_csv(d / "timesheets.csv", out["timesheets"],
              ["timesheet_id", "technician_id", "job_id", "date", "hours"])
    # Status history, matching ServiceTitan's export_membership_status_changes feed.
    # Real enum is Active|Suspended|Expired|Canceled|Deleted -- "Sold"/"Renewed" are
    # transition classifications, carried as event_type / activation_method.
    write_csv(d / "membership_status_changes.csv", out["membership_status_changes"],
              ["id", "membership_id", "customer_id", "plan", "event_type",
               "activation_method", "from_status", "to_status",
               "status_change_as_of", "duration_months", "billing_frequency",
               "renewed_from_membership_id", "price"])
    write_csv(d / "equipment.csv", out["equipment"],
              ["equipment_id", "location_id", "equipment_type", "manufacturer",
               "model", "serial_number", "install_date", "warranty_expiration",
               "cost"])


# --------------------------------------------------------------------- CallRail
CALL_COLS = ["id", "start_time", "duration", "direction", "answered", "voicemail",
             "answer_status", "source", "source_name", "medium", "campaign",
             "landing_page_url", "tracking_phone_number", "customer_phone_number",
             "first_call", "prior_calls", "agent_email", "lead_status", "tags"]


def callrail(out: dict, root: Path):
    d = root / "callrail"
    d.mkdir(parents=True, exist_ok=True)
    # API v3 JSON is canonical: the CSV column set is account-configurable, so there
    # is no canonical header, and only JSON can carry a real null `source`.
    recs = []
    for c in out["calls"]:
        r = {k: c.get(k) for k in CALL_COLS if k != "id"}
        r["id"] = f"CAL{c['call_id']:08d}"
        recs.append(r)
    (d / "calls.json").write_text(json.dumps({"calls": recs}, indent=1, default=_d))
    rows = [dict(r, tags="|".join(r["tags"])) for r in recs]
    write_csv(d / "calls.csv", rows, CALL_COLS)
    write_csv(d / "form_submissions.csv", out["form_submissions"],
              ["form_submission_id", "submitted_at", "form_name", "source",
               "source_name", "landing_page_url", "customer_phone_number"])


# ------------------------------------------------------------------ Google Ads
def google_ads(out: dict, root: Path):
    d = root / "google-ads"
    rows = []
    for a in out["ad_spend"]:
        clicks = a["clicks"]
        conv = a["conversions"]
        # cost_micros is an INT64 in micros, and because real costs are whole cents
        # it is always a multiple of 10,000 for USD. A float times a million is the
        # classic tell.
        micros = int(round(a["spend"] * 100)) * 10_000
        imp = max(1, a["impressions"])
        rows.append({
            "segments.date": a["date"].isoformat(),
            "campaign.name": a["campaign"],
            "campaign.advertising_channel_type": "SEARCH",
            "metrics.impressions": imp,
            "metrics.clicks": clicks,
            # rates are fractions in 0-1, never percents
            "metrics.ctr": round(clicks / imp, 6),
            "metrics.cost_micros": micros,
            # average_cpc has no _micros suffix but is still returned in micros
            "metrics.average_cpc": int(round(micros / clicks)) if clicks else 0,
            "metrics.conversions": conv,
            "metrics.cost_per_conversion": int(round(micros / conv)) if conv else "",
            # search_impression_share clamps: anything under 0.1 reports as 0.0999
            "metrics.search_impression_share": 0.0999,
        })
    # The LSA campaign appears here too, with no clicks -- summing cost and dividing
    # by clicks across this file gives nonsense, which is the two-products lesson
    # made visible in the data.
    by_day: dict[date, float] = {}
    for l in out["lsa_leads"]:
        if l.get("credited"):
            continue
        by_day[l["date"]] = by_day.get(l["date"], 0.0) + l["charge"]
    for day, amt in sorted(by_day.items()):
        rows.append({
            "segments.date": day.isoformat(), "campaign.name": "Local Services",
            "campaign.advertising_channel_type": "LOCAL_SERVICES",
            "metrics.impressions": 0, "metrics.clicks": 0, "metrics.ctr": 0.0,
            "metrics.cost_micros": int(round(amt * 100)) * 10_000,
            "metrics.average_cpc": 0,
            "metrics.conversions": sum(1 for l in out["lsa_leads"]
                                       if l["date"] == day and not l.get("credited")),
            "metrics.cost_per_conversion": "",
            "metrics.search_impression_share": "",
        })
    rows.sort(key=lambda r: (r["segments.date"], r["campaign.name"]))
    write_csv(d / "google_ads_daily.csv", rows, list(rows[0].keys()))


def google_lsa(out: dict, root: Path):
    d = root / "google-lsa"
    rows = []
    for l in out["lsa_leads"]:
        credited = l.get("credited")
        rows.append({
            "local_services_lead.id": f"LSL{l['lead_id']:09d}",
            "local_services_lead.lead_type": l["lead_type"],
            "local_services_lead.lead_status": "DISABLED" if credited else "ACTIVE",
            "local_services_lead.creation_date_time":
                f"{l['date'].isoformat()} 09:14:22",
            "local_services_lead.contact_details.phone_number": "",
            "local_services_lead.lead_charged": "true",
            # credit_details is proto3 optional -- ABSENT on a normal lead, not
            # UNSPECIFIED and not NOT_CREDITED. And CreditState has no rejected
            # value, so a refused dispute is simply invisible: a dispute approval
            # rate cannot be computed from this data at all.
            "local_services_lead.credit_details.credit_state":
                ("CREDITED" if credited else ("PENDING" if l["disputed"] else "")),
            "local_services_lead.credit_details.credit_state_last_update_date_time":
                ((l["date"] + timedelta(days=6)).isoformat() + " 11:02:10")
                if credited else "",
            "local_services_lead.note.description":
                ("spam / solicitation" if l["disputed"] else ""),
            # per-lead price exists only in the deprecated LSA API, as a plain
            # double in dollars -- NOT micros. The prefix is the documentation.
            "ls_api.lead_price": round(l["charge"], 2),
            "ls_api.charge_status": "CHARGED",
            "ls_api.geo": l["zip"],
            "ls_api.category": l["category"],
            "_contacted": "true" if l.get("contacted") else "false",
        })
    write_csv(d / "lsa_leads.csv", rows, list(rows[0].keys()))


def marketplace(out: dict, root: Path):
    write_csv(root / "marketplace" / "marketplace_leads.csv", out["marketplace_leads"],
              ["lead_id", "date", "task", "cost", "zip", "shared_with",
               "duplicate", "out_of_area", "contacted", "credited"])


def offline(out: dict, root: Path):
    # Hand-maintained spreadsheet: inconsistent channel spelling, a month column
    # that is sometimes a month and sometimes a date, free-text notes.
    rows = []
    spellings = ["Direct Mail", "direct mail", "DM", "Truck wrap", "truck wraps",
                 "Radio", "Door hangers", "Sponsorship"]
    for i, o in enumerate(out["offline_spend"]):
        rows.append({
            "Month": o["month"].strftime("%b %Y") if i % 3 else o["month"].isoformat(),
            "Channel": spellings[i % len(spellings)],
            "Campaign": o["campaign"],
            "Amount": f'{o["spend"]:.2f}',
            "Notes": "" if i % 4 else "split invoice w/ prior drop",
        })
    write_csv(root / "offline-spend" / "offline_spend.csv", rows,
              ["Month", "Channel", "Campaign", "Amount", "Notes"])


# ------------------------------------------------------------------ QuickBooks
def quickbooks(out: dict, root: Path, company: str):
    d = root / "quickbooks"
    d.mkdir(parents=True, exist_ok=True)
    periods = sorted({r["period"] for r in out["pl"]})
    accounts: dict[str, dict] = {}
    for r in out["pl"]:
        accounts.setdefault(r["account"], {})[r["period"]] = r["amount"]

    # A real QuickBooks P&L export is not clean tabular data: title rows, an empty
    # first header cell, hierarchy by INDENTATION ONLY (no parent column), and
    # interleaved Total rows that double-count if summed.
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([company])
    w.writerow(["Profit and Loss"])
    w.writerow([f"{periods[0]:%B %Y} - {periods[-1]:%B %Y}"])
    w.writerow([])
    w.writerow([""] + [f"{p:%b %Y}" for p in periods] + ["Total"])

    def section(title, prefix, sign=1):
        w.writerow([title])
        tot = {p: 0.0 for p in periods}
        for acct in sorted(a for a in accounts if a.startswith(prefix)):
            vals = [accounts[acct].get(p, 0.0) * sign for p in periods]
            for p, v in zip(periods, vals):
                tot[p] += v
            w.writerow([f"   {acct}"] + [f"{v:.2f}" if v else "" for v in vals]
                       + [f"{sum(vals):.2f}"])
        w.writerow([f"Total {title}"] + [f"{tot[p]:.2f}" for p in periods]
                   + [f"{sum(tot.values()):.2f}"])
        return tot

    inc = section("Income", "4")
    cogs = section("Cost of Goods Sold", "5", sign=-1)
    gp = {p: inc[p] - cogs[p] for p in periods}
    w.writerow(["GROSS PROFIT"] + [f"{gp[p]:.2f}" for p in periods]
               + [f"{sum(gp.values()):.2f}"])
    exp = section("Expenses", "6", sign=-1)
    ni = {p: gp[p] - exp[p] for p in periods}
    w.writerow(["NET OPERATING INCOME"] + [f"{ni[p]:.2f}" for p in periods]
               + [f"{sum(ni.values()):.2f}"])
    w.writerow(["NET INCOME"] + [f"{ni[p]:.2f}" for p in periods]
               + [f"{sum(ni.values()):.2f}"])
    (d / "profit_and_loss.csv").write_text(buf.getvalue())

    gl = [{"Date": g["date"], "Transaction Type": "Journal Entry",
           "Num": f"ST-{i+4000}", "Name": "", "Memo/Description": g["memo"],
           "Account": g["account"], "Class": g["business_unit"],
           "Split": "-Split-", "Amount": f'{g["amount"]:.2f}'}
          for i, g in enumerate(out["gl"])]
    write_csv(d / "gl_transactions.csv", gl,
              ["Date", "Transaction Type", "Num", "Name", "Memo/Description",
               "Account", "Class", "Split", "Amount"],
              preamble=[company, "Transaction Detail by Account",
                        f"{periods[0]:%B %-d, %Y} - {periods[-1]:%B %-d, %Y}"])

    # payroll uses legal names in `Last, First` form with no shared key
    pay = []
    for r in out["payroll"]:
        parts = r["employee_name"].split()
        pay.append({"Employee": f"{parts[-1]}, {' '.join(parts[:-1])}",
                    "Pay Period Begin": r["period_start"],
                    "Pay Period End": r["period_end"],
                    "Total Hours": r["hours"], "Gross Pay": f'{r["gross_pay"]:.2f}',
                    "Taxes Withheld": f'{r["taxes"]:.2f}',
                    "Net Pay": f'{r["net_pay"]:.2f}',
                    "Employer Burden": f'{r["employer_burden"]:.2f}'})
    write_csv(d / "payroll.csv", pay,
              ["Employee", "Pay Period Begin", "Pay Period End", "Total Hours",
               "Gross Pay", "Taxes Withheld", "Net Pay", "Employer Burden"])


# --------------------------------------------------------------- mess injection
def inject_mess(root: Path):
    """Deliberate defects. Each is a documented real-world failure mode."""
    notes = []
    jobs = root / "servicetitan" / "jobs.csv"
    lines = jobs.read_text().split("\n")
    if len(lines) > 400:
        i = 300
        cells = lines[i].split(",")
        lines[i] = ",".join(cells[1:] + [""])          # shifted column
        if len(lines) > 302:
            c2 = lines[302].split(",")
            if len(c2) > 8:
                c2[8] = "13/45/2026"                    # impossible date
                lines[302] = ",".join(c2)
        jobs.write_text("\n".join(lines))
        notes.append("jobs.csv: one row column-shifted, one impossible date")
    calls = root / "callrail" / "calls.csv"
    dup = root / "callrail" / "calls_2025-07_RESEND.csv"
    dup.write_text(calls.read_text())                   # same month delivered twice
    notes.append("calls: a month re-delivered as *_RESEND.csv, byte-identical")
    (root / "_MESS.md").write_text(
        "# Deliberate defects in this dataset\n\n" +
        "\n".join(f"- {n}" for n in notes) +
        "\n- technician names differ between servicetitan/technicians.csv and "
        "quickbooks/payroll.csv, with no shared key\n"
        "- equipment fields are incompletely populated at field level\n"
        "- a share of calls have source null or \"Direct\" (two distinct failure modes)\n"
        "- refund invoices carry negative amounts\n"
        "- ServiceTitan and QuickBooks revenue do not tie\n"
        "- lsa_leads / marketplace_leads have NO ROWS before their start months\n")
