# Problem 1 — Dataset Deep Analysis

*Written from the desk of the Traffic Planning Cell. This is what our own enforcement
records are actually telling us — read past the columns and into the behaviour.*

All figures below are computed on the **full 298,450-row file** (no sampling), Nov 2023–Apr 2024.

---

## 0. What this dataset actually IS (and this matters)

This is not a "traffic dataset." It is the **audit log of our manual on-street parking
enforcement** — every record is a constable or home-guard standing on a street, photographing a
vehicle, and booking it through the mobile app, after which it flows through a back-office
**validation** queue and is pushed to **SCITA** (the state challan/transport pipeline).

That single fact frames everything:
- **Parking is the *only* major violation class our ITMS AI cameras cannot see.** Helmet, signal-jump,
  speed, seatbelt, triple-riding etc. are now 87% camera-detected and 97% contactless. Illegal
  *parking* is still **100% human, patrol-based, reactive.** This file is the fingerprint of that
  manual process — which is exactly the process that needs to change.
- Therefore the data measures **our enforcement activity**, not the **violation reality**. Every
  pattern below must be read with that lens. It's a feature, not a bug — the gap between the two
  is where the opportunity lives.

### Schema, decoded by usefulness
| Useful (signal) | What it gives us |
|---|---|
| `latitude`,`longitude` | 0% null, ~exact — the spine of any spatial model |
| `created_datetime` | when the *booking* was filed (≈ patrol activity, not when parked) |
| `violation_type` (JSON array) | multi-label parking sub-type |
| `vehicle_number` | anonymised but **consistent** → repeat-offender tracking |
| `vehicle_type` / `updated_vehicle_type` | class, + the post-validation correction |
| `police_station` / `center_code` | jurisdiction (53 codes ≈ 55 stations, 1:1) |
| `created_by_id` / `device_id` | the **officer/device** = enforcement supply side |
| `validation_status` / `validation_timestamp` | back-office QC outcome + lag |
| `junction_name` | only 50% tagged; named junction hotspots |

| Dead on arrival | Why |
|---|---|
| `closed_datetime` | **100% NULL** — no outcome/closure data |
| `action_taken_timestamp` | **100% NULL** — cannot measure towing/action |
| `data_sent_to_scita_timestamp` | NULL — only the boolean flag is usable |
| `description` | ~NULL |

> **Honesty note for the pitch:** because closure/action are 100% NULL, we **cannot** claim
> resolution-time or "did towing work" analytics from this file alone. We design around it.

---

## 1. It is a pure *parking* problem — and two-wheelers own it
- **100% of rows are parking-related.** Composition: WRONG PARKING 164,977 · NO PARKING 139,050 ·
  PARKING IN A MAIN ROAD 23,943 · ON FOOTPATH 3,757 · NEAR BUS-STOP/SCHOOL/HOSPITAL 2,403 ·
  DOUBLE PARKING 2,037 · NEAR ROAD CROSSING 1,687 · NEAR TRAFFIC-LIGHT/ZEBRA 525.
- **Vehicle mix:** SCOOTER 94,856 · CAR 88,870 · MOTOR CYCLE 40,811 · PASSENGER AUTO 37,813.
  **Two-wheelers are the #1 illegal-parking class (~45%)**, not cars. This is operationally
  important: two-wheelers are *towable in seconds*, park on footpaths, and cluster around
  markets/metro — they are the highest-yield, lowest-effort enforcement target.

## 2. The problem is brutally concentrated (Pareto, confirmed)
On a ~110 m grid (7,816 occupied cells across the city):
- **Top 1% of cells (78) = 33.1% of all violations.**
- **Top 5% (390) = 63.5%.** · **Top 10% (781) = 77.2%.**
→ This is the single most important operational fact: **fix a few hundred spots and you've
addressed two-thirds of the city's illegal parking.** It mathematically justifies *targeted*
deployment over blanket patrolling — and it's the exact argument for routing our 10 new tow
trucks intelligently.

## 3. The two-speed structure: CHRONIC vs EMERGING *(the most interesting finding)*
Tracking the top-150 cells in each of the 4 full months (Dec–Mar):
- **81 cells were top-150 in *every* month** — permanent, chronic hotspots. **These 81 locations
  alone carry 32.6% of ALL city violations.**
- **~100 cells appeared in only one month** — transient / emerging hotspots that move.
- Union of monthly top-150 = 254 distinct cells.

This splits the problem into two different problems that need two different solutions:
- **Chronic (81 spots, a third of the city):** enforcement will *never* fix these — a constable
  books the same shopfront on Commercial Street every day and it reappears tomorrow. These are
  **structural parking-supply failures** → they belong to DULT Parking Policy 2.0 / Area Parking
  Plans / physical interventions (bollards, paid bays, designated 2W parking), not to a tow truck.
- **Emerging (the churn):** *this* is what a predictive model targets — catch a hotspot the
  week it forms and deploy before it entrenches.

## 4. Hotspots are highly PREDICTABLE — which makes a forecast model viable
- Month-to-month **top-100 cell overlap is 66–73%** → strong persistence.
- **Out-of-sample test:** train on Nov+Dec, predict Jan–Mar. The top-300 *training* cells capture
  **54.9%** of all future violations — against an **oracle ceiling of 59.4%** (the best any
  model could do). Top-100 train cells capture 35.8% (oracle 38.5%).
→ Two conclusions: (a) a *persistence baseline* is already strong, so a predictive product is
**feasible and reliable**; (b) the **~5-point gap to oracle + the 30% monthly churn is exactly
the value a real spatio-temporal model adds** — forecasting *emerging* and *time-shifting*
hotspots that history alone misses. We are not predicting noise; we're predicting a signal that
is ~90% learnable.

## 5. Temporal signal = our shift pattern, with a dangerous blind spot
Hour-of-day of bookings (IST):
- **49.8% of all bookings happen 08:00–13:59.** Peak 10–11 AM.
- **0.2% happen 17:00–21:59** — i.e. *essentially zero enforcement during the evening peak-
  congestion window.* Illegal parking doesn't stop at 5 PM; our booking does.
- Weekends are *higher* than weekdays (Sun 50,162 > Mon 34,680) — commercial/leisure parking load.

**Interpretation & opportunity:** the temporal axis encodes *patrol shifts*, not *violation
timing*. The evening blind spot means the hours when illegal parking does the most congestion
damage are the hours we don't enforce. A "when to deploy" recommendation that pushes capacity
into the evening peak is low-cost and high-impact — and nobody is doing it.

## 6. Repeat offenders are RESIDENT, not roaming *(reframes the whole solution)*
- 231,890 distinct vehicles; **15.3% are repeat offenders**, and **repeat vehicles generate
  34.2% of all violations** (worst single vehicle: 55 bookings in 6 months).
- Of vehicles booked ≥3 times, **66% have *all* their bookings within ~300 m** (median spread
  157 m). They are **habitual offenders at a fixed spot** — the shop owner, the delivery agent,
  the resident with no off-street parking.
→ This means chronic illegal parking is **predictable at the vehicle level and tied to a place.**
Chasing the vehicle around the city is the wrong model; the right model is *"this spot + these
plates, every weekday morning"* → escalating penalties for the plates **and** a structural fix
for the spot.

## 7. The enforcement *supply side* is uneven and unplanned
- **2,667 distinct officers / 3,070 devices** filed these bookings. Median 21 bookings/officer,
  mean 112, max 4,099 — wildly skewed effort.
- Officers active per station ranges **237 (Cubbon Park) down to 35 (Jalahalli)** — a ~7× spread
  that does **not** track violation volume. Enforcement manpower is allocated by legacy posting,
  not by demand. (This is precisely what a demand-driven deployment model corrects.)

## 8. The back-office is slow and wastes a third of the work
- **Median time from booking → validation = 30.6 hours; p90 = 152 hours (6+ days).**
- **~30% of all booked violations are *rejected* at validation** (WRONG PARKING 33.6%, NO PARKING
  25.8%, FOOTPATH 33.8%). Rejection rate varies **21% (Wilson Garden) to 41% (Kodigehalli)** by
  station — i.e. inconsistent booking quality/training, not random.
- 3.6% of validated rows even had the **vehicle class corrected** during QC.
→ One in three constable-bookings is thrown away after a day-plus of latency. That is enormous
wasted field effort and a direct, modellable efficiency target (a quality/consistency score at
the point of capture).

## 9. The geography is the Bengaluru we know
Top chronic cells map to real, nameable pain points — two distinct belts:
- **The old CBD / market belt (the epicentre):** Gandhi Nagar / Majestic (560009), Chickpete &
  KR Market (560002), Shivajinagar–Commercial Street / Sivanchetti Gardens (560042/01), Kamaraj
  Road, Kempegowda Circle, Rajajinagar, Vijayanagar. Dense, mixed-use, near metro & bus hubs.
- **The IT / arterial corridor:** Kadubisanahalli & Devarabeesanahalli on the **ORR**, Bellary
  Road at **Hebbal**, Mysore Road, Sahakar Nagar/Byatarayanapura.

> **A finding worth putting on a slide:** our manual data shows the **CBD market belt** is the
> true parking-violation epicentre, yet the just-revived towing plan's headline corridors lean
> arterial (ORR/Hosur/Bellary). The data says the dynamic tow-routing must explicitly weight the
> market belt too — see `02-current-system-and-the-gap.md`.

---

## 10. What the data CANNOT tell us (state this before a judge does)
1. **No direct traffic-flow / congestion variable exists in the file.** But the **violation taxonomy
   is itself an impact signal** — "PARKING IN A MAIN ROAD", "DOUBLE PARKING", "NEAR ROAD CROSSING",
   "NEAR TRAFFIC LIGHT/ZEBRA", "ON FOOTPATH", plus the `junction_name` tag and `vehicle_type` footprint
   — so we derive an **in-dataset impact proxy** (see `03-…`/`06-…`) rather than importing flow data.
   External traffic datasets were used only as **research** to calibrate the severity weights; the
   prototype ingests none of them. Measured-flow fusion is a production roadmap item.
2. **No enforcement outcome** (`closed`/`action` 100% NULL) → cannot self-evaluate towing success
   from this file; needs to be instrumented going forward.
3. **Enforcement/selection bias** → high counts can mean "high violation" *or* "where patrols
   already stand." Our model must correct observed-vs-expected, not take counts at face value.

These three limits are not weaknesses to hide — they are the **design brief** for the system in
`03-proposed-system-and-differentiation.md`.
