# Product Requirements Document — ASTraM-PARK (Prototype)

| Field | Value |
|---|---|
| **Product** | **ASTraM-PARK** — Predictive Parking-Enforcement Intelligence for Bengaluru |
| **Sub-title** | *Predict tomorrow's illegal-parking hotspots, rank them by traffic-impact, and route enforcement — while sending chronic spots to structural fixes.* |
| **Document type** | Prototype PRD (hackathon build → production roadmap) |
| **Version** | 0.2 (draft) |
| **Date** | 2026-06-15 |
| **Author / Builder** | Claude (builder) · Ankush (product owner, domain input) |
| **Status** | Draft for review |
| **Source docs** | `01-dataset-deep-analysis.md` · `02-current-system-and-the-gap.md` · `03-proposed-system-and-differentiation.md` · `05-dataset-catalogue.md` (research/learning inputs) |

> **Scope rule (v0.2):** the prototype is built **exclusively on the provided BTP parking-violation
> dataset (298,450 rows)**. No external dataset is ingested at runtime. The external sources surveyed
> in `05` (OSM, Uber Movement, ASTraM, congestion APIs, POIs, weather, etc.) were used **only as
> research** — to understand how Bengaluru's traffic, congestion and dense areas behave — and that
> understanding is baked into our **feature design, impact-weights, and validation**, *not* into a
> data pipeline. External fusion is a **production roadmap** item (§14), deliberately out of the prototype.

---

## 1. Executive summary

Illegal parking is the single biggest violation class Bengaluru still enforces **by hand** — the one
major category the city's 87%-AI ITMS cameras cannot see (`02`). Enforcement is reactive: constables
and the **10 tow trucks revived on 5 Apr 2026** chase a **static, hand-picked list of 154 hotspots**,
~30% of bookings are rejected after a 30-hour lag, and the evening peak-congestion window goes
essentially unenforced (`01`).

Our 298k-record dataset alone proves the problem is **predictable** (hotspots persist 66–73% month-to-
month; history forecasts 55% of future violations vs a 59% oracle), **brutally concentrated** (top 5%
of cells = 63.5%), and **two-speed**: 81 chronic cells carry a third of the city and need *structural*
fixes, while a churning emerging set is what enforcement should chase (`01`).

**ASTraM-PARK** is a decision-support system, **trained entirely on the provided dataset**, that
(1) **predicts** next-period hotspots, (2) ranks them by a **traffic-impact proxy derived from the
violation taxonomy itself** (main-road / junction / crossing / double-parking / footpath, weighted by
vehicle footprint), (3) **triages** chronic→DULT vs emerging→enforcement, and (4) outputs a
**shift-level deployment plan** plus a **structural work-order list** — closing the loop on outcomes.

The prototype's credibility centrepiece is a **backtest** on held-out months showing we beat the
persistence baseline and the static-154 list by a measurable margin — a number, not a slogan.

---

## 2. Problem statement & background

- **Operational challenge:** on-street illegal/spillover parking near commercial cores, metro stations
  and events chokes carriageways; enforcement is patrol-based, reactive, and can't be prioritised
  because there is **no map of violations vs. congestion impact** (the official brief).
- **Why it's hard today (4 gaps, from `02`):**
  - **G1** enforcement is reactive & manual — no forecast of where/when next.
  - **G2** the 154-hotspot list is static, judgment-based, leans arterial — missing the CBD-market epicentre our data reveals.
  - **G3** chronic and emerging spots are treated identically — enforcement wasted on 81 spots it can never fix.
  - **G4** the evening peak is unenforced and ~30% of field effort is voided at validation.
- **The seam we fill:** the city has the brain (ASTraM), the eyes (ITMS) and the hands (towing). The
  missing piece is the layer that tells the hands *where to be before the jam forms* and which problems
  to hand to the planners instead. ASTraM-PARK is that layer — and the prototype proves it on our own data.

---

## 3. Goals, non-goals, success metrics

### 3.1 Goals
- **G-1** Forecast next-period parking-violation hotspots per spatial cell × time-block, beating naive baselines on held-out data — **using only the provided dataset.**
- **G-2** Rank hotspots by a **traffic-impact proxy computed from in-dataset signals** (violation sub-type, junction tag, vehicle class) so ranking ≠ raw count.
- **G-3** Automatically **triage** every hotspot into *chronic (→ structural work-order)* vs *emerging (→ enforcement)*.
- **G-4** Produce an actionable **shift deployment plan** for N tow units (where × when), explicitly covering the evening window.
- **G-5** Demonstrate two efficiency levers from the data: a **repeat-offender watchlist** and a **booking-quality score** (cut the 30% rejection).
- **G-6** Present it all on a **map-first UI** a JCP/ACP could read in 30 seconds.

### 3.2 Non-goals (explicitly out of scope for the prototype)
- **No external dataset ingestion** — the prototype is fully self-contained on the provided 298k CSV. (OSM/ASTraM/congestion/POI/weather fusion = production roadmap, §14.)
- Not a production system; not an ITMS/ASTraM replacement; not a field mobile app (roadmap).
- No real-time streaming; batch refresh only.
- No computer vision in the core build (optional stretch).
- No enforcement-outcome analytics from the historical file (its `closed`/`action` fields are 100% NULL — we *instrument* outcomes going forward instead).
- We recommend; humans deploy.

### 3.3 Success metrics
| Metric | Definition | Target (prototype) |
|---|---|---|
| **Capture@N** | % of held-out-month violations in our Top-N predicted cells | **Beat persistence & static-154; ≥90% of oracle** (baseline ≈55% @top-300, oracle ≈59%) |
| **Impact-capture@N** | Same, weighted by the in-dataset impact proxy | Higher than count-only ranking (show re-ranking matters) |
| **Lift over static-154** | Capture of our Top-154 vs the static-list analog | Positive, quantified |
| **Triage precision** | Flagged chronic cells that recur across all train months | ≥80% |
| **Booking-quality AUC** | Predict approved-vs-rejected at capture | AUC ≥ 0.70 |
| **Repeat-offender coverage** | % of violations from flagged watchlist plates | Reproduce the 34% figure |
| **Demo readability** | JCP names the action from one screen | Qualitative |

---

## 4. Users, personas & stakeholders

| Persona | Role | What they get |
|---|---|---|
| **JCP / ACP (Traffic)** — primary | Strategic decision-maker | Impact-ranked hotspot map; where/when to deploy 10 trucks; coverage KPI |
| **Traffic Inspector / beat officer** | Field execution | Per-shift, per-cell pressure forecast (incl. evening) |
| **Tow-truck crew** | Mobile enforcement | Impact-ordered routed stop list |
| **DULT / BBMP planner** | Structural fixes | Prioritised **chronic-spot work-orders** |
| **Back-office validator** | QC of bookings | Capture-quality score → less of the 30% waste |
| **Citizen / commuter** | Indirect | Less choke at chronic spots; (future) public view |

---

## 5. User stories (representative)
- **US-1 (JCP):** see tomorrow's impact-ranked hotspots → deploy 10 trucks where they relieve the most congestion, not where the most tickets were written.
- **US-2 (Inspector):** per-shift, per-cell pressure forecast incl. the evening window → staff present when illegal parking actually peaks.
- **US-3 (DULT planner):** the list of chronic spots enforcement can't fix, with evidence → prioritise paid bays / Area Parking Plans.
- **US-4 (Validator):** bookings flagged by rejection likelihood → review the doubtful first.
- **US-5 (ACP):** watchlist of habitual offender plates tied to spots → escalate on the worst 34%.
- **US-6 (JCP):** did a deployment cool a hotspot next week? → reallocate (closed loop).

---

## 6. Scope — prioritised feature set (builder's call)
| ID | Feature | Engine | Priority |
|---|---|---|---|
| F1 | Data pipeline: load 298k, parse multi-label, build **cell × time-block panel** (provided data only) | foundation | **P0** |
| F2 | **Hotspot forecast model** + backtest vs baselines (centrepiece) | PREDICT | **P0** |
| F3 | **ImpactScore** from in-dataset signals (violation sub-type × junction × vehicle footprint) | IMPACT | **P0** |
| F4 | **Chronic-vs-emerging triage** → two output lists | TRIAGE | **P0** |
| F5 | **Map-first UI**: cells coloured by impact & predicted risk + the two work-order lists | UI | **P0** |
| F6 | **Shift deployment plan** (where × when × unit), evening-aware | DEPLOY | **P1** |
| F7 | **Repeat-offender watchlist** (resident vs roaming, spot-tied) | TRIAGE | **P1** |
| F8 | **Booking-quality score** (predict approved/rejected at capture) | LEARN | **P1** |
| F9 | **Enforcement-bias view** (observed vs expected → hidden hotspots, evening blind spot) | PREDICT | **P2** |
| F10 | **Capacitated tow-truck routing** optimiser | DEPLOY | **P2** |
| F11 | **Closed-loop KPI panel** (did the spot cool? — simulated) | LEARN | **P2** |
| F12 | **CV arm** (optional, future) | optional | **P2** |

---

## 7. Functional requirements (detail) — *all features use only the provided dataset*

### F1 — Data pipeline & feature panel  (P0)
- Ingest the 298,450-row CSV; parse `violation_type` JSON arrays (multi-label); drop the 100%-NULL columns (`closed_datetime`, `action_taken_timestamp`).
- **Spatial unit (DECIDED):** the **3-decimal ~110 m grid** (round lat/long to 3 dp), matching `01` so the prototype reproduces our headline numbers (63.5% / 81 cells / 55% capture) **1:1**. Computed from the dataset's own lat/long — no external boundary files. **H3 is deferred to post-build testing** — and at **res-10** (~15k m²) to actually match this scale, *not* res-9 (~105k m², ~8× coarser). Once the panel exists we A/B both grids on the same backtest.
- **Time unit:** day-of-week × daypart (Early 00–06, Morning-peak 06–12, Midday 12–17, **Evening-peak 17–22**, Night 22–24), derived from the dataset's `created_datetime`.
- **Auxiliary spatial keys, all parsed from the dataset:** `police_station`, `center_code`, and area/pincode tokens parsed from the `location` text field (no external shapefiles).
- Output: a tidy `cell × date × daypart` panel with per-cell counts, violation sub-type mix, vehicle-class mix, junction share, and repeat-offender share.

### F2 — Hotspot forecast model  (P0) — *credibility centrepiece*
- **Target:** expected violation pressure per `cell × daypart` for the next period.
- **Backtest:** train Nov 2023–Feb 2024 → predict **Mar 2024** (held out). Apr is partial (sanity only).
- **Baselines to beat:** (a) persistence (last 4 weeks' mean), (b) all-history mean, (c) **static top-154 analog**. Report the **oracle ceiling** so lift is honest.
- **Model:** **LightGBM** on features **derived entirely from the dataset**:
  - recent counts + trend/momentum per cell (lag-1w, lag-4w mean, slope);
  - daypart, day-of-week, is-weekend, month, week-index (from `created_datetime`);
  - **cell temporal signature** — per-cell day-of-week × daypart profile (the cell's "rhythm") + a behavioral-archetype label (office-morning / school-midday / weekend-market) — a **land-use proxy derived from our own timestamps** (Path A; POI/land-use ingestion stays out of prototype scope). NB: the office-**evening** archetype falls in the 0.2% evening blind spot → surfaced via the F9 bias view, not forecast directly;
  - violation sub-type mix and vehicle-class mix per cell;
  - junction share (`junction_name` ≠ "No Junction");
  - police-station / center-code; parsed area/pincode;
  - repeat-offender density (share of cell volume from ≥2-time plates);
  - "emergence" features (weeks since first seen, recent acceleration).
- **Metrics:** Capture@N, Impact-capture@N, PAI, precision@N, emerging-hotspot recall.
- **How the external research helped (design-time only):** knowing which Bengaluru areas are dense/
  congested and how arterials behave informed *which features to engineer and how to weight impact* —
  the model still trains purely on our data.

### F3 — ImpactScore  (P0) — *in-dataset congestion-impact proxy*
Our file has no flow column, but the **violation taxonomy encodes obstruction severity**. So:
```
impact_per_booking = severity(violation_sub_types) × vehicle_footprint(vehicle_type) × junction_factor
   severity:        MAIN ROAD / DOUBLE PARKING / NEAR ROAD CROSSING / NEAR TRAFFIC-LIGHT-ZEBRA /
                    NEAR BUS-STOP / ON FOOTPATH  ≫  generic NO PARKING / WRONG PARKING
   vehicle_footprint: BUS / LORRY / LGV / TEMPO  >  CAR / MAXI-CAB  >  SCOOTER / MOTORCYCLE
   junction_factor:  higher when junction_name ≠ "No Junction"
ImpactScore(cell, daypart) = predicted_pressure × mean_impact_profile(cell)
```
- **Every input is from the provided dataset.** The severity/footprint **weights are calibrated using
  our external research** (which contexts truly choke arterials like ORR/Hebbal/KR Market) — research
  informs the constants, the dataset supplies the values.
- Output: hotspots ranked by *congestion harm*, not ticket count — answers the brief's hard half **without importing anything**.

### F4 — Chronic-vs-emerging triage  (P0)
- **Chronic:** cell in the top-X% in *every* full training month (the 81-cell finding) AND/OR dominated by resident repeat offenders → **DULT structural work-order** (location, evidence, recommended intervention: paid bay / designated 2W parking / bollard / APP trigger).
- **Emerging:** rising/new cells, not chronic → **enforcement work-order**.
- Each work-order carries an evidence pack (counts, trend, top vehicle classes, junction/footpath flags).

### F5 — Map-first UI  (P0)
- Single-screen Streamlit + pydeck/Folium map of Bengaluru (map *tiles* are a visual backdrop only — no data fused), cells coloured by **ImpactScore** (toggle: predicted risk / raw count / impact).
- Side panels: **Top-N enforcement deployment list** + **Top-N DULT structural work-orders**; filters for daypart, day-of-week, station, vehicle class.
- **Backtest tab:** lift chart (our model vs baselines vs oracle) — the proof slide.

### F6 — Shift deployment plan  (P1)
- For a chosen day × daypart: ordered list *unit → cell → expected pressure/impact → window*, explicitly scheduling 17:00–22:00. Greedy impact-coverage assignment of K units (default 10).

### F7 — Repeat-offender watchlist  (P1)
- Vehicles with ≥3 bookings; **resident** (spread <300 m) vs **roaming**; rank by frequency × impact; tie resident offenders to their chronic spot. Reproduces the 34%-of-volume figure.

### F8 — Booking-quality score  (P1)
- Classifier on the dataset's real `validation_status` (approved vs rejected) using capture-time features (violation sub-type, vehicle class, station, daypart, geo-consistency) → confidence to pre-route the doubtful ~30%.

### F9–F12 (P2)
- **F9** observed-vs-expected bias surface → hidden hotspots + evening blind-spot chart (all internal).
- **F10** capacitated routing for the tow fleet (OR-Tools).
- **F11** closed-loop KPI panel (simulate "did the cell cool next period?" on held-out data).
- **F12** optional CV arm (future).

---

## 8. Data requirements

### 8.1 The only runtime data source
| Dataset | Rows | Fields used | Status |
|---|---|---|---|
| **BTP parking violations (provided)** | 298,450 | lat/long, created_datetime, violation_type, vehicle_type, junction_name, police_station, center_code, location, vehicle_number, validation_status | **In hand — the sole input** |

### 8.2 Research inputs (NOT ingested — design knowledge only)
The `05` shortlist (OSM road+POI, Uber Movement, ASTraM, congestion APIs, POIs, weather, ridership,
etc.) was used to **learn how Bengaluru traffic and dense/congested areas behave**. That learning is
encoded into the prototype as **design choices** — the impact-severity weights, the feature list, and
the sanity-validation of hotspots against known congested zones (ORR, Hebbal, KR Market, Gandhi Nagar).
**None of these datasets are loaded by the prototype.** They reappear only as **production enrichments** in §14.

### 8.3 Data caveats handled internally (from `01`)
Enforcement-bias (data = where we patrol), evening blind spot, 100%-NULL outcome columns — each is
addressed in-model (F9, instrumentation) rather than by importing data.

---

## 9. Technical architecture

```
┌──────────── INGEST & BUILD (batch, single source) ────────────┐
│ provided violations.csv (298k)                                │
│   ─▶ clean / parse multi-label violation_type                 │
│   ─▶ round latlng → 110m cell; created_datetime → daypart/DOW │
│   ─▶ parse location → area/pincode ; police_station/center    │
│        ▼                                                       │
│   cell × date × daypart PANEL   (parquet / DuckDB)            │
└───────────────────────┬────────────────────────────────────────┘
          ┌─────────────┼──────────────┬────────────────┐
          ▼             ▼              ▼                ▼
   PREDICT(LightGBM) IMPACT(taxonomy) TRIAGE(rules)  QUALITY(clf)
          │             │              │                │
          └──────┬──────┴───────┬──────┴────────┬───────┘
                 ▼              ▼               ▼
          Deployment plan   Work-orders   Offender watchlist
                 └──────────────┬───────────────┘
                                ▼
        outputs/*.json ─▶ WEB APP: Next.js + deck.gl on Vercel  (Streamlit = fallback)
```

**Stack (CPU-only, hackathon-friendly, no external data pulls):**
- **Python 3.11**; pandas, numpy, **LightGBM**, scikit-learn, **DuckDB**/parquet. *(Gridding = round lat/long to 3 dp — no library needed; `h3` added only for the post-build grid A/B.)*
- **Frontend (primary):** **Next.js (React) static export on Vercel**, fed by precomputed JSON; map = **deck.gl + MapLibre** (no API token, $0) + Recharts for charts. The Python pipeline is **batch** → emits `outputs/*.json`; **no live ML backend** (Vercel serves a static site). **Streamlit + pydeck = emergency fallback only.**
- **OR-Tools** (P2 routing only). *(geopandas/shapely optional for geometry; no osmnx, no external APIs.)*
- Repo: `data/`, `src/{ingest,features,models,impact,triage,routing}`, `app/streamlit_app.py`, `notebooks/backtest.ipynb`, `outputs/`.
- Reproducible: `make build` → panel; `make backtest` → lift chart; `streamlit run` → demo. No GPU; runs on a laptop; **$0**.

---

## 10. Non-functional requirements
- **Performance:** full pipeline + backtest in minutes on a laptop (298k rows); UI <3 s.
- **Reproducibility:** deterministic seeds; one-command rebuild; results match `01`.
- **Self-contained:** zero network dependency at runtime (works fully offline — a demo asset).
- **Privacy:** vehicle numbers stay anonymised; watchlist shows hashed ids; no PII in UI.
- **Graceful degradation:** if a feature is sparse (e.g., junction tags), the model still runs.
- **Explainability:** every hotspot/work-order carries its "why" (top features, counts, trend).
- **Cost:** $0. **Scalability path:** panel design generalises to daily refresh & other violation classes.

---

## 11. Assumptions, dependencies, risks
| Risk | Likelihood | Mitigation |
|---|---|---|
| No flow variable in the data | Certain | Derive the in-dataset impact proxy (F3); external fusion is roadmap, not prototype |
| Enforcement-bias inflates "hotspots" | High | F9 observed-vs-expected; state limitation openly |
| Sparse `junction_name` (50% "No Junction") | Medium | Junction factor is one of several impact inputs; degrade gracefully |
| Outcome columns 100% NULL | Certain | Don't promise outcome analytics; instrument going forward |
| Scope creep | Medium | P0 (F1–F5) is a complete, winning demo; P1/P2 additive |

**Dependencies:** Python env only. **No external data/API dependency** for the prototype.

---

## 12. Milestones / build plan
| Phase | Deliverable | Features |
|---|---|---|
| **M1 — Foundation** | Clean panel + repo + reproducible build | F1 |
| **M2 — The proof** | Backtest beating baselines, lift chart | F2 |
| **M3 — Impact & triage** | ImpactScore + chronic/emerging lists | F3, F4 |
| **M4 — The demo** | Map-first UI wired to outputs | F5 |
| **M5 — Operational depth** | Deployment plan + offender watchlist + quality score | F6, F7, F8 |
| **M6 — Stretch** | Bias view / routing / closed-loop | F9–F11 |

> P0 = M1–M4 (complete, defensible demo). M5 adds operational teeth. M6 is upside.

---

## 13. Open decisions for product owner (Ankush)
1. **Spatial unit:** ✅ **DECIDED — 3-decimal ~110 m grid** (reproduces `01`'s numbers 1:1). H3 deferred to post-build A/B testing, at **res-10** (res-9 is ~8× coarser, not comparable).
2. **Tow-fleet size K** for the deployment demo (default 10, matching reality) — confirm.
3. **Impact-severity weights:** I'll set sensible defaults from our research; do you want to hand-tune the violation-type / vehicle-type weights from your domain view?
4. **CV arm (F12):** out of P0 by default — confirm out for the hackathon.
5. **Field constraints** you know (shift timings, division boundaries, tow-yard locations) to make routing realistic.
6. **Branding:** keep "ASTraM-PARK" or a standalone name?

---

## 14. Future roadmap (post-prototype → production)
- **External fusion (the deferred enrichments):** join OSM road geometry, ASTraM live 15-min congestion, and POIs to replace the in-dataset impact *proxy* with measured flow impact.
- **ASTraM integration:** publish the parking risk layer back into ASTraM.
- **Mobile field app:** push the shift plan; capture-quality score at booking time.
- **Outcome instrumentation:** record tow/clear actions → populate the NULL outcome fields → real closed-loop learning.
- **DULT pipeline:** auto-generate Area-Parking-Plan candidate lists from chronic spots.
- **Expansion:** generalise to other manual-enforcement classes; multi-city.

---

## 15. References
- `01-dataset-deep-analysis.md` — data structure, patterns, 10 findings, limitations.
- `02-current-system-and-the-gap.md` — Bengaluru enforcement stack + the 4 gaps (sourced).
- `03-proposed-system-and-differentiation.md` — 4-engine concept, before→after, KPIs.
- `05-dataset-catalogue.md` — **research/learning inputs** about Bengaluru traffic (not ingested by the prototype; production enrichments).
