"""Parkalore — central configuration.

Stdlib-only (no pandas import at module level) so it is safe to import from both
the production pipeline (src/*.py) and the sandbox stdlib scripts (scripts/*.py).
All values here are the LOCKED decisions from IMPLEMENTATION_PLAN.md §2.
"""
from datetime import timedelta
from pathlib import Path

# ---- paths ----
ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
OUTPUTS_DIR = ROOT / "outputs"
WEB_DATA_DIR = ROOT / "web" / "public" / "data"

# Prefer a local copy at data/violations.csv (robust to the E: drive disconnecting);
# fall back to the provided file on the mounted Windows drive.
_LOCAL_CSV = DATA_DIR / "violations.csv"
DATA_CSV = str(_LOCAL_CSV) if _LOCAL_CSV.exists() else (
    "/mnt/e/flipkart gridlock data/problem 1/"
    "jan to may police violation_anonymized791b166.csv")

# ---- spatial / temporal units ----
GRID_DP = 3                                       # 3-decimal ~110 m grid
IST_OFFSET = timedelta(hours=5, minutes=30)       # created_datetime is UTC (+00)
DAYPARTS = [(0, 6, "Early"), (6, 12, "Morning-peak"),
            (12, 17, "Midday"), (17, 22, "Evening-peak"), (22, 24, "Night")]
EVENING = "Evening-peak"

# ---- backtest split (verified data range: 2023-11-10 .. 2024-04-08) ----
TRAIN_START = "2023-11-10"
TRAIN_END = "2024-02-29"                           # train Nov10 .. Feb
TEST_START = "2024-03-01"                          # predict March (full month)
TEST_END = "2024-03-31"
# April (to 04-08) is partial -> sanity only, never a scored test period

# ---- cell filter: active = recurring OR recently emerging ----
MIN_ACTIVE_WEEKS = 2
RECENT_WEEKS = 3

# ---- target / ranking ----
TARGET = "log1p_count"
CAPTURE_NS = [100, 154, 300]                       # Top-N for Capture@N
STATIC_LIST_N = 154                                # static-154 baseline analog

# ---- deployment (M5 / F6) ----
K_TRUCKS = 10
DEPLOY_MAX_PER_CELL = 1            # spread the fleet over distinct cells, no stacking
RESERVE_EVENING_UNITS = 1         # probe the 0.2% evening blind spot with >=1 unit

# ---- fleet routing (M6) ----
# Assumed average fleet speed in Bengaluru traffic, used only to turn route km
# into an est. drive time. LABELLED as an assumption in the UI (like the severity
# weights); no external travel-time data is ingested.
FLEET_AVG_KMH = 18

# ---- repeat-offender watchlist (M5 / F7) ----
RESIDENT_RADIUS_M = 300            # a repeat plate clustered within 300 m = "resident"
RESIDENT_SHARE = 0.70             # >= 70% of its bookings inside that radius -> resident
OFFENDER_TOP_N = 150              # watchlist length

# repeat-offender escalation ladder (PREVENTION): (min_count, max_count, action, rationale).
# Thresholds are a documented POLICY choice (tunable), like the severity weights.
ESCALATION_TIERS = [
    (2, 4, "SMS warning + e-challan", "First repeats - a nudge deters many before a pattern sets."),
    (5, 10, "Escalating fines", "A clear pattern - graduated penalties raise the cost of re-offending."),
    (11, 20, "ANPR watchlist flag", "Habitual - auto-detect on camera + cumulative fines."),
    (21, 100000, "Impound / permit condition / court", "Chronic offender - enforcement escalates to structural."),
]

# ---- booking-quality classifier (M5 / F8) ----
QUALITY_TOP_DRIVERS = 12          # how many high-reject segments to surface
QUALITY_MIN_SEG = 60             # min bookings for a segment to count as a "driver"

# ---- vehicle footprint (class, weight) — from verified vocab ----
VEHICLE_FOOTPRINT = {
    "SCOOTER": ("two_wheeler", 1.0), "MOTOR CYCLE": ("two_wheeler", 1.0),
    "MOPED": ("two_wheeler", 1.0),
    "PASSENGER AUTO": ("auto", 1.5), "GOODS AUTO": ("auto", 1.6),
    "CAR": ("car", 2.0), "MAXI-CAB": ("car", 2.2), "VAN": ("car", 2.2),
    "JEEP": ("car", 2.2),
    "LGV": ("lgv_tempo", 3.0), "TEMPO": ("lgv_tempo", 3.0),
    "PRIVATE BUS": ("bus_lorry", 4.0), "BUS (BMTC/KSRTC)": ("bus_lorry", 4.0),
    "LORRY": ("bus_lorry", 4.0), "TRUCK": ("bus_lorry", 4.0),
    "MINI BUS": ("bus_lorry", 3.5),
}
DEFAULT_FOOTPRINT = ("other", 1.5)

# ---- violation severity (obstruction harm); parking taxonomy only ----
# weights are sensible defaults calibrated from research (arterial-choke contexts);
# tunable from domain input. Inputs are 100% in-dataset.
VIOLATION_SEVERITY = {
    "PARKING IN A MAIN ROAD": 3.0,
    "DOUBLE PARKING": 3.0,
    "PARKING NEAR ROAD CROSSING": 2.5,
    "PARKING NEAR TRAFFIC LIGHT OR ZEBRA CROSS": 2.5,
    "PARKING ON FOOTPATH": 2.0,
    "PARKING NEAR BUSTOP/SCHOOL/HOSPITAL ETC": 2.0,
    "PARKING OPPOSITE TO ANOTHER PARKED VEHICLE": 1.8,
    "PARKING OTHER THAN BUS STOP": 1.2,
    "WRONG PARKING": 1.0,
    "NO PARKING": 1.0,
}
DEFAULT_SEVERITY = 1.0

# non-parking labels ride along on multi-label rows; ignored for severity, row kept
NON_PARKING_LABELS = {
    "DEFECTIVE NUMBER PLATE", "REFUSE TO GO FOR HIRE", "DEMANDING EXCESS FARE",
    "USING BLACK FILM/OTHER MATERIALS", "WITHOUT SIDE MIRROR", "H T V PROHIBITED",
    "OBSTRUCTING DRIVER", "AGAINST ONE WAY/NO ENTRY", "FAIL TO USE SAFETY BELTS",
    "VIOLATING LANE DISIPLINE", "RIDER NOT WEARING HELMET",
    "2W/3W - USING MOBILE PHONE", "OTHER - USING MOBILE PHONE",
    "CARRYING LENGHTY MATERIAL", "JUMPING TRAFFIC SIGNAL", "U TURN PROHIBITED",
    "STOPING ON WHITE/STOP LINE",
}

JUNCTION_FACTOR = 1.5                              # when junction_name is real
NO_JUNCTION = "No Junction"

# ---- validation states ----
VALID_APPROVED = "approved"
VALID_REJECTED = "rejected"

NULL = "NULL"                                      # the literal NULL string in the CSV

# --------------------------------------------------------------------------- #
#  M7 — Curb Management (geo grounding + structural fixes + pricing)
#  Open-map layer: OSM + Nominatim + Overpass (FREE/OPEN — not paid/keyed).
# --------------------------------------------------------------------------- #
NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
GEO_CACHE = DATA_DIR / "geo_cache.json"
GEO_USER_AGENT = "parkalore-research/1.0 (flipkart-grid hackathon)"
STUDY_DAYS = 151                                   # 2023-11-10 .. 2024-04-08

# OSM highway class -> (group, criticality_rank 1-5, on_street_parking_allowed).
# Arterials (primary/trunk) and major collectors: IRC bars on-street bays -> the
# fix is CLEAR & ENFORCE, never "add a bay". Local/residential roads: bays/permits OK.
ROAD_CLASS = {
    "motorway": ("arterial", 5, False), "motorway_link": ("arterial", 5, False),
    "trunk": ("arterial", 5, False), "trunk_link": ("arterial", 5, False),
    "primary": ("arterial", 4, False), "primary_link": ("arterial", 4, False),
    "secondary": ("collector", 3, False), "secondary_link": ("collector", 3, False),
    "tertiary": ("local", 2, True), "tertiary_link": ("local", 2, True),
    "unclassified": ("local", 2, True), "residential": ("residential", 1, True),
    "living_street": ("residential", 1, True), "service": ("service", 1, True),
}
DEFAULT_ROAD_CLASS = ("local", 2, True)

# Land-use inferred from POI tags / geocoder place names (keyword -> label),
# scanned in order. This OVERRIDES the timestamp-derived archetype when they
# disagree (the map is ground truth; the archetype is a behavioural proxy).
LANDUSE_KEYWORDS = [
    ("market", "market"), ("mandi", "market"), ("bazaar", "market"), ("apmc", "market"),
    ("college", "education"), ("school", "education"), ("university", "education"),
    ("institute", "education"), ("vidya", "education"), ("vidyalaya", "education"),
    ("hospital", "hospital"), ("clinic", "hospital"),
    ("mall", "retail"), ("commercial", "retail"), ("shopping", "retail"), ("complex", "retail"),
    ("industrial", "industrial"), ("industries", "industrial"), ("factory", "industrial"),
    ("metro", "transit"), ("railway", "transit"), ("bus stand", "transit"), ("bus station", "transit"),
    ("temple", "religious"), ("mosque", "religious"), ("church", "religious"),
]
# fallback land-use by road group when no keyword/POI hits
LANDUSE_BY_GROUP = {"arterial": "arterial_corridor", "collector": "collector_commercial",
                    "local": "local_commercial", "residential": "residential", "service": "local_commercial"}

# ---- D1 structural-fix intervention cost bands (LABELLED ASSUMPTIONS, INR) ----
INTERVENTION_COST = {
    "Clear & enforce no-parking (arterial)": "enforcement op-cost",
    "Signage + road markings": "Rs 0.5-2 L",
    "Designated bays + markings": "Rs 1-3 L",
    "Loading/unloading bay (time-windowed)": "Rs 2-5 L",
    "Resident parking permit scheme": "Rs 1-2 L setup",
    "Time-restricted / no-parking zone (school hrs)": "Rs 0.5-2 L",
    "Bollards / footpath protection": "Rs 3-8 L",
    "Paid on-street parking (Area Parking Plan)": "Rs 1-3 L setup",
    "Off-street / MLCP (last resort)": "Rs 4-15 L / slot",
}

# ---- D4 pricing assumptions (EVERY value is a LABELLED ASSUMPTION) ----
# Tariffs anchored to GBA's live 2025 CBD pay-&-park rates (Rs/hr).
PRICE_PER_HOUR = {"two_wheeler": 15, "auto": 20, "car": 30, "lgv_tempo": 40,
                  "bus_lorry": 60, "other": 30}
# Assumed mean paid-session length by vehicle class (hours).
ASSUMED_DWELL_HR = {"two_wheeler": 0.5, "auto": 0.4, "car": 1.0, "lgv_tempo": 0.8,
                    "bus_lorry": 1.0, "other": 0.8}
PRICING_CONVERSION = 0.50          # fraction of illegal-parking events that become paid sessions
PRICING_EVENING_UPLIFT = 1.30      # scale-up for the dawn-to-noon enforcement undercount (bias.py)
PRICING_ELASTICITY = -0.35         # demand response prior (research: -0.3..-0.4)
PRICING_TARGET_OCCUPANCY = 0.85    # SFpark-style target
PRICING_OPERATING_DAYS = 312       # ~6 days/week
PRICING_ESCALATION = 1.5           # DULT 2.0: fee beyond the 1st hour escalates (busy commercial)
# Price-response grid (x the base DULT tariff) for the demand-managed pricing simulator.
PRICE_RESPONSE_GRID = [1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]
