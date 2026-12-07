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


def _utc_midnight(v):
    """ServiceTitan date-only fields are UTC instants at LOCAL midnight, e.g.
    2026-06-02T05:00:00Z for a Central-time tenant. Naive UTC-date truncation then
    moves the day backwards -- the classic off-by-one-day trap."""
    if v is None:
        return ""
    if isinstance(v, datetime):
        v = v.date()
    from world import local_offset
    off = local_offset(v)                       # "-05:00" / "-06:00"
    hours = -int(off[:3])
    return f"{v.isoformat()}T{hours:02d}:00:00Z"


def _money(v):
    """Accounting-module money is a JSON STRING in ServiceTitan (even `quantity`);
    jpm/salestech money is a number.

    CSV cannot express that asymmetry -- every cell is text -- so what carries over
    here is the formatting it implies: accounting fields are always fixed 2dp while
    salestech fields are left unpadded. The type distinction itself survives only in
    the JSON sample under samples/servicetitan/.
    """
    return "" if v is None else f"{v:.2f}"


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
# Headers are the export API's own camelCase field names, with nested objects
# flattened to dotted columns. There is no published standard ServiceTitan CSV --
# the UI exports PDF/XLSX and the SFTP feed is provisioned per tenant -- so
# inventing snake_case headers would be inventing a format.
def servicetitan(out: dict, root: Path):
    import config as C
    d = root / "servicetitan"
    # Balance as at the export date, which is what a real export gives you: the
    # snapshot, not the history. Reconstructing aging needs the payment dates too.
    paid = {}
    for a in out["payment_applications"]:
        paid[a["invoice_id"]] = paid.get(a["invoice_id"], 0.0) + a["amount"]

    write_csv(d / "customers.csv",
              [{"id": c["customer_id"], "name": c["name"], "type": c["type"],
                "createdOn": _utc_midnight(c["created_on"]),
                "address.street": c["street"], "address.city": c["city"],
                "address.state": c["state"], "address.zip": c["zip"],
                "termsDays": c.get("terms_days", 0),
                "active": True} for c in out["customers"]],
              ["id", "name", "type", "createdOn", "address.street", "address.city",
               "address.state", "address.zip", "termsDays", "active"])

    # Phone and email are a separate contacts resource, not customer fields.
    # Flattening them onto the customer is exactly why phone matching against
    # CallRail is lossy.
    contacts = []
    for c in out["customers"]:
        contacts.append({"id": c["customer_id"] * 10 + 1, "customerId": c["customer_id"],
                         "type": "MobilePhone", "value": c["phone"], "memo": ""})
        if c.get("email"):
            contacts.append({"id": c["customer_id"] * 10 + 2, "customerId": c["customer_id"],
                             "type": "Email", "value": c["email"], "memo": ""})
    write_csv(d / "customer_contacts.csv", contacts,
              ["id", "customerId", "type", "value", "memo"])

    write_csv(d / "locations.csv",
              [{"id": l["location_id"], "customerId": l["customer_id"],
                "name": l["name"], "address.street": l["street"],
                "address.city": l["city"], "address.state": l["state"],
                "address.zip": l["zip"], "businessUnit": l["business_unit"],
                "active": True} for l in out["locations"]],
              ["id", "customerId", "name", "address.street", "address.city",
               "address.state", "address.zip", "businessUnit", "active"])

    # `active` is the only termination signal; there is no terminated_on anywhere.
    write_csv(d / "technicians.csv",
              [{"id": x["technician_id"], "name": x["name"], "role": x["role"],
                "hireDate": _utc_midnight(x["hire_date"]), "active": x["active"]}
               for x in out["techs"]],
              ["id", "name", "role", "hireDate", "active"])

    # Job types are their own table. The P5 rename is a NEW id coming into use --
    # historical rows keep pointing at the old one.
    write_csv(d / "job_types.csv",
              [{"id": i, "name": n, "active": True}
               for n, i in sorted(C.JOB_TYPE_IDS.items(), key=lambda kv: kv[1])],
              ["id", "name", "active"])

    inv_of_job = {}
    for i in out["invoices"]:
        inv_of_job.setdefault(i["job_id"], i["invoice_id"])
    write_csv(d / "jobs.csv",
              [{"id": j["job_id"], "jobNumber": str(j["job_number"]),
                "locationId": j["location_id"], "customerId": j["customer_id"],
                "jobTypeId": j["job_type_id"], "businessUnit": j["business_unit"],
                "jobStatus": j["status"], "createdOn": _utc_midnight(j["created_on"]),
                "scheduledDate": _utc_midnight(j["scheduled_date"]),
                "completedOn": _utc_midnight(j["completed_on"]),
                # non-nullable: a cancelled job already has a $0.00 invoice
                "invoiceId": inv_of_job.get(j["job_id"], ""),
                # never null: unattributed work lands on a named catch-all
                "campaignId": j["campaign"],
                "active": j.get("active", True)} for j in out["jobs"]],
              ["id", "jobNumber", "locationId", "customerId", "jobTypeId",
               "businessUnit", "jobStatus", "createdOn", "scheduledDate",
               "completedOn", "invoiceId", "campaignId", "active"])

    # No technician column: assignment is a separate dispatch entity.
    write_csv(d / "appointments.csv",
              [{"id": a["appointment_id"], "jobId": a["job_id"],
                "start": a["start"].isoformat() + "Z",
                "durationMinutes": a["duration_minutes"],
                "status": a["status"], "active": True} for a in out["appointments"]],
              ["id", "jobId", "start", "durationMinutes", "status", "active"])
    write_csv(d / "appointment_assignments.csv",
              [{"id": a["assignment_id"], "appointmentId": a["appointment_id"],
                "technicianId": a["technician_id"],
                "technicianName": a["technician_name"],
                "assignedOn": a["assigned_on"].isoformat() + "Z",
                "status": a["status"]} for a in out["appointment_assignments"]],
              ["id", "appointmentId", "technicianId", "technicianName",
               "assignedOn", "status"])

    # salestech money is a NUMBER, not a string
    write_csv(d / "estimates.csv",
              [{"id": e["estimate_id"], "jobId": e["job_id"],
                "createdOn": _utc_midnight(e["presented_on"]),
                "subtotal": round(e["amount"], 2), "status.name": e["status"],
                "decidedOn": _utc_midnight(e.get("decided_on")),
                "soldBy": e["sold_by_id"],
                "depositAmount": (e["deposit_amount"] if e["deposit_amount"] else ""),
                "requireDepositOnSignature": e["require_deposit_on_signature"],
                "active": True} for e in out["estimates"]],
              ["id", "jobId", "createdOn", "decidedOn", "subtotal", "status.name",
               "soldBy", "depositAmount", "requireDepositOnSignature", "active"])

    # accounting money is a STRING -- including quantity
    write_csv(d / "invoices.csv",
              [{"id": i["invoice_id"], "job.id": i["job_id"],
                "customer.id": i["customer_id"],
                "referenceNumber": str(100000 + i["job_id"]),
                "invoiceDate": _utc_midnight(i["invoice_date"]),
                "subTotal": _money(i["subtotal"]), "salesTax": _money(i["tax"]),
                "dueOn": _utc_midnight(i.get("due_on")),
                "total": _money(i["total"]),
                "balance": _money(round(i["total"] - paid.get(i["invoice_id"], 0.0), 2)),
                "businessUnit": i["business_unit"], "active": True}
               for i in out["invoices"]],
              ["id", "job.id", "customer.id", "referenceNumber", "invoiceDate",
               "dueOn", "subTotal", "salesTax", "total", "balance", "businessUnit",
               "active"])
    write_csv(d / "invoice_items.csv",
              [{"id": it["invoice_item_id"], "invoiceId": it["invoice_id"],
                "skuName": it["task_code"], "description": it["description"],
                "quantity": _money(it["quantity"]),
                "price": _money(it["unit_price"]), "cost": _money(it["unit_cost"]),
                "total": _money(it["total"]),
                "totalCost": _money(it["unit_cost"] * it["quantity"]),
                "technicianId": it.get("technician_id") or "", "active": True}
               for it in out["invoice_items"]],
              ["id", "invoiceId", "skuName", "description", "quantity", "price",
               "cost", "total", "totalCost", "technicianId", "active"])

    # Payments are many-to-many against invoices, with a real unappliedAmount.
    # A single invoiceId column on a payment would be wrong.
    write_csv(d / "payments.csv",
              [{"id": p["payment_id"], "customerId": p["customer_id"],
                "paidOn": _utc_midnight(p["paid_on"]), "total": _money(p["total"]),
                "unappliedAmount": _money(p["unapplied_amount"]),
                "typeId": str(p["method"]), "active": True} for p in out["payments"]],
              ["id", "customerId", "paidOn", "total", "unappliedAmount", "typeId",
               "active"])
    write_csv(d / "vendor_bills.csv",
              [{"id": b["bill_id"], "vendor": b["vendor"],
                "billDate": _utc_midnight(b["bill_date"]),
                "dueDate": _utc_midnight(b["due_date"]),
                "paidOn": _utc_midnight(b["paid_on"]),
                "amount": _money(b["amount"])} for b in out["vendor_bills"]],
              ["id", "vendor", "billDate", "dueDate", "paidOn", "amount"])
    write_csv(d / "payment_applications.csv",
              [{"paymentId": a["payment_id"], "invoiceId": a["invoice_id"],
                "amount": _money(a["amount"]),
                "appliedOn": _utc_midnight(a["applied_on"])}
               for a in out["payment_applications"]],
              ["paymentId", "invoiceId", "amount", "appliedOn"])

    write_csv(d / "timesheets.csv",
              [{"id": x["timesheet_id"], "technicianId": x["technician_id"],
                "jobId": x["job_id"], "date": _utc_midnight(x["date"]),
                "hours": x["hours"]} for x in out["timesheets"]],
              ["id", "technicianId", "jobId", "date", "hours"])

    write_csv(d / "membership_status_changes.csv",
              [{"id": m["id"], "membershipId": m["membership_id"],
                "customerId": m["customer_id"], "plan": m["plan"],
                "eventType": m["event_type"],
                "activationMethod": m["activation_method"] or "",
                "fromStatus": m["from_status"] or "", "toStatus": m["to_status"],
                "statusChangeAsOf": m["status_change_as_of"].isoformat(),
                "durationMonths": m["duration_months"],
                "billingFrequency": m["billing_frequency"],
                "renewedFromMembershipId": m["renewed_from_membership_id"] or "",
                "price": round(m["price"], 2)} for m in out["membership_status_changes"]],
              ["id", "membershipId", "customerId", "plan", "eventType",
               "activationMethod", "fromStatus", "toStatus", "statusChangeAsOf",
               "durationMonths", "billingFrequency", "renewedFromMembershipId",
               "price"])

    write_csv(d / "equipment.csv",
              [{"id": e["equipment_id"], "locationId": e["location_id"],
                "equipmentType": e["equipment_type"],
                "manufacturer": e["manufacturer"] or "", "model": e["model"] or "",
                "serialNumber": e["serial_number"] or "",
                "installedOn": _utc_midnight(e["install_date"]),
                "manufacturerWarrantyEnd": _utc_midnight(e["warranty_expiration"]),
                "cost": (round(e["cost"], 2) if e["cost"] else ""), "active": True}
               for e in out["equipment"]],
              ["id", "locationId", "equipmentType", "manufacturer", "model",
               "serialNumber", "installedOn", "manufacturerWarrantyEnd", "cost",
               "active"])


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
def inject_mess(root: Path, invoiced_job_ids=None):
    """Deliberate defects. Each is a documented real-world failure mode."""
    notes = []
    jobs = root / "servicetitan" / "jobs.csv"
    lines = jobs.read_text().split("\n")
    if len(lines) > 400:
        # Shift a row whose job HAS an invoice, so the lost id really does orphan
        # something. Picking a row blind can land on a job nothing references.
        i = 300
        if invoiced_job_ids:
            for k in range(300, min(len(lines) - 1, 900)):
                if lines[k].split(",")[0] in invoiced_job_ids:
                    i = k
                    break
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
