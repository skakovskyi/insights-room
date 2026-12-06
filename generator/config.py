"""Scenario configuration for the mock business.

Implements docs/mock-scenario-detailed.md. All business parameters live here so the
arc is tunable in one place.
"""
from dataclasses import dataclass, field

SEED = 20260101
SPAN_MONTHS = 36
END_OFFSET_DAYS = 3          # data ends this many days before run date

COMPANY = "Ridgeline Home Services"
METRO = "Nashville, TN"
ZIPS = ["37013", "37027", "37064", "37069", "37075", "37115",
        "37138", "37179", "37189", "37211", "37215", "37221"]

# ---------------------------------------------------------------- seasonality
# Multiplier on demand, by trade. See spec §4.
SEASONALITY = {
    "hvac":     {1: 1.25, 2: 1.15, 3: 0.85, 4: 0.70, 5: 0.95, 6: 1.35,
                 7: 1.50, 8: 1.40, 9: 0.90, 10: 0.80, 11: 0.95, 12: 1.15},
    "plumbing": {1: 1.15, 2: 1.10, 3: 0.95, 4: 0.95, 5: 1.00, 6: 1.00,
                 7: 1.00, 8: 1.00, 9: 0.95, 10: 0.95, 11: 1.05, 12: 1.15},
}
INSTALL_LEAD_WEEKS = 3       # install demand leads service demand
SPIKES_PER_YEAR = (2, 3)     # freeze / heat events
SPIKE_LEN_DAYS = (3, 5)
SPIKE_MULT = (2.0, 3.0)


@dataclass
class Phase:
    name: str
    start_month: int                  # 1-based, relative to span start
    end_month: int
    target_runrate: float             # annualised revenue $
    mix: dict                         # service / install / membership shares.
    #   Membership is the AGREEMENT FEE only -- realistically 2-7% of revenue.
    #   Maintenance visits performed under an agreement are service jobs and count in
    #   the service line. An earlier 15-18% membership share was arithmetically
    #   impossible: it implied a ~40% attach rate on every service call.
    service_techs: int
    install_techs: int
    csrs: int
    jobs_per_service_tech_day: float
    avg_ticket_service: float
    avg_ticket_install: float
    channels: dict                    # channel -> monthly spend ($); 0 = unpaid
    booking_rate: float
    install_close_rate: float
    membership_attach: float
    material_cost_ratio: dict         # by line
    unbooked_no_availability: float   # share of unbooked calls blamed on capacity
    call_to_job_lag_days: float       # mean scheduling lag
    unattributed_call_share: float
    job_type_naming: str              # "v1" before the price book edit, "v2" after
    locations: list = field(default_factory=lambda: ["Main"])
    notes: str = ""


PHASES = [
    Phase(
        name="P1 Baseline", start_month=1, end_month=6,
        target_runrate=2_400_000,
        mix={"service": 0.54, "install": 0.44, "membership": 0.02},
        service_techs=6, install_techs=3, csrs=3,
        jobs_per_service_tech_day=3.5,
        avg_ticket_service=340, avg_ticket_install=7_000,
        channels={"google_ads": 8_000, "organic": 0, "word_of_mouth": 0},
        booking_rate=0.62, install_close_rate=0.34, membership_attach=0.06,
        material_cost_ratio={"service": 0.28, "install": 0.41, "membership": 0.15},
        unbooked_no_availability=0.15,
        call_to_job_lag_days=1.5,
        unattributed_call_share=0.18,
        job_type_naming="v1",
        notes="Establishes the 'before'. No LSA, no marketplace, no offline.",
    ),
    Phase(
        name="P2 LSA on", start_month=7, end_month=12,
        target_runrate=2_750_000,
        mix={"service": 0.54, "install": 0.44, "membership": 0.02},
        service_techs=6, install_techs=3, csrs=3,          # deliberately unchanged
        jobs_per_service_tech_day=3.5,                      # at ceiling; LSA surge overruns it
        avg_ticket_service=345, avg_ticket_install=7_100,
        channels={"google_ads": 8_500, "google_lsa": 8_500,
                  "organic": 0, "word_of_mouth": 0},
        booking_rate=0.51,                                  # capacity, not lead quality
        install_close_rate=0.33, membership_attach=0.07,
        material_cost_ratio={"service": 0.28, "install": 0.41, "membership": 0.15},
        unbooked_no_availability=0.45,                       # E1
        call_to_job_lag_days=6.0,                            # E1
        unattributed_call_share=0.20,
        job_type_naming="v1",
        notes="E1: demand outruns capacity. Paying for leads they can't service.",
    ),
    Phase(
        name="P3 Hire five", start_month=13, end_month=18,
        target_runrate=3_400_000,
        mix={"service": 0.55, "install": 0.42, "membership": 0.03},
        service_techs=11, install_techs=3, csrs=3,
        jobs_per_service_tech_day=3.3,
        avg_ticket_service=350, avg_ticket_install=7_200,
        channels={"google_ads": 9_000, "google_lsa": 11_000,
                  "organic": 0, "word_of_mouth": 0},
        booking_rate=0.64, install_close_rate=0.34, membership_attach=0.08,
        material_cost_ratio={"service": 0.28, "install": 0.41, "membership": 0.15},
        unbooked_no_availability=0.18,
        call_to_job_lag_days=2.0,
        unattributed_call_share=0.19,
        job_type_naming="v1",
        notes="E2: new-hire productivity dip, visible only by tech x tenure.",
    ),
    Phase(
        name="P4 Membership push", start_month=19, end_month=24,
        target_runrate=3_900_000,
        mix={"service": 0.53, "install": 0.41, "membership": 0.06},
        service_techs=12, install_techs=4, csrs=3,
        jobs_per_service_tech_day=3.3,
        avg_ticket_service=358, avg_ticket_install=7_400,
        channels={"google_ads": 9_500, "google_lsa": 12_000,
                  "organic": 0, "word_of_mouth": 0},
        booking_rate=0.65, install_close_rate=0.35,
        membership_attach=0.23,                              # E3, ramped in world.py
        material_cost_ratio={"service": 0.28, "install": 0.42, "membership": 0.15},
        unbooked_no_availability=0.17,
        call_to_job_lag_days=2.0,
        unattributed_call_share=0.18,
        job_type_naming="v1",
        notes="E3: recurring base built. Seeds the cohort that renews in P6.",
    ),
    Phase(
        name="P5 Costs and a bad channel", start_month=25, end_month=30,
        target_runrate=4_400_000,
        mix={"service": 0.53, "install": 0.40, "membership": 0.07},
        service_techs=14, install_techs=4, csrs=4,
        jobs_per_service_tech_day=3.3,
        avg_ticket_service=365, avg_ticket_install=7_600,
        channels={"google_ads": 10_000, "google_lsa": 12_500,
                  "marketplace": 4_000, "organic": 0, "word_of_mouth": 0},
        booking_rate=0.63, install_close_rate=0.35, membership_attach=0.24,
        material_cost_ratio={"service": 0.29, "install": 0.48,   # E4 price increase
                             "membership": 0.15},
        unbooked_no_availability=0.19,
        call_to_job_lag_days=2.2,
        unattributed_call_share=0.21,
        job_type_naming="v2",                                 # E6 price book edit
        notes="E4 margin erosion, E5 cheap leads that don't convert, E6 renaming.",
    ),
    Phase(
        name="P6 Scale", start_month=31, end_month=36,
        target_runrate=5_000_000,
        mix={"service": 0.53, "install": 0.40, "membership": 0.07},
        service_techs=20, install_techs=5, csrs=4,
        jobs_per_service_tech_day=3.3,
        avg_ticket_service=372, avg_ticket_install=7_800,
        channels={"google_ads": 11_000, "google_lsa": 13_000,
                  "marketplace": 4_000, "offline": 3_000,
                  "organic": 0, "word_of_mouth": 0},
        booking_rate=0.64, install_close_rate=0.36, membership_attach=0.24,
        material_cost_ratio={"service": 0.29, "install": 0.46, "membership": 0.15},
        unbooked_no_availability=0.18,
        call_to_job_lag_days=2.2,
        unattributed_call_share=0.20,
        job_type_naming="v2",
        locations=["Main", "Southeast"],                      # E8 from M32
        notes="E7 renewal cliff, E8 second location, E9 tech degrades, "
              "E10 CSR replacement, E11 shoulder-season scare.",
    ),
]

# ------------------------------------------------------------------- events
EVENTS = {
    "E1_capacity_crunch":      {"from_month": 7,  "to_month": 12},
    "E2_new_hire_dip":         {"from_month": 13, "to_month": 18,
                                "ramp_weeks": 16, "start_mult": 0.55,
                                "attach_mult": 0.5, "callback_mult": 3.0},
    "E3_membership_push":      {"from_month": 19, "to_month": 24},
    "E4_supplier_increase":    {"month": 26, "cost_step": 0.17,
                                "passthrough_month": 29, "passthrough": 0.55},
    "E5_marketplace":          {"from_month": 25, "lead_cost": 28.0,
                                "close_rate": 0.11, "dup_share": 0.12,
                                "out_of_area_share": 0.09},
    "E6_job_type_rename":      {"month": 25},
    "E7_renewal_cliff":        {"from_month": 31, "renewal_rate": 0.58},
    "E8_second_location":      {"month": 32, "share": 0.22},
    "E9_tech_degrades":        {"from_month": 33, "ticket_mult": 0.70,
                                "callback_mult": 2.0},
    "E10_csr_replacement":     {"month": 33, "weeks": 8, "booking_delta": -0.12},
    "E11_shoulder_scare":      {"month": 34, "mom": -0.14, "yoy": 0.07},
}

# ------------------------------------------------------------- reference data
# ServiceTitan jobs carry only jobTypeId -- there is no type NAME on a job. So the
# P5 "renaming" (E6) is really a second job type record coming into use, and the old
# id keeps its old name on historical rows. Ids are allocated per (version, name).
JOB_TYPE_IDS: dict[str, int] = {}


def job_type_id(name: str) -> int:
    if name not in JOB_TYPE_IDS:
        JOB_TYPE_IDS[name] = 20100 + len(JOB_TYPE_IDS)
    return JOB_TYPE_IDS[name]


# A campaign is never null in ServiceTitan: unattributed work lands on a named
# catch-all, not on a NULL.
CATCHALL_CAMPAIGN = "Unknown / Not Set"

JOB_TYPES = {
    "v1": {
        "hvac_service":  ["AC Repair", "Furnace Repair", "Heat Pump Service",
                          "AC Maintenance", "Furnace Maintenance", "No Cool Diagnostic"],
        "hvac_install":  ["AC Replacement", "Furnace Replacement",
                          "Full System Replacement", "Heat Pump Install"],
        "plumb_service": ["Drain Clean", "Leak Repair", "Toilet Repair",
                          "Faucet Repair", "Water Heater Repair"],
        "plumb_install": ["Water Heater Replacement", "Repipe", "Sewer Line Replacement"],
    },
    "v2": {   # E6 — price book edited at M25
        "hvac_service":  ["A/C Repair", "Furnace Repair", "Heat Pump Service",
                          "A/C Maintenance", "Furnace Maintenance", "No Cool Diagnostic"],
        "hvac_install":  ["A/C Replacement", "Furnace Replacement",
                          "Full System Replacement", "Heat Pump Install"],
        "plumb_service": ["drain-cleaning", "Leak Repair", "Toilet Repair",
                          "Faucet Repair", "Water Heater Repair"],
        "plumb_install": ["Water Heater Replacement", "Repipe", "Sewer Line Replacement"],
    },
}

MEMBERSHIP_PLANS = [
    {"name": "Basic Annual",      "price": 189.0, "term_months": 12, "weight": 0.45},
    {"name": "Comfort Plus",      "price": 299.0, "term_months": 12, "weight": 0.35},
    {"name": "Priority Plumbing", "price": 149.0, "term_months": 12, "weight": 0.20},
]

EQUIPMENT_MAKES = ["Carrier", "Trane", "Lennox", "Goodman", "Rheem", "American Standard"]
EQUIPMENT_COVERAGE = 0.60     # share of locations with an equipment row

# Technician names: (familiar form used in FSM, legal form used in payroll)
TECH_NAMES = [
    ("Bob Sanchez", "Robert Sanchez"), ("Mike Delgado", "Michael Delgado"),
    ("Tony Brooks", "Anthony Brooks"), ("Dave Whitaker", "David Whitaker"),
    ("Chris Pham", "Christopher Pham"), ("Will Okafor", "William Okafor"),
    ("Jim Castellano", "James Castellano"), ("Rick Mendoza", "Ricardo Mendoza"),
    ("Steve Boyd", "Steven Boyd"), ("Dan Reyes", "Daniel Reyes"),
    ("Matt Kowalski", "Matthew Kowalski"), ("Joe Trujillo", "Joseph Trujillo"),
    ("Nate Brennan", "Nathaniel Brennan"), ("Alex Duong", "Alexander Duong"),
    ("Ben Castillo", "Benjamin Castillo"), ("Sam Whitfield", "Samuel Whitfield"),
    ("Tom Iverson", "Thomas Iverson"), ("Ray Okonkwo", "Raymond Okonkwo"),
    ("Phil Marchetti", "Philip Marchetti"), ("Gus Ramirez", "Gustavo Ramirez"),
    ("Ed Lindqvist", "Edward Lindqvist"), ("Vic Obando", "Victor Obando"),
    ("Kenny Brandt", "Kenneth Brandt"), ("Lou Ferraro", "Luigi Ferraro"),
    ("Hank Osei", "Henry Osei"), ("Jerry Vasquez", "Gerald Vasquez"),
    ("Pete Nakamura", "Peter Nakamura"), ("Carl Mbeki", "Carlton Mbeki"),
]

CSR_NAMES = ["Dana Whitlock", "Carmen Ruiz", "Shelly Barnes",
             "Priya Raman", "Tasha Coleman", "Lorena Diaz"]

# Mess injection
MESS = {
    "duplicate_customer_share": 0.02,
    "refund_invoice_share": 0.015,
    "malformed_export_day": True,
    "double_uploaded_month": True,
}
