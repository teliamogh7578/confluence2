# The Proposal — A Predictive, Two-Speed Parking-Enforcement Engine

**Working name: ASTraM-PARK** — a *parking-intelligence module that extends ASTraM* (not a rival
app). Positioning it as an ASTraM extension is deliberate: it rides the brain the city already
built, and it's the one thing that brain is missing.

> **The thesis in one sentence:** *Stop chasing yesterday's illegal parking with static hotspot
> maps; predict tomorrow's, route our 10 tow trucks by traffic impact in real time, and split the
> problem into "enforce it" vs "engineer it away" so the chronic third of the city finally gets a
> structural fix instead of a daily ticket.*

This is the difference between *"a model that shows hotspots"* (what most teams will build, and
what we already have on a wall map) and *"a system that changes how the department deploys."*

---

## 1. The four engines

### Engine 1 — PREDICT (the part everyone else skips)
**Target:** for each ~110 m cell × time-block (e.g. weekday-morning, weekend-evening), forecast
the **expected violation pressure next week / next shift**, and flag **emerging** cells (rising
fast, not yet on anyone's list).

- **Why it's feasible (proven on our data):** hotspots persist 66–73% month-to-month and a
  history-only model already captures **55% of future violations vs a 59% oracle** (see `01-…`).
  So the floor is high and reliable.
- **Why a model still earns its keep:** the ~30% monthly churn + the gap to oracle is real,
  learnable signal. Features that beat naive persistence:
  - recent trend & momentum per cell (is it accelerating?),
  - day-of-week × hour seasonality (markets Sat/Sun, IT corridor weekday AM),
  - calendar/context joins: festivals, paydays, nearby events (from ASTraM's event feed),
    metro/mall proximity (OSM POIs),
  - **bias correction:** model *observed-vs-expected* given patrol supply, so we predict where
    violations *are*, not only where we already book (the evening blind spot problem).
- **Output:** a next-period **risk surface** + a ranked "**Top-N emerging hotspots this week**" list.
- **Model:** gradient-boosted trees or a light spatio-temporal model (ST-GBM / a small
  graph/conv-LSTM if time permits) on the cell×time panel. Baseline = persistence; we report lift
  over baseline honestly.

### Engine 2 — IMPACT (turn "count" into "congestion harm")
The dataset has **no flow variable**, so a raw heatmap ranks a quiet lane = a choked arterial.
We fix that so the tow trucks chase **impact, not tickets** — and we do it **without importing any
external data**, because the **violation taxonomy already encodes obstruction severity**:
```
ImpactScore(cell) = predicted_pressure
                  × severity(violation_sub_types)   (MAIN ROAD / DOUBLE PARKING / NEAR ROAD CROSSING /
                                                      NEAR TRAFFIC-LIGHT-ZEBRA / NEAR BUS-STOP / FOOTPATH ≫ generic NO/WRONG PARKING)
                  × vehicle_footprint(vehicle_type) (BUS/LGV/LORRY > CAR > SCOOTER/MOTORCYCLE)
                  × junction_factor                 (higher when junction_name ≠ "No Junction")
```
**Every input is in the provided dataset.** This is the literal answer to the brief's harder half —
*quantify impact on traffic flow* — and it's what justifies sending a ₹-scarce tow truck to Spot A
over Spot B.

> **Prototype vs production.** The severity/footprint **weights are calibrated from our external
> research** (which contexts truly choke arterials like ORR/Hebbal/KR Market) — research informs the
> constants, the dataset supplies the values. In **production** (roadmap) this proxy is *replaced* by
> measured flow: OSM road criticality + lane-loss + ASTraM live congestion. The prototype ingests none
> of those — see `06-PRD.md` §8.

### Engine 3 — TRIAGE (chronic vs emerging → two different doors)
Every hotspot is auto-classified from its history:
- **CHRONIC** (top-N every month, fixed-location repeat offenders) → **does NOT go to enforcement.**
  It generates a **structural work-order** for DULT/BBMP: candidate for paid on-street bays,
  designated 2-wheeler parking, bollards/footpath protection, or an **Area Parking Plan** trigger.
  *Our data hands DULT the prioritised, evidence-backed list Policy 2.0 has lacked for four years —
  81 spots = a third of the city.*
- **EMERGING / TRANSIENT** → **enforcement work-order**: dynamic tow-truck + officer routing.
- **REPEAT-OFFENDER plates** (34% of volume, 66% fixed-location) → escalation track: warning →
  higher fine → tow priority, tied to the spot.

This triage is the conceptual core and the biggest differentiator — it changes *what enforcement
is for.*

### Engine 4 — DEPLOY + LEARN (close the loop)
- **Deploy:** convert the impact-ranked emerging list into a **shift-level deployment plan** —
  *which* of the 10 tow trucks / which beat officer, to *which* spot, in *which* time-block,
  including the **evening peak** we currently ignore. A simple routing optimiser (capacitated,
  impact-weighted) over the day's predicted hotspots.
- **Quality gate at capture:** a lightweight **booking-validity score** in the app (plate
  legibility, geo/photo consistency, offence-type sanity) to attack the **~30% rejection /
  30-hr lag** — fewer voided bookings, faster SCITA flow.
- **Learn:** because today's `closed`/`action` fields are 100% NULL, we **instrument the outcome**
  going forward (did the cell cool after deployment?) and feed it back next week. The loop is what
  makes it a *system*, not a dashboard — and it publishes the parking layer back into ASTraM.

---

## 2. How it *changes the dynamic* (before → after)

| Dimension | Today | With ASTraM-PARK |
|---|---|---|
| Enforcement stance | Reactive, complaint-driven | **Predictive**, pre-positioned before the jam |
| Hotspot list | 154 static, judgment-chosen | **Live, data-ranked, impact-weighted**, refreshed each shift |
| Scarce assets (10 trucks) | Spread by division | **Routed to highest-impact emerging spots** |
| Chronic spots | Ticketed daily, forever | **Handed to DULT as structural work-orders** (paid bays/APP) |
| Evening peak | ~0% enforcement | **Explicitly scheduled** |
| Back-office | 30% rejected, 30-hr lag | **Quality-scored at capture**, faster SCITA |
| Repeat offenders | Untracked | **Escalation track**, 34% of volume targeted |
| Measurement | None (NULL outcome fields) | **Closed-loop**, did-the-spot-cool KPI |

This is a shift the city is *already reaching for* — ASTraM exists to move from reactive to
proactive; the towing revival exists to hit hotspots; DULT Policy 2.0 exists to price parking.
**We're the connective tissue that makes all three actually run on data instead of judgment.**

---

## 3. KPIs — how we'd prove it "changed the dynamic"
- **Predictive lift:** % of next-week violations captured by our Top-N vs the static-154 baseline
  (we can *backtest this today* on the held-out months — a real number, not a promise).
- **Impact coverage:** share of *impact-weighted* violations covered by N deployed trucks.
- **Chronic offload:** # of structural work-orders generated; # of chronic spots removed from the
  enforcement queue.
- **Waste reduction:** projected drop in rejection rate / validation lag.
- **Evening coverage:** enforcement share moved into 17:00–21:00.

---

## 4. What makes us different from every other team (be deliberate)

> Assume the median submission = parse CSV → cluster points → "here are the hotspots" on a kepler
> map. Here's our distance from that, ranked by how much it matters.

1. **We PREDICT, with a backtested number.** A held-out forecast that beats the persistence/static-154
   baseline, reported honestly with the oracle ceiling. Nobody else will quantify their own ceiling.
2. **The chronic-vs-emerging triage.** Routing a third of the city *away* from enforcement and
   into DULT's structural pipeline is a genuinely original, policy-level idea — and it's backed by
   the 81-cell / 66%-resident finding. This alone separates us.
3. **Impact, not count.** Ranking by carriageway harm — read from the violation taxonomy itself
   (main-road / junction / crossing / double-parking × vehicle footprint) — answers the brief's hard
   half that almost everyone drops, using only the provided data.
4. **We plug into the real stack (ASTraM/ITMS/towing/DULT), today's assets, today's date.** We
   reference the 10 trucks that started 5 April 2026, the 154-spot list, the GBGA fines — a
   department insider's proposal, not a generic ML demo.
5. **We model our own bias.** Observed-vs-expected + the evening blind spot shows we understand
   the data measures *enforcement, not reality* — a maturity signal judges rarely see.
6. **Closed loop + capture-quality.** Attacking the 30% rejection and instrumenting outcomes turns
   it from analytics into operations.

**Things we will NOT do** (because everyone else will): a bare heatmap; a model whose "accuracy"
has no baseline; promising tow-success analytics from 100%-NULL columns; ignoring that Bengaluru
just changed its entire towing posture this April.

---

## 5. Hackathon build plan (what to actually demo)
**Must-have (the spine):**
1. Clean + grid the 298k rows; parse multi-label violations; build the **cell × time panel**.
2. **Backtest the forecast:** train Nov–Feb, predict Mar; show **lift over persistence + the
   static-154 list**, with the oracle ceiling. *(This is the credibility centrepiece.)*
3. **Chronic-vs-emerging classifier** → two output lists (enforcement vs DULT work-orders).
4. **ImpactScore** from the in-dataset taxonomy (violation sub-type × vehicle footprint × junction tag) — no external data.
5. A **map UI** coloured by *impact & predicted risk*, with the **shift deployment plan** and the
   **chronic structural-work-order list** as the two headline outputs.

**Stretch (if time):** bias-corrected risk surface; repeat-offender escalation view; capacitated
truck-routing optimiser; booking-quality score demo; ASTraM-event/calendar features.

**Stack:** Python (pandas/geopandas, scikit-learn / LightGBM, osmnx) + Streamlit or Deck.gl/Folium.
No GPU, no deep learning required — the originality is in the **framing and the loop**, which is
exactly where we out-think teams that only have raw compute.

---

## 6. The one-line pitch to the JCP
*"Sir, we just put 10 tow trucks back on the road against a list we drew from memory. This tells
those trucks where tomorrow's jam will be before it forms, sends the 80 spots no ticket will ever
fix to DULT as paid-parking work-orders, and proves on our own past data that it beats the list
we're using now."*
