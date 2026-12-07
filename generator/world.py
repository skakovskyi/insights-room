"""Causal simulation of the mock business.

Produces canonical records (plain dicts with logical field names). Format adapters
in writers/ map these onto each source's real column names.

Design notes
------------
Leads are driven by channel spend and cost-per-lead; bookings are capped by
technician capacity; revenue is therefore an *outcome*, not an input. That is what
makes the P2 capacity crunch emerge instead of being asserted: LSA adds leads
without adding techs, so scheduling lag stretches and calls go unbooked for lack of
availability. `target_runrate` in config is a calibration check, not a constraint.
"""
from __future__ import annotations
import random, math, itertools
from collections import defaultdict
from datetime import date, timedelta, datetime, time

import config as C

# cost per lead by channel ($); LSA/marketplace inflate over time (see E1/E5)
CPL_BASE = {
    "google_ads":  62.0,
    "google_lsa":  55.0,
    "marketplace": 28.0,
    "offline":     95.0,
    "organic":      0.0,
    "word_of_mouth": 0.0,
}
# unpaid channels produce leads proportional to paid volume
UNPAID_SHARE = {"organic": 0.22, "word_of_mouth": 0.14}

TRADE_OF = {"hvac_service": "hvac", "hvac_install": "hvac",
            "plumb_service": "plumbing", "plumb_install": "plumbing"}

LINE_OF = {"hvac_service": "service", "plumb_service": "service",
           "hvac_install": "install", "plumb_install": "install"}

TASK_CODES = {
    "hvac_service":  [("HS-DIAG", "Diagnostic fee", 89), ("HS-CAP", "Capacitor replacement", 245),
                      ("HS-RFG", "Refrigerant charge", 320), ("HS-BLW", "Blower motor", 610),
                      ("HS-TUNE", "Precision tune-up", 149), ("HS-CTRL", "Control board", 540)],
    "plumb_service": [("PS-DIAG", "Diagnostic fee", 79), ("PS-DRN", "Drain cleaning", 265),
                      ("PS-LEAK", "Leak repair", 380), ("PS-WHR", "Water heater repair", 420),
                      ("PS-FIX", "Fixture repair", 210)],
    "hvac_install":  [("HI-SYS", "Complete system - equipment", 5200),
                      ("HI-LBR", "Installation labor", 1450),
                      ("HI-MAT", "Line set and materials", 480),
                      ("HI-PRM", "Permit and inspection", 165)],
    "plumb_install": [("PI-WH", "Water heater - equipment", 1450),
                      ("PI-LBR", "Installation labor", 720),
                      ("PI-MAT", "Fittings and materials", 180)],
}
EQUIP_CODES = {"HI-SYS", "PI-WH"}   # E4 supplier increase applies to these

FIRST = ["James","Mary","Robert","Patricia","John","Jennifer","Michael","Linda","David",
         "Elizabeth","William","Barbara","Richard","Susan","Joseph","Jessica","Thomas",
         "Sarah","Charles","Karen","Daniel","Nancy","Matthew","Lisa","Anthony","Betty",
         "Mark","Margaret","Donald","Sandra","Steven","Ashley","Andrew","Kimberly",
         "Joshua","Emily","Kevin","Donna","Brian","Michelle","Marcus","Latoya","Hector",
         "Rosa","Wei","Mei","Dmitri","Olena","Amara","Kwame"]
LAST = ["Smith","Johnson","Williams","Brown","Jones","Garcia","Miller","Davis","Rodriguez",
        "Martinez","Hernandez","Lopez","Gonzalez","Wilson","Anderson","Thomas","Taylor",
        "Moore","Jackson","Martin","Lee","Perez","Thompson","White","Harris","Sanchez",
        "Clark","Ramirez","Lewis","Robinson","Walker","Young","Allen","King","Wright",
        "Scott","Torres","Nguyen","Hill","Flores","Okafor","Petrov","Nakamura","Mbeki"]
STREETS = ["Oak","Maple","Cedar","Pine","Elm","Walnut","Hickory","Dogwood","Magnolia",
           "Sycamore","Birch","Willow","Chestnut","Poplar","Juniper","Laurel"]
SUFFIX = ["St","Ave","Dr","Ln","Ct","Rd","Way","Pl","Blvd","Trce"]

CALL_SOURCES = {"google_ads": "google_paid", "google_lsa": "google_lsa",
                "marketplace": "angi", "offline": "offline_print",
                "organic": "google_organic", "word_of_mouth": "Main Line",
                "repeat": "Main Line", "membership": "Main Line"}

# Share of non-paid demand by stream. Established shops get most service work from
# the existing base, not from advertising -- this is what sets overall volume.
NONPAID_MIX = {"repeat": 0.58, "organic": 0.20,
               "word_of_mouth": 0.12, "membership": 0.10}


def _dst_bounds(year: int) -> tuple[date, date]:
    """US DST: second Sunday in March -> first Sunday in November."""
    d = date(year, 3, 8)
    while d.weekday() != 6:
        d += timedelta(days=1)
    start = d
    d = date(year, 11, 1)
    while d.weekday() != 6:
        d += timedelta(days=1)
    return start, d


def local_offset(d: date) -> str:
    """CallRail stamps company-local time WITH offset, not UTC. The offset moves
    with DST, so a fixed-offset parser breaks across the boundary -- which is a
    deliberate trap in the generated data."""
    s, e = _dst_bounds(d.year)
    return "-05:00" if s <= d < e else "-06:00"


def month_index(d: date, start: date) -> int:
    """1-based month number within the span."""
    return (d.year - start.year) * 12 + (d.month - start.month) + 1


class World:
    def __init__(self, seed: int = C.SEED, today: date | None = None):
        self.rng = random.Random(seed)
        today = today or date.today()
        self.end = today - timedelta(days=C.END_OFFSET_DAYS)
        self.start = (self.end.replace(day=1) - timedelta(days=1)).replace(day=1)
        for _ in range(C.SPAN_MONTHS - 1):
            self.start = (self.start - timedelta(days=1)).replace(day=1)

        self.ids = defaultdict(lambda: itertools.count(1))
        self.out = defaultdict(list)          # table name -> list of dicts

        self.customers: dict[int, dict] = {}
        self.locations: dict[int, dict] = {}
        self.techs: list[dict] = []
        self.csrs: list[dict] = []
        self.agreements: dict[int, dict] = {}
        self.capacity_used: dict[date, int] = defaultdict(int)
        self.spikes: set[date] = set()
        self._degraded_tech: int | None = None
        self._recent: list[int] = []
        self._member_custs: list[int] = []
        self._new_csr_start: date | None = None

    # ------------------------------------------------------------- helpers
    def nid(self, kind: str) -> int:
        return next(self.ids[kind])

    def phase_for(self, d: date) -> C.Phase:
        m = month_index(d, self.start)
        for p in C.PHASES:
            if p.start_month <= m <= p.end_month:
                return p
        return C.PHASES[-1]

    def seasonal(self, d: date, trade: str, install: bool = False) -> float:
        ref = d + timedelta(weeks=C.INSTALL_LEAD_WEEKS) if install else d
        mult = C.SEASONALITY[trade][ref.month]
        if d in self.spikes:
            mult *= self.rng.uniform(*C.SPIKE_MULT)
        return mult

    def _plan_spikes(self):
        y0, y1 = self.start.year, self.end.year
        for yr in range(y0, y1 + 1):
            for _ in range(self.rng.randint(*C.SPIKES_PER_YEAR)):
                mo = self.rng.choice([1, 2, 7, 8, 12])
                try:
                    d0 = date(yr, mo, self.rng.randint(1, 24))
                except ValueError:
                    continue
                if not (self.start <= d0 <= self.end):
                    continue
                for k in range(self.rng.randint(*C.SPIKE_LEN_DAYS)):
                    self.spikes.add(d0 + timedelta(days=k))

    # --------------------------------------------------------- static setup
    def _make_staff(self):
        """Hire technicians over time so tenure is real and ramping is possible."""
        needed = []
        for p in C.PHASES:
            needed.append((p.start_month, p.service_techs, p.install_techs, p.csrs))
        hired_s = hired_i = hired_c = 0
        name_iter = iter(C.TECH_NAMES)
        for (m, s, i, c) in needed:
            hire_day = self.start + timedelta(days=(m - 1) * 30 + self.rng.randint(0, 20))
            hire_day = max(hire_day, self.start)
            # Staff already present when the span opens are VETERANS -- they were
            # hired before our window. Dating them to the span start would make the
            # whole founding crew look like new hires and drag P1 down through the
            # E2 ramp multiplier, which is meant to apply only to the P3 intake.
            def _hired_on():
                return hire_day if m > 1 else self.start - timedelta(
                    days=self.rng.randint(400, 2400))

            for _ in range(s - hired_s):
                fam, legal = next(name_iter)
                self.techs.append({"technician_id": self.nid("tech"), "name": fam,
                                   "legal_name": legal, "role": "Service Technician",
                                   "hire_date": _hired_on(), "active": True,
                                   "terminated_date": None, "trade": "both"})
                hired_s += 1
            for _ in range(i - hired_i):
                fam, legal = next(name_iter)
                self.techs.append({"technician_id": self.nid("tech"), "name": fam,
                                   "legal_name": legal, "role": "Install Technician",
                                   "hire_date": _hired_on(), "active": True,
                                   "terminated_date": None, "trade": "both"})
                hired_i += 1
            for _ in range(c - hired_c):
                nm = C.CSR_NAMES[hired_c % len(C.CSR_NAMES)]
                self.csrs.append({"csr_id": self.nid("csr"), "name": nm,
                                  "hire_date": _hired_on(), "terminated_date": None})
                hired_c += 1

        # E10 — a CSR leaves and is replaced
        e10 = C.EVENTS["E10_csr_replacement"]
        leave = self.start + timedelta(days=(e10["month"] - 1) * 30)
        if self.csrs:
            self.csrs[0]["terminated_date"] = leave
            self._new_csr_start = leave
            self.csrs.append({"csr_id": self.nid("csr"), "name": "Bree Caldwell",
                              "hire_date": leave, "terminated_date": None})
        # E9 — pick a veteran to degrade
        vets = [t for t in self.techs if t["role"] == "Service Technician"]
        if vets:
            self._degraded_tech = vets[len(vets) // 3]["technician_id"]

    def _new_customer(self, d: date, phase: C.Phase) -> tuple[dict, dict]:
        cid = self.nid("customer")
        nm = f"{self.rng.choice(FIRST)} {self.rng.choice(LAST)}"
        zp = self.rng.choice(C.ZIPS)
        addr = f"{self.rng.randint(100, 9899)} {self.rng.choice(STREETS)} {self.rng.choice(SUFFIX)}"
        phone = f"615{self.rng.randint(2000000, 9999999)}"
        commercial = self.rng.random() < 0.075
        if commercial:
            nm = self.rng.choice(["Harpeth", "Cumberland", "Belle Meade", "Germantown",
                                  "Donelson", "Hillsboro", "Antioch", "Berry Hill"]) + " " + \
                 self.rng.choice(["Properties", "Dental", "Management LLC", "Storage",
                                  "Auto Group", "Clinic", "Apartments", "Church"])
        cust = {"customer_id": cid, "name": nm, "phone": phone,
                "email": f"{nm.split()[0].lower()}@example.com",
                "type": "Commercial" if commercial else "Residential",
                # Terms are the whole reason receivables exist. Residential work is
                # collected at the door; commercial carries net terms.
                "terms_days": self.rng.choice([30, 30, 45, 60]) if commercial else 0,
                "created_on": d, "zip": zp,
                "street": addr, "city": "Nashville", "state": "TN"}
        loc_id = self.nid("location")
        loc = {"location_id": loc_id, "customer_id": cid, "name": nm,
               "street": addr, "city": "Nashville", "state": "TN", "zip": zp,
               "business_unit": self._pick_location(d, phase)}
        self.customers[cid] = cust
        self.locations[loc_id] = loc
        self.out["customers"].append(cust)
        self.out["locations"].append(loc)

        # mess: duplicate a small share of customers with spelling variance
        if self.rng.random() < C.MESS["duplicate_customer_share"]:
            dup = dict(cust)
            dup["customer_id"] = self.nid("customer")
            dup["name"] = nm.replace(" ", "  ") if self.rng.random() < .5 else nm.upper()
            dup["created_on"] = d + timedelta(days=self.rng.randint(1, 60))
            self.out["customers"].append(dup)

        # Equipment: incompleteness is FIELD-level, not row-level. A technician
        # creates the record and fills the easy fields; serial and warranty are what
        # get skipped. ServiceTitan itself flags this and recommends tracking
        # completeness as a KPI. The per-field rates below are assumptions, not
        # researched figures -- no published number exists.
        if self.rng.random() < C.EQUIPMENT_COVERAGE:
            inst = d - timedelta(days=self.rng.randint(200, 5200))
            def keep(pr):
                return self.rng.random() < pr
            self.out["equipment"].append({
                "equipment_id": self.nid("equipment"), "location_id": loc_id,
                "manufacturer": self.rng.choice(C.EQUIPMENT_MAKES) if keep(0.88) else None,
                "model": (f"{self.rng.choice('ABCGHR')}{self.rng.randint(10,99)}"
                          f"{self.rng.choice(['XV','SE','HE','VS'])}{self.rng.randint(10,60)}"
                          if keep(0.70) else None),
                "serial_number": (f"{self.rng.randint(1000,9999)}{self.rng.choice('ABCDEFGH')}"
                                  f"{self.rng.randint(100000,999999)}" if keep(0.50) else None),
                "install_date": inst if keep(0.60) else None,
                "warranty_expiration": (inst + timedelta(days=365 * self.rng.choice([5, 10]))
                                        if keep(0.30) else None),
                "equipment_type": self.rng.choice(["Air Conditioner", "Furnace",
                                                   "Heat Pump", "Water Heater"]),
                "cost": round(self.rng.uniform(1800, 6500), 2) if keep(0.20) else None,
            })
        return cust, loc

    def _pick_location(self, d: date, phase: C.Phase) -> str:
        e8 = C.EVENTS["E8_second_location"]
        if len(phase.locations) > 1 and month_index(d, self.start) >= e8["month"]:
            return "Southeast" if self.rng.random() < e8["share"] else "Main"
        return "Main"

    # ------------------------------------------------------------ main loop
    def _seed_existing_base(self):
        """The business did not begin on day one of the span. Without a pre-existing
        customer base, repeat demand starts at zero and the first months are
        artificially thin, which drags the whole P1 run-rate down."""
        phase = C.PHASES[0]
        for _ in range(2200):
            back = self.rng.randint(30, 2200)
            d0 = self.start - timedelta(days=back)
            cust, loc = self._new_customer(d0, phase)
            cust["created_on"] = d0
            loc["business_unit"] = "Main"
            if back < 760:
                self._recent.append(cust["customer_id"])
        # a modest inherited membership base
        for _ in range(180):
            cid = self.rng.choice(list(self.customers.keys()))
            plan = self.rng.choices(C.MEMBERSHIP_PLANS,
                                    weights=[p["weight"] for p in C.MEMBERSHIP_PLANS])[0]
            aid = self.nid("agreement")
            sold = self.start - timedelta(days=self.rng.randint(1, 360))
            self.agreements[aid] = {"agreement_id": aid, "customer_id": cid,
                                    "plan": plan["name"], "price": plan["price"],
                                    "term_months": plan["term_months"], "sold_on": sold,
                                    "sold_by_id": None, "state": "Active"}
            self._member_custs.append(cid)
            self.out["membership_status_changes"].append({
                "id": self.nid("mevent"), "membership_id": aid, "customer_id": cid,
                "plan": plan["name"], "event_type": "New Sale",
                "activation_method": "Imported from Previous Software",
                "from_status": None, "to_status": "Active",
                "status_change_as_of": sold,
                "duration_months": plan["term_months"],
                "billing_frequency": "Upfront",
                "renewed_from_membership_id": None, "price": plan["price"]})

    def run(self):
        self._plan_spikes()
        self._make_staff()
        self._seed_existing_base()
        d = self.start
        while d <= self.end:
            if d.weekday() < 6:           # Mon-Sat
                self._simulate_day(d)
            d += timedelta(days=1)
        self._finish_memberships()
        self._payroll()
        self._vendor_bills()
        self._ledger_overhead()
        self._monthly_pl()
        return self.out

    def _active_techs(self, d: date, role: str) -> list[dict]:
        return [t for t in self.techs if t["role"] == role
                and t["hire_date"] <= d
                and (t["terminated_date"] is None or t["terminated_date"] > d)]

    def _capacity(self, d: date, phase: C.Phase) -> int:
        n = len(self._active_techs(d, "Service Technician"))
        return max(1, int(round(n * phase.jobs_per_service_tech_day)))

    def _target_demand(self, d: date, phase: C.Phase) -> tuple[float, float]:
        """Service and install job counts needed today to hit the phase run-rate."""
        svc_year = phase.target_runrate * phase.mix["service"] / phase.avg_ticket_service
        inst_year = phase.target_runrate * phase.mix["install"] / phase.avg_ticket_install
        workdays = 26 * 12
        season_s = (self.seasonal(d, "hvac") * 0.62 + self.seasonal(d, "plumbing") * 0.38)
        season_i = (self.seasonal(d, "hvac", install=True) * 0.70
                    + self.seasonal(d, "plumbing", install=True) * 0.30)
        return (svc_year / workdays * season_s, inst_year / workdays * season_i)

    def _poisson(self, lam: float) -> int:
        if lam <= 0:
            return 0
        if lam > 25:
            return max(0, int(round(self.rng.gauss(lam, math.sqrt(lam)))))
        l, k, p = math.exp(-lam), 0, 1.0
        while True:
            p *= self.rng.random()
            if p <= l:
                return k
            k += 1

    def _simulate_day(self, d: date):
        phase = self.phase_for(d)
        m = month_index(d, self.start)

        # ---- 1. paid spend -> paid leads
        paid: list[str] = []
        for ch, monthly in phase.channels.items():
            if monthly <= 0:
                continue
            daily = monthly / 26.0
            cpl = self._cpl(ch, m)
            season = (self.seasonal(d, "hvac") + self.seasonal(d, "plumbing")) / 2
            spend = daily * (0.85 + 0.3 * self.rng.random()) * min(season, 2.0)
            n = self._poisson(spend / cpl)
            contacted = self._record_spend(d, ch, spend, n, phase)
            paid += [ch] * contacted

        # ---- 2. demand targets; non-paid streams fill whatever paid doesn't cover
        svc_t, inst_t = self._target_demand(d, phase)
        # Work back from completed jobs to leads through every attrition step, or the
        # arc undershoots: not all leads book, not all booked jobs complete, and an
        # install only becomes revenue if the estimate is also won.
        completion = 0.95
        # Needed in *booked job* terms, then converted to leads using each lead's own
        # booking rate. Marketplace leads barely book, so counting them as ordinary
        # leads would starve the gap fill and sink the arc in P5/P6.
        needed_booked = (svc_t / completion
                         + inst_t / max(0.02, completion * phase.install_close_rate))
        inst_leads_needed = inst_t / max(0.02, self._lead_book_rate("repeat", phase, True)
                                         * completion * phase.install_close_rate)
        exp_from_paid = sum(self._lead_book_rate(ch, phase) for ch in paid)
        np_rate = sum(wt * self._lead_book_rate(ch, phase)
                      for ch, wt in NONPAID_MIX.items())
        gap = max(0, int(round(max(0.0, needed_booked - exp_from_paid) / max(0.05, np_rate))))
        streams = paid + self.rng.choices(
            list(NONPAID_MIX), weights=list(NONPAID_MIX.values()), k=gap)
        self.rng.shuffle(streams)

        # how many of today's leads are install-intent
        n_install = min(len(streams), self._poisson(inst_leads_needed))
        install_flags = [True] * n_install + [False] * (len(streams) - n_install)
        self.rng.shuffle(install_flags)

        # ---- 3. leads -> bookings (capacity-capped inside _next_slot)
        for ch, is_install in zip(streams, install_flags):
            self._handle_lead(d, phase, ch, self._pick_trade(d, is_install), 0)

        # ---- 4. execute whatever was scheduled for today
        self._execute_scheduled(d, phase)

    def _cpl(self, ch: str, m: int) -> float:
        base = CPL_BASE[ch]
        if ch == "google_lsa":        # E1 — lead cost inflates
            prog = min(1.0, max(0.0, (m - 7) / 24.0))
            return base * (1.0 + 0.55 * prog)
        if ch == "google_ads":
            prog = min(1.0, max(0.0, (m - 1) / 36.0))
            return base * (1.0 + 0.35 * prog)
        return base

    def _pick_trade(self, d: date, is_install: bool = False) -> str:
        h = self.seasonal(d, "hvac")
        p = self.seasonal(d, "plumbing")
        hvac = self.rng.random() < (h / (h + p))
        if is_install:
            return "hvac_install" if hvac else "plumb_install"
        return "hvac_service" if hvac else "plumb_service"

    def _record_spend(self, d: date, ch: str, spend: float, leads: int,
                      phase: C.Phase) -> int:
        """Emit the channel's own records and return how many leads were actually
        worked. For purchased-lead channels a large share are never contacted at all
        (E5b) -- and the dominant reasons are not creditable, so the money is gone."""
        if ch == "google_ads":
            camps = [("Brand", .10), ("AC Repair - Exact", .26),
                     ("Furnace Repair - Exact", .18), ("Drain Cleaning", .16),
                     ("Water Heater", .12), ("AC Replacement - Phrase", .18)]
            for name, share in camps:
                cs = spend * share * self.rng.uniform(0.85, 1.15)
                self.out["ad_spend"].append({
                    "date": d, "channel": ch, "campaign": name,
                    "spend": round(cs, 2),
                    "impressions": int(cs * self.rng.uniform(55, 95)),
                    "clicks": int(cs / self.rng.uniform(7.5, 14.0)),
                    "conversions": int(round(leads * share))})
        elif ch == "google_lsa":
            worked = 0
            for _ in range(leads):
                disputed = self.rng.random() < 0.07
                contacted = self.rng.random() < 0.78
                worked += contacted
                self.out["lsa_leads"].append({
                    "lead_id": self.nid("lsa"), "date": d,
                    "lead_type": self.rng.choice(["PHONE_CALL", "MESSAGE", "BOOKING"]),
                    "charge": round(self._cpl("google_lsa", month_index(d, self.start)), 2),
                    "disputed": disputed,
                    "credited": disputed and self.rng.random() < 0.72,
                    "contacted": contacted,
                    "category": self.rng.choice(["hvac_contractor", "plumber"]),
                    "zip": self.rng.choice(C.ZIPS)})
            return worked
        elif ch == "marketplace":
            e5 = C.EVENTS["E5_marketplace"]
            worked = 0
            for _ in range(leads):
                # E5b: contractors reach only 30-50% of purchased marketplace leads
                contacted = self.rng.random() < 0.58
                worked += contacted
                self.out["marketplace_leads"].append({
                    "lead_id": self.nid("mkt"), "date": d,
                    "cost": round(e5["lead_cost"] * self.rng.uniform(0.75, 1.35), 2),
                    "task": self.rng.choice(["AC repair", "Furnace repair",
                                             "Drain clog", "Water heater install"]),
                    "duplicate": self.rng.random() < e5["dup_share"],
                    "out_of_area": self.rng.random() < e5["out_of_area_share"],
                    "contacted": contacted,
                    "credited": False,
                    "shared_with": self.rng.randint(3, 5),
                    "zip": self.rng.choice(C.ZIPS)})
            return worked
        elif ch == "offline":
            if d.day == 1:
                self.out["offline_spend"].append({
                    "month": d.replace(day=1), "channel": "Direct mail / wraps",
                    "campaign": self.rng.choice(["Spring postcard", "Truck wrap - 3 vans",
                                                 "Door hangers Brentwood", "Little League banner"]),
                    "spend": round(phase.channels["offline"] * self.rng.uniform(0.8, 1.2), 2)})
            return leads
        return leads

    # ------------------------------------------------------------- bookings
    def _handle_lead(self, d: date, phase: C.Phase, ch: str, trade: str, cap: int):
        m = month_index(d, self.start)
        if ch == "membership":
            # Scheduled maintenance under an agreement: proactively booked by the
            # office, so there is no inbound call record for it at all.
            sched = self._next_slot(d, phase)
            if sched is not None:
                cust, _ = self._existing_customer(d, phase)
                self._book_job(d, sched, phase, trade, cust,
                               {"call_id": None, "_channel": "membership"})
            return
        src = CALL_SOURCES[ch]
        unattrib = self.rng.random() < phase.unattributed_call_share
        answered = self.rng.random() < 0.88
        csr = self._pick_csr(d)

        booking_rate = self._lead_book_rate(ch, phase, trade.endswith("_install"))
        # E10 — new CSR books less for a while
        e10 = C.EVENTS["E10_csr_replacement"]
        if self._new_csr_start and csr and csr["hire_date"] == self._new_csr_start:
            if d < self._new_csr_start + timedelta(weeks=e10["weeks"]):
                booking_rate = max(0.1, booking_rate + e10["booking_delta"])

        want = answered and self.rng.random() < booking_rate
        sched = None
        if want:
            sched = self._next_slot(d, phase)
            if sched is None:
                want = False

        reason = None
        if not want:
            reason = ("no availability" if self.rng.random() < phase.unbooked_no_availability
                      else self.rng.choice(["price", "wanted second opinion", "wrong trade",
                                            "called back later", "spam"]))

        cust = None
        if want:
            # Paid channels bring genuinely new customers; the repeat and membership
            # streams are, by definition, the base calling back.
            new_odds = 0.80 if ch in ("google_ads", "google_lsa", "marketplace",
                                      "offline", "organic") else 0.12
            if self.rng.random() < new_odds:
                cust, loc = self._new_customer(d, phase)
                self._touch(cust["customer_id"])
            else:
                cust, loc = self._existing_customer(d, phase)

        # Answer status is three-state in CallRail; voicemail is NOT "answered == false"
        if answered:
            status = "answered"
        else:
            status = "voicemail" if self.rng.random() < 0.32 else "missed"

        # Two distinct attribution failures, and neither is the string "Unknown"
        # (that is only a UI label): null means no visitor session existed at all,
        # "Direct" means a session existed but its origin was unidentifiable.
        if unattrib:
            if self.rng.random() < 0.6:
                source, landing = None, None
            else:
                source, landing = "Direct", self.rng.choice(["/", "/schedule"])
        elif src == "Main Line":
            source, landing = "Main Line", None      # source tracker: no web session
        else:
            source = src
            landing = self.rng.choice(["/ac-repair", "/schedule", "/", "/furnace-repair"])

        # There is no first-class booked field. It is a manually applied tag, so a
        # share of genuinely booked calls simply lack it -- that inconsistency is a
        # selling point rather than noise.
        tags = []
        if want and self.rng.random() < 0.86:
            tags.append("Booked Appointment")
        if status == "answered" and self.rng.random() < 0.08:
            tags.append("Price Shopper")

        dur = (int(abs(self.rng.gauss(300 if want else 170, 120))) + 20 if status == "answered"
               else (int(abs(self.rng.gauss(50, 20))) + 5 if status == "voicemail" else 0))
        ts = datetime.combine(d, time(self.rng.randint(7, 19), self.rng.randint(0, 59),
                                      self.rng.randint(0, 59)))

        call = {"call_id": self.nid("call"),
                "start_time": ts.isoformat(timespec="milliseconds") + local_offset(d),
                "duration": dur, "direction": "inbound",
                "answered": status == "answered", "voicemail": status == "voicemail",
                "answer_status": status,
                "source": source,
                "source_name": ("Website pool" if source in (None, "Direct")
                                else ("Main Line" if source == "Main Line" else src)),
                "medium": (None if source in (None, "Direct", "Main Line")
                           else ("cpc" if "paid" in src or src == "google_lsa" else "organic")),
                "campaign": (None if source in (None, "Direct", "Main Line")
                             else f"{src}:{trade}"),
                "landing_page_url": landing,
                "tracking_phone_number": f"+1615{self.rng.randint(5000000, 5999999)}",
                "customer_phone_number": ("+1" + (cust["phone"] if cust
                                          else f"615{self.rng.randint(2000000, 9999999)}")),
                "first_call": self.rng.random() < 0.74,
                "prior_calls": 0,
                "agent_email": (f"{csr['name'].split()[0].lower()}@ridgelinehome.example"
                                if csr and status == "answered" else None),
                "lead_status": ("good_lead" if want else
                                self.rng.choice(["not_a_lead", None, "good_lead"])),
                "tags": tags,
                # internal only -- stripped by the writer, since no such field exists
                "_booked_truth": bool(want), "_unbooked_reason": reason, "_channel": ch}
        if not call["first_call"]:
            call["prior_calls"] = self.rng.randint(1, 6)
        self.out["calls"].append(call)

        if ch in ("google_ads", "organic") and self.rng.random() < 0.18:
            self.out["form_submissions"].append({
                "form_submission_id": self.nid("form"),
                "submitted_at": call["start_time"],
                "source": call["source"], "source_name": call["source_name"],
                "landing_page_url": self.rng.choice(
                    ["/ac-repair", "/schedule", "/", "/water-heaters", "/furnace-repair"]),
                "customer_phone_number": call["customer_phone_number"],
                "form_name": self.rng.choice(["Schedule Service", "Request Estimate",
                                              "Contact Us"])})

        if want:
            # A booked call that never becomes a job: re-booked under another
            # number, cancelled before entry, or simply never written down.
            if self.rng.random() < 0.031:
                self.out["_booked_no_job"].append(call["call_id"])
            else:
                self._book_job(d, sched, phase, trade, cust, call)

    def _lead_book_rate(self, ch: str, phase: C.Phase, is_install: bool = False) -> float:
        """Probability this lead becomes a booked job. Single source of truth: the
        demand gap math and the per-lead decision must agree or the arc drifts."""
        if ch == "marketplace":
            return C.EVENTS["E5_marketplace"]["close_rate"]
        if ch == "membership":
            return 0.97
        r = phase.booking_rate
        if is_install:
            r *= 1.25                      # an estimate visit is easy to book
        if ch == "repeat":
            r *= 1.22                      # existing customers book readily
        return min(0.95, r)

    def _existing_customer(self, d: date, phase: C.Phase):
        """Pick a returning customer with realistic recency and frequency.

        A real shop's service work comes overwhelmingly from the base it already
        has, and that base is not uniform: members call most, recent customers next,
        and the long tail rarely. Choosing uniformly from every customer ever spreads
        repeat visits so thin that the business reads as if it churns.
        """
        if not self.customers:
            return self._new_customer(d, phase)
        r = self.rng.random()
        cid = None
        if r < 0.34 and self._member_custs:
            cid = self.rng.choice(self._member_custs)          # members call most
        elif r < 0.82 and self._recent:
            cid = self.rng.choice(self._recent)                # seen in the last ~2 years
        if cid is None or cid not in self.customers:
            cid = self.rng.choice(list(self.customers.keys()))
        self._touch(cid)
        locs = [l for l in self.locations.values() if l["customer_id"] == cid]
        return self.customers[cid], (locs[0] if locs else self._new_customer(d, phase)[1])

    def _touch(self, cid: int):
        """Keep a bounded recency window. Repeat demand draws from here, so the
        window size is what sets how concentrated the customer base looks."""
        self._recent.append(cid)
        if len(self._recent) > 3200:
            del self._recent[:600]

    def _next_slot(self, d: date, phase: C.Phase) -> date | None:
        for k in range(0, 21):
            cand = d + timedelta(days=k)
            if cand.weekday() == 6 or cand > self.end:
                continue
            if self.capacity_used[cand] < self._capacity(cand, phase):
                self.capacity_used[cand] += 1
                return cand
        return None

    def _pick_csr(self, d: date):
        act = [c for c in self.csrs if c["hire_date"] <= d
               and (c["terminated_date"] is None or c["terminated_date"] > d)]
        return self.rng.choice(act) if act else None

    def _book_job(self, call_day, sched, phase, trade, cust, call):
        jid = self.nid("job")
        line = LINE_OF[trade]
        types = C.JOB_TYPES[phase.job_type_naming]
        locs = [l for l in self.locations.values() if l["customer_id"] == cust["customer_id"]]
        loc = locs[0] if locs else None
        self.out["_pending"].append({
            "job_id": jid, "customer_id": cust["customer_id"],
            "location_id": loc["location_id"] if loc else None,
            "business_unit": loc["business_unit"] if loc else "Main",
            "job_type_id": C.job_type_id(self.rng.choice(types[trade])),
            "trade": trade, "line": line,
            "created_on": call_day, "scheduled_date": sched,
            "call_id": call["call_id"], "channel": call["_channel"]})

    # ---------------------------------------------------------- do the work
    def _execute_scheduled(self, d: date, phase: C.Phase):
        todo = [j for j in self.out["_pending"] if j["scheduled_date"] == d]
        if not todo:
            return
        self.out["_pending"] = [j for j in self.out["_pending"] if j["scheduled_date"] != d]
        m = month_index(d, self.start)
        for j in todo:
            role = "Install Technician" if j["line"] == "install" else "Service Technician"
            pool = self._active_techs(d, role) or self._active_techs(d, "Service Technician")
            if not pool:
                continue
            tech = self.rng.choice(pool)
            cancelled = self.rng.random() < (0.09 if m in range(7, 13) else 0.04)
            status = "Canceled" if cancelled else "Completed"

            job = {"job_id": j["job_id"], "job_number": 100000 + j["job_id"],
                   "customer_id": j["customer_id"], "location_id": j["location_id"],
                   "business_unit": j["business_unit"],
                   "job_type_id": j["job_type_id"],
                   "status": status, "created_on": j["created_on"],
                   "scheduled_date": d, "completed_on": None if cancelled else d,
                   "technician_id": tech["technician_id"],
                   "campaign": j["channel"] or C.CATCHALL_CAMPAIGN,
                   "trade": j["trade"], "line": j["line"], "active": True}
            self.out["jobs"].append(job)
            appt_id = self.nid("appt")
            self.out["appointments"].append({
                "appointment_id": appt_id, "job_id": j["job_id"],
                "start": datetime.combine(d, time(self.rng.randint(8, 16),
                                                  self.rng.choice([0, 30]))),
                "duration_minutes": (self.rng.choice([480, 600]) if j["line"] == "install"
                                     else self.rng.choice([60, 90, 120, 180])),
                "status": "Canceled" if cancelled else "Done"})
            # Technician assignment lives in the dispatch module, not on the
            # appointment. An install is a two-man crew, so one appointment can carry
            # several assignments -- which is why revenue-per-technician computed from
            # assignments disagrees with the same figure computed from invoice lines.
            crew = [tech]
            if j["line"] == "install":
                mates = [x for x in pool if x["technician_id"] != tech["technician_id"]]
                if mates:
                    crew.append(self.rng.choice(mates))
            for mate in crew:
                self.out["appointment_assignments"].append({
                    "assignment_id": self.nid("assign"), "appointment_id": appt_id,
                    "technician_id": mate["technician_id"],
                    "technician_name": mate["name"],
                    "assigned_on": datetime.combine(d, time(7, 46)),
                    "status": "Done" if status == "Completed" else "Scheduled"})
            if cancelled:
                # jobs.invoiceId is required in ServiceTitan, so a cancelled job
                # already has a zero-dollar invoice attached.
                zid = self.nid("invoice")
                self.out["invoices"].append({
                    "invoice_id": zid, "job_id": j["job_id"],
                    "customer_id": j["customer_id"], "invoice_date": d,
                    "subtotal": 0.0, "tax": 0.0, "total": 0.0,
                    "status": "Canceled", "business_unit": j["business_unit"],
                    "line": j["line"]})
                continue

            ramp = self._ramp(tech, d)
            degr = (C.EVENTS["E9_tech_degrades"]["ticket_mult"]
                    if tech["technician_id"] == self._degraded_tech
                    and m >= C.EVENTS["E9_tech_degrades"]["from_month"] else 1.0)

            if j["line"] == "install":
                won = self.rng.random() < phase.install_close_rate
                # Decision lag stretches with ticket size; a share never decide at
                # all, which is what makes "aging" a real population to describe.
                amt = round(phase.avg_ticket_install * self.rng.uniform(0.6, 1.7), 2)
                big = amt > phase.avg_ticket_install * 1.1
                lag = int(abs(self.rng.gauss(11 if big else 4, 7 if big else 3)))
                open_still = self.rng.random() < (0.17 if big else 0.08)
                decided = None if open_still else d + timedelta(days=lag)
                if decided and decided > self.end:
                    decided, open_still = None, True
                self.out["estimates"].append({
                    "estimate_id": self.nid("estimate"), "job_id": j["job_id"],
                    "presented_on": d, "decided_on": decided, "amount": amt,
                    "status": "Open" if open_still else ("Sold" if won else "Dismissed"),
                    "sold_by_id": tech["technician_id"],
                    # no financing flag exists on a ServiceTitan estimate; only
                    # deposit fields. Financing shows up as a payment type.
                    "deposit_amount": (round(phase.avg_ticket_install * 0.10, 2)
                                       if self.rng.random() < 0.3 else None),
                    "require_deposit_on_signature": self.rng.random() < 0.3})
                if open_still or not won:
                    continue

            # Completed but never invoiced: a real and common gap, and one of the
            # oddities the product surfaces as evidence rather than as a task.
            if self.rng.random() < 0.018:
                self.out["_uninvoiced"].append(job["job_id"])
                self._timesheet(d, job, tech, ramp)
                continue
            self._invoice(d, phase, job, tech, ramp * degr, m)
            self._timesheet(d, job, tech, ramp)
            if j["line"] == "service":
                self._maybe_membership(d, phase, job, tech, m)
                self._maybe_callback(d, phase, job, tech, m)

    def _ramp(self, tech: dict, d: date) -> float:
        e2 = C.EVENTS["E2_new_hire_dip"]
        weeks = (d - tech["hire_date"]).days / 7.0
        if weeks >= e2["ramp_weeks"] or d == tech["hire_date"]:
            return 1.0
        frac = max(0.0, weeks / e2["ramp_weeks"])
        return e2["start_mult"] + (1.0 - e2["start_mult"]) * frac

    def _invoice(self, d, phase, job, tech, mult, m):
        codes = TASK_CODES[job["trade"]]
        n = self.rng.randint(2, 4) if job["line"] == "service" else len(codes)
        picks = self.rng.sample(codes, min(n, len(codes))) if job["line"] == "service" else codes
        inv_id = self.nid("invoice")
        e4 = C.EVENTS["E4_supplier_increase"]

        # Target the phase's average ticket, then distribute it across the chosen
        # line items in proportion to their book prices. Keeps avg_ticket meaningful
        # instead of an emergent accident of how many codes got picked.
        base_ticket = (phase.avg_ticket_service if job["line"] == "service"
                       else phase.avg_ticket_install)
        spread = self.rng.lognormvariate(0, 0.45 if job["line"] == "service" else 0.28)
        target = base_ticket * min(spread, 4.0) * mult
        book_sum = sum(b for _, _, b in picks) or 1.0

        # ~1.2% of invoices end up with no technician on any line at all, so
        # revenue-by-technician silently loses them.
        no_tech = self.rng.random() < 0.012
        items, subtotal = [], 0.0
        for code, desc, base in picks:
            qty = 1
            price = target * (base / book_sum)
            ratio = phase.material_cost_ratio[job["line"]]
            cost = price * ratio
            if code in EQUIP_CODES and m >= e4["month"]:
                cost *= (1 + e4["cost_step"])
                if m >= e4["passthrough_month"]:
                    price *= (1 + e4["cost_step"] * e4["passthrough"])
            # Per-line technician: permit and material lines carry none, so
            # "revenue by technician" from items neither sums to the invoice total
            # nor agrees with the figure from appointment assignments. Both are
            # legitimate and they differ -- a modelling choice the demo should raise.
            line_tech = (None if (code.endswith(("-PRM", "-MAT")) or no_tech)
                         else tech["technician_id"])
            # Many tenants never load labour cost into the price book, so a share of
            # labour lines carry cost 0. Price-book margin then overstates reality --
            # a discoverable defect rather than random noise.
            if code.endswith("-LBR") and self.rng.random() < 0.22:
                cost = 0.0
            items.append({"invoice_item_id": self.nid("invitem"), "invoice_id": inv_id,
                          "task_code": code, "description": desc, "quantity": qty,
                          "unit_price": round(price, 2), "unit_cost": round(cost, 2),
                          "technician_id": line_tech, "_d": d,
                          "total": round(price * qty, 2)})
            subtotal += price * qty
        refund = self.rng.random() < C.MESS["refund_invoice_share"]
        sign = -1 if refund else 1
        tax = subtotal * 0.0925
        inv = {"invoice_id": inv_id, "job_id": job["job_id"],
               "customer_id": job["customer_id"], "invoice_date": d,
               "subtotal": round(sign * subtotal, 2), "tax": round(sign * tax, 2),
               "total": round(sign * (subtotal + tax), 2),
               "status": "Paid" if not refund else "Refunded",
               "business_unit": job["business_unit"], "line": job["line"]}
        self.out["invoices"].append(inv)
        for it in items:
            if refund:
                it["unit_price"] = -it["unit_price"]; it["total"] = -it["total"]
            self.out["invoice_items"].append(it)
        self._settle(inv, job, d, refund)
        # Accrual basis: revenue and its cost post on the INVOICE date. Cash is a
        # separate story now that receivables exist, and the gap between the two is
        # exactly what DSO measures.
        self.out["gl"].append({"date": d, "account": "4000 Service Revenue"
                               if job["line"] == "service" else "4100 Installation Revenue",
                               "amount": round(sign * subtotal, 2),
                               "memo": f"Job {job['job_number']}",
                               "business_unit": job["business_unit"]})
        self.out["gl"].append({"date": d, "account": "5000 Materials and Equipment",
                               "amount": -round(sum(i["unit_cost"] for i in items), 2),
                               "memo": f"Job {job['job_number']} cost",
                               "business_unit": job["business_unit"]})

    def _settle(self, inv, job, d, refund):
        """Emit the payments against an invoice, and leave a balance where one would
        really be left. This is the only reason DSO and an aging report can exist:
        without varied settlement every invoice closes the day it is raised."""
        cust = self.customers.get(job["customer_id"], {})
        terms = cust.get("terms_days", 0)
        total = inv["total"]
        inv["due_on"] = inv["invoice_date"] + timedelta(days=terms)
        if refund:
            pid = self.nid("payment")
            self.out["payments"].append({
                "payment_id": pid, "paid_on": d, "total": total,
                "unapplied_amount": 0.0, "method": "Refund",
                "customer_id": job["customer_id"]})
            self.out["payment_applications"].append({
                "payment_id": pid, "invoice_id": inv["invoice_id"],
                "amount": total, "applied_on": d})
            return

        parts = []
        financed = False
        if job["line"] == "install":
            financed = self.rng.random() < 0.41
            if financed:
                # The lender settles the invoice IN FULL and keeps a dealer fee, so
                # the contractor banks less than the invoice while the invoice still
                # closes. Booking only the net left the fee sitting in receivables
                # forever and buried the aging report under it.
                fee = round(total * self.rng.uniform(0.03, 0.09), 2)
                parts.append((d + timedelta(days=self.rng.randint(4, 12)), total, "Financing"))
                self.out["gl"].append({
                    "date": d, "account": "6800 Financing and Merchant Fees",
                    "amount": -fee, "memo": f"Dealer fee, job {job['job_number']}",
                    "business_unit": job["business_unit"]})
            else:
                dep = round(total * self.rng.uniform(0.25, 0.5), 2)
                parts.append((d - timedelta(days=self.rng.randint(2, 14)), dep, "Deposit"))
                parts.append((d + timedelta(days=self.rng.randint(0, 9)),
                              round(total - dep, 2), self.rng.choice(["Credit Card", "Check"])))
        elif terms:                       # commercial: net terms, and often later
            lag = terms + int(abs(self.rng.gauss(9, 16)))
            if self.rng.random() < 0.09:
                lag += self.rng.randint(30, 95)        # the slow ones
            parts.append((d + timedelta(days=lag), total,
                          self.rng.choice(["Check", "ACH"])))
        else:                             # residential service: paid at the door
            parts.append((d + timedelta(days=self.rng.choice([0, 0, 0, 0, 1, 2, 6, 17])),
                          total, self.rng.choice(["Credit Card", "Check", "Cash"])))

        # A small share never settle, at rates that differ sharply by segment: an
        # install carries a deposit or a lender behind it, commercial carries the
        # most risk. And they do not sit in receivables forever -- a bookkeeper
        # writes them off, which is why a real aging report is mostly current
        # rather than a three-year graveyard.
        default_rate = 0.025 if terms else (0.004 if job["line"] == "install" else 0.018)
        if self.rng.random() < default_rate:
            parts = parts[:-1] if len(parts) > 1 else []
            wo = d + timedelta(days=self.rng.randint(95, 150))
            if wo <= self.end:
                owed = total - sum(a for _, a, _ in parts)
                parts.append((wo, round(owed, 2), "Write-off"))

        for pay_day, amt, method in parts:
            if pay_day > self.end:
                continue
            unapplied = (round(abs(self.rng.gauss(0, 40)), 2)
                         if self.rng.random() < 0.03 else 0.0)
            pid = self.nid("payment")
            self.out["payments"].append({
                "payment_id": pid, "paid_on": pay_day,
                "total": round(amt + unapplied, 2), "unapplied_amount": unapplied,
                "method": method, "customer_id": job["customer_id"]})
            self.out["payment_applications"].append({
                "payment_id": pid, "invoice_id": inv["invoice_id"],
                "amount": round(amt, 2), "applied_on": pay_day})

    def _vendor_bills(self):
        """Materials bought on net terms. Without payables there is no DPO, and
        without DPO the cash conversion cycle is only half a number."""
        by_month = defaultdict(float)
        for it in self.out["invoice_items"]:
            by_month[it.get("_d", self.start).replace(day=1)] += it["unit_cost"] * it["quantity"]
        for mo in sorted(by_month):
            n = self.rng.randint(5, 9)
            for _ in range(n):
                amt = by_month[mo] / n * self.rng.uniform(0.75, 1.25)
                bd = mo + timedelta(days=self.rng.randint(0, 27))
                terms = self.rng.choice([15, 30, 30, 45])
                paid = bd + timedelta(days=terms + int(abs(self.rng.gauss(4, 9))))
                self.out["vendor_bills"].append({
                    "bill_id": self.nid("bill"),
                    "vendor": self.rng.choice(["Ferguson", "Watsco", "Baker Distributing",
                                               "SupplyHouse", "Johnstone Supply", "Winsupply"]),
                    "bill_date": bd, "due_date": bd + timedelta(days=terms),
                    "paid_on": paid if paid <= self.end else None,
                    "amount": round(amt, 2)})

    def _timesheet(self, d, job, tech, ramp):
        base = 8.0 if job["line"] == "install" else self.rng.uniform(1.2, 3.2)
        hours = base / max(0.6, ramp)        # ramping techs are slower
        self.out["timesheets"].append({
            "timesheet_id": self.nid("ts"), "technician_id": tech["technician_id"],
            "job_id": job["job_id"], "date": d, "hours": round(min(hours, 11.0), 2)})

    def _maybe_membership(self, d, phase, job, tech, m):
        attach = phase.membership_attach
        e3 = C.EVENTS["E3_membership_push"]
        if e3["from_month"] <= m <= e3["to_month"]:
            prog = (m - e3["from_month"]) / max(1, e3["to_month"] - e3["from_month"])
            attach = 0.07 + (phase.membership_attach - 0.07) * prog
        if self._ramp(tech, d) < 1.0:
            attach *= C.EVENTS["E2_new_hire_dip"]["attach_mult"]
        if self.rng.random() >= attach:
            return
        plan = self.rng.choices(C.MEMBERSHIP_PLANS,
                                weights=[p["weight"] for p in C.MEMBERSHIP_PLANS])[0]
        aid = self.nid("agreement")
        self.agreements[aid] = {"agreement_id": aid, "customer_id": job["customer_id"],
                                "plan": plan["name"], "price": plan["price"],
                                "term_months": plan["term_months"], "sold_on": d,
                                "sold_by_id": tech["technician_id"], "state": "Active"}
        self._member_custs.append(job["customer_id"])
        self.out["membership_status_changes"].append({
            "id": self.nid("mevent"), "membership_id": aid,
            "customer_id": job["customer_id"], "plan": plan["name"],
            "event_type": "New Sale", "activation_method": "New Sale",
            "from_status": None, "to_status": "Active",
            "status_change_as_of": d,          # a DATE, not a timestamp
            "duration_months": plan["term_months"],
            "billing_frequency": "Upfront",
            "renewed_from_membership_id": None,
            "price": plan["price"]})
        # FSM recognises the agreement at point of sale...
        inv_id = self.nid("invoice")
        self.out["invoices"].append({
            "invoice_id": inv_id, "job_id": job["job_id"],
            "customer_id": job["customer_id"], "invoice_date": d,
            "subtotal": plan["price"], "tax": 0.0, "total": plan["price"],
            "status": "Paid", "business_unit": job["business_unit"],
            "line": "membership"})
        self.out["invoice_items"].append({
            "invoice_item_id": self.nid("invitem"), "invoice_id": inv_id,
            "task_code": "MEM-AGR", "description": f"{plan['name']} service agreement",
            "quantity": 1, "unit_price": plan["price"],
            "unit_cost": round(plan["price"] * 0.15, 2), "total": plan["price"]})
        pid = self.nid("payment")
        self.out["payments"].append({
            "payment_id": pid, "paid_on": d, "total": plan["price"],
            "unapplied_amount": 0.0, "customer_id": job["customer_id"],
            "method": self.rng.choice(["Credit Card", "Check"])})
        self.out["payment_applications"].append({
            "payment_id": pid, "invoice_id": inv_id, "amount": plan["price"],
            "applied_on": d})
        # ...while QuickBooks parks it in deferred revenue and amortises monthly.
        self.out["gl"].append({"date": d, "account": "2300 Deferred Membership Revenue",
                               "amount": plan["price"], "memo": f"Agreement {aid}",
                               "business_unit": job["business_unit"]})

    def _maybe_callback(self, d, phase, job, tech, m):
        rate = 0.021
        if self._ramp(tech, d) < 1.0:
            rate *= C.EVENTS["E2_new_hire_dip"]["callback_mult"]
        if (tech["technician_id"] == self._degraded_tech
                and m >= C.EVENTS["E9_tech_degrades"]["from_month"]):
            rate *= C.EVENTS["E9_tech_degrades"]["callback_mult"]
        if self.rng.random() >= rate:
            return
        back = d + timedelta(days=self.rng.randint(2, 21))
        if back > self.end:
            return
        jid = self.nid("job")
        self.out["jobs"].append({
            "job_id": jid, "job_number": 100000 + jid, "customer_id": job["customer_id"],
            "location_id": job["location_id"], "business_unit": job["business_unit"],
            "job_type_id": C.job_type_id("Warranty Callback"),
            "status": "Completed", "created_on": d, "active": True,
            "scheduled_date": back, "completed_on": back,
            "technician_id": tech["technician_id"], "campaign": C.CATCHALL_CAMPAIGN,
            "trade": job["trade"], "line": "service", "original_job_id": job["job_id"]})

    # ------------------------------------------------------ renewals / close
    def _finish_memberships(self):
        e7 = C.EVENTS["E7_renewal_cliff"]
        for a in self.agreements.values():
            due = a["sold_on"] + timedelta(days=30 * a["term_months"])
            if due > self.end:
                continue
            m = month_index(due, self.start)
            rate = e7["renewal_rate"] if m >= e7["from_month"] else 0.74
            renewed = self.rng.random() < rate
            # The original always expires. A renewal then opens a NEW linked
            # membership rather than extending the old one -- so a renewal is two
            # rows, not one, and auto-renew can fire before the term end.
            self.out["membership_status_changes"].append({
                "id": self.nid("mevent"), "membership_id": a["agreement_id"],
                "customer_id": a["customer_id"], "plan": a["plan"],
                "event_type": "Renewal" if renewed else "Expiration",
                "activation_method": None,
                "from_status": "Active", "to_status": "Expired",
                "status_change_as_of": due,
                "duration_months": a["term_months"], "billing_frequency": "Upfront",
                "renewed_from_membership_id": None, "price": a["price"]})
            if renewed:
                new_id = self.nid("agreement")
                self.out["membership_status_changes"].append({
                    "id": self.nid("mevent"), "membership_id": new_id,
                    "customer_id": a["customer_id"], "plan": a["plan"],
                    "event_type": "Renewal", "activation_method": "Renewal",
                    "from_status": None, "to_status": "Active",
                    "status_change_as_of": due - timedelta(days=self.rng.randint(0, 90)),
                    "duration_months": a["term_months"], "billing_frequency": "Upfront",
                    "renewed_from_membership_id": a["agreement_id"],
                    "price": a["price"]})
            elif self.rng.random() < 0.3:
                self.out["membership_status_changes"].append({
                    "id": self.nid("mevent"), "membership_id": a["agreement_id"],
                    "customer_id": a["customer_id"], "plan": a["plan"],
                    "event_type": "Cancellation", "activation_method": None,
                    "from_status": "Expired", "to_status": "Canceled",
                    "status_change_as_of": due + timedelta(days=self.rng.randint(1, 40)),
                    "duration_months": a["term_months"], "billing_frequency": "Upfront",
                    "renewed_from_membership_id": None, "price": a["price"]})

    OFFICE = [("Marguerite Olanrewaju", "General Manager", 42.0),
              ("Deborah Castellanos", "Office Manager", 27.0),
              ("Yusuf Abdallah", "Dispatcher", 23.0)]

    def _payroll(self):
        d = self.start
        while d <= self.end:
            period_end = d + timedelta(days=13)
            for t in self.techs:
                if t["hire_date"] > period_end or (t["terminated_date"] and t["terminated_date"] < d):
                    continue
                hours = sum(x["hours"] for x in self.out["timesheets"]
                            if x["technician_id"] == t["technician_id"] and d <= x["date"] <= period_end)
                base = 80.0 if hours < 80 else hours
                rate = 23.0 if t["role"] == "Service Technician" else 26.0
                gross = base * rate
                self.out["payroll"].append({
                    "employee_name": t["legal_name"], "period_start": d,
                    "period_end": period_end, "hours": round(base, 2),
                    "gross_pay": round(gross, 2), "taxes": round(gross * 0.0765, 2),
                    "net_pay": round(gross * 0.76, 2),
                    "employer_burden": round(gross * 0.22, 2)})
            # Office staff exist only in payroll -- an inner join to the technician
            # list silently drops overhead labour.
            for nm, role, rate in self.OFFICE:
                gross = 80.0 * rate
                self.out["payroll"].append({
                    "employee_name": nm, "period_start": d, "period_end": period_end,
                    "hours": 80.0, "gross_pay": round(gross, 2),
                    "taxes": round(gross * 0.0765, 2),
                    "net_pay": round(gross * 0.76, 2),
                    "employer_burden": round(gross * 0.22, 2)})
            d = period_end + timedelta(days=1)

    # Overhead as a share of revenue. Field labour goes to COGS (5200), which is
    # what makes gross margin by job line meaningful and lands it near 35% rather
    # than the 55-65% you get by leaving labour out.
    OVERHEAD = {"6150 Administrative Wages": 0.074, "6200 Vehicle and Fuel": 0.050,
                "6300 Rent and Utilities": 0.028, "6400 Insurance": 0.022,
                "6500 Office and Software": 0.018, "6600 Professional Fees": 0.010,
                "6700 Training and Recruiting": 0.008}

    def _ledger_overhead(self):
        """Post field labour to COGS and overhead to 6xxx, monthly, scaled to the
        revenue actually booked that month."""
        rev_m = defaultdict(float)
        for g in self.out["gl"]:
            if g["account"].startswith("4"):
                rev_m[g["date"].replace(day=1)] += g["amount"]
        lab_m = defaultdict(float)
        office = {n for n, _, _ in self.OFFICE}
        for pr in self.out["payroll"]:
            if pr["employee_name"] in office:
                continue
            total = pr["gross_pay"] + pr["employer_burden"]
            span = (pr["period_end"] - pr["period_start"]).days + 1
            for k in range(span):
                day = pr["period_start"] + timedelta(days=k)
                lab_m[day.replace(day=1)] += total / span
        adv_m = defaultdict(float)
        for a in self.out["ad_spend"]:
            adv_m[a["date"].replace(day=1)] += a["spend"]
        for l in self.out["lsa_leads"]:
            if not l.get("credited"):
                adv_m[l["date"].replace(day=1)] += l["charge"]
        for mk in self.out["marketplace_leads"]:
            adv_m[mk["date"].replace(day=1)] += mk["cost"]
        for o in self.out["offline_spend"]:
            adv_m[o["month"].replace(day=1)] += o["spend"]

        for mo in sorted(rev_m):
            post = lambda acct, amt: self.out["gl"].append(
                {"date": mo, "account": acct, "amount": -round(amt, 2),
                 "memo": "Monthly accrual", "business_unit": "Main"})
            if lab_m.get(mo):
                post("5200 Direct Labor", lab_m[mo])
            if adv_m.get(mo):
                post("6100 Advertising and Marketing", adv_m[mo])
            base = rev_m[mo]
            for acct, share in self.OVERHEAD.items():
                post(acct, base * share * self.rng.uniform(0.9, 1.1))

    def _monthly_pl(self):
        by = defaultdict(lambda: defaultdict(float))
        for g in self.out["gl"]:
            by[g["date"].replace(day=1)][g["account"]] += g["amount"]
        for pr in self.out["payroll"]:
            by[pr["period_end"].replace(day=1)]["6000 Wages"] -= pr["gross_pay"] + pr["employer_burden"]
        # amortise deferred membership revenue
        for ev in self.out["membership_status_changes"]:
            if ev["to_status"] != "Active":
                continue
            per = ev["price"] / 12.0
            for k in range(12):
                mo = (ev["status_change_as_of"].replace(day=1)
                      + timedelta(days=31 * k)).replace(day=1)
                if mo > self.end:
                    break
                by[mo]["4200 Membership Revenue"] += per
                by[mo]["2300 Deferred Membership Revenue"] -= per
        for mo in sorted(by):
            for acct, amt in sorted(by[mo].items()):
                self.out["pl"].append({"period": mo, "account": acct, "amount": round(amt, 2)})
