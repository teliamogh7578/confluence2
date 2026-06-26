# Parkalore — Implementation Plan

**Repo:** `beastgotfried/flipkart-round2`  ·  **Local:** `~/hackathon/flipkart2/code/`
**Product:** Parkalore — Predictive Parking-Enforcement Intelligence for Bengaluru
**Status:** planning complete → ready to scaffold (M0). Date: 2026-06-16.

> This is the engineering execution plan. It is downstream of the solution docs in
> `../problem1-deepdive/` — the **PRD** (`06-PRD.md`) and **solution brief** (`07-solution-brief.md`)
> are the source of truth for *what* and *why*; this doc is *how* and *in what order*. Every phase
> notes the **submission deliverable** it feeds.

---

## 0. How this maps to the final submission

| Submission field | Produced by | Phase |
|---|---|---|
| Title | fixed: *Parkalore — Predictive Parking-Enforcement Intelligence for Bengaluru* | — |
| Description | `README.md` + brief | M0/M4 |
| Theme | PS-1 (on-street parking intelligence) — Ankush selects | — |
| Snapshots | web-app screenshots | M4 |
| Video URL | demo+pitch (script by Claude, recorded by Ankush) | post-M4 |
| Presentation | deck (content by Claude, slides by Ankush) | post-M3 |
| Demo Link | Vercel-deployed web app | M4 |
| Repository URL | this repo | M0+ |
| Source Code | repo zip | M0+ |
| Instructions to Run | `README.md` | M0/M2 |
| Custom Attachment | PRD + this plan + verified-numbers appendix | M0 |

**Build mode:** Claude authors all code, docs, deck/video content, and verifies numbers via the
stdlib script in *this* sandbox. Ankush runs the heavy stack (pandas/LightGBM/Next.js) on his
machine, deploys to Vercel, records the video, and clicks the uploads. (Sandbox has Python 3.14 but
**no pip / no pandas / no LightGBM** — recommend a **Python 3.11 or 3.12 venv** on Ankush's side, since
3.14 may lack ML wheels.)

---

## 1. Verified data facts (ground truth — recomputed on the real 298k CSV)

Source: `scripts/verify_panel_stdlib.py` (runnable in this sandbox, no deps). These numbers anchor the
build, the deck, and the acceptance criteria — nothing here is from memory.

- **298,450 rows**, 0 unparseable timestamps/coords. **IST range 2023-11-10 → 2024-04-08, 22 weeks.**
  (Filename says "jan to may"; the data is Nov–Apr.)
- **Timezone:** `created_datetime` is **UTC (`+00`)** → must add **+5:30** for IST. Verified: 08–14h =
  49.8%, peak **10–11 AM**; distribution smooth (no artifact). **Enforcement is dawn-to-noon.**
- **Evening blind spot:** 17–22h IST = **0.2%** of bookings. Even 2 PM (14h) is already down to 1.9%.
- **Day of week:** **Sun highest (50,162)**, Mon lowest (34,680). Weekend > weekday.
- **Spatial concentration (3-dp ~110m grid):** **7,816 occupied cells**; top 1% (78) = **33.1%**,
  top 5% (391) = **63.6%**, top 10% (782) = **77.2%**.
- **Active-cell filter (≥2 distinct weeks):** keeps **4,971 cells (63.6%)** but retains **98.0% of
  bookings** → filtering drops a third of cells for only 2% volume loss. **Strong validation of the filter.**
- **Violations (multi-label):** 348,455 labels / 298,450 rows = **1.168 labels/row**; **13.4%** of rows
  multi-label. Parking-obstruction taxonomy (for ImpactScore):
  WRONG PARKING 164,977 · NO PARKING 139,050 · MAIN ROAD 23,943 · ON FOOTPATH 3,757 ·
  NEAR BUSTOP/SCHOOL/HOSPITAL 2,403 · DOUBLE 2,037 · NEAR ROAD CROSSING 1,687 · NEAR TRAFFIC-LIGHT/ZEBRA 525.
  **New finding:** a small non-parking tail exists (DEFECTIVE NUMBER PLATE 7,848, REFUSE TO GO FOR HIRE
  887, BLACK FILM 248, helmet/seatbelt/etc. single digits). Combined <4%, mostly riding on multi-label
  rows → **exclude from obstruction-severity weighting**, keep the row.
- **Vehicle vocab (updated_vehicle_type preferred):** SCOOTER 32.0% · CAR 29.4% · MOTOR CYCLE 13.8% ·
  PASSENGER AUTO 12.6% · MAXI-CAB 4.0% · LGV 2.8% · GOODS AUTO 1.0% · MOPED 0.7% · PRIVATE BUS 0.6% ·
  VAN 0.5% · TEMPO 0.4% · BUS(BMTC/KSRTC) 0.4%. → 2-wheelers ≈ **46.5%**.
- **Validation states (real):** pending **42.0%**, approved **38.7%**, rejected **16.7%**, created1 2.4%,
  processing 0.2%, duplicate 0.1%. **Reject rate of *validated* (appr+rej) = 30.1%.**
  → 42% pending is its own state; compute reject-rate over validated only.
- **Repeat offenders:** 231,890 plates; **15.3% repeat (≥2)**; repeats = **34.2% of volume**; worst plate 55.
- **Junction tagged:** 50.4% of rows have a named junction.

---

## 2. Locked decisions (single source of truth)

1. **Spatial unit:** 3-decimal ~110m grid. (H3 res-10 deferred to post-build A/B.)
2. **Forecast unit:** **cell × week** (~16 train + ~5 test weeks). Daypart kept as a *feature*, not a row.
3. **Spatio-temporal context (Path A):** per-cell **temporal signature** (dow × daypart profile) +
   **behavioral archetype** (office-morning / school-midday / weekend-market) as a **land-use proxy from
   our own timestamps**. No POI ingested. Office-evening surge stays the blind spot → F9 bias view.
4. **Rejected bookings:** keep all in counts; reject-rate = **reliability feature + "operational-waste"
   layer (3rd triage door)**; **kept OUT of the impact score**. Reject-rate computed on training window only.
5. **Cell filter:** active cells = ≥2 distinct weeks **OR** activity in the most recent ~3 weeks (keeps emergence).
6. **Target:** **`log1p(count)` regression, then rank** by prediction (metric = Capture@N).
7. **Frontend:** Next.js static export on **Vercel** (deck.gl + MapLibre, no token; Recharts), fed by
   precomputed JSON. **Streamlit + pydeck = emergency fallback only.**
8. **Scope:** prototype uses **only the provided 298k CSV**. External data = research/roadmap, never ingested.
9. **K (tow fleet) = 10** for the deployment demo.

---

## 3. Repository layout

```
flipkart-round2/  ( = code/ )
├── README.md                 # pitch + run instructions + demo/deck links   [Description, Instructions]
├── IMPLEMENTATION_PLAN.md    # this file
├── requirements.txt          # pinned, py3.11/3.12
├── Makefile                  # make ingest|panel|backtest|outputs|web
├── .gitignore                # ignores data/, web/node_modules, *.parquet
├── config.py                 # ALL params from §2 + paths + vehicle/severity maps
├── data/                     # gitignored; symlink or path to the E: CSV
├── src/
│   ├── ingest.py             # CSV → clean tidy events (NULL→NaN, IST, parse labels, footprint, cell)
│   ├── panel.py              # events → cell×week panel + active filter
│   ├── features.py           # lags/trend, seasonality, signature, reject-rate
│   ├── archetypes.py         # UMAP/PCA clustering of cell signatures
│   ├── model.py              # LightGBM (log1p) train/predict, leakage-safe
│   ├── backtest.py           # baselines + oracle + Capture@N / Impact-capture / PAI / lift
│   ├── impact.py             # ImpactScore = severity × footprint × junction
│   ├── triage.py             # chronic / emerging / waste-layer
│   ├── deploy.py             # K=10 greedy impact-coverage shift plan          [P1]
│   ├── offenders.py          # resident/roaming watchlist                       [P1]
│   ├── quality.py            # booking-quality classifier on validation_status  [P1]
│   └── export_json.py        # write outputs/*.json (the web contract)
├── scripts/
│   └── verify_panel_stdlib.py  # sandbox-runnable verifier (already done)
├── outputs/                  # committed JSON artifacts (small, cell-level)
├── docs/                     # final documentation copied into the repo
│   └── (06-PRD, 07-brief, 01-03 deepdive)
└── web/                      # Next.js app → Vercel
    ├── package.json
    ├── app/ (or pages/)
    ├── components/  Map · BacktestChart · WorkOrderList · DeployPlan · ArchetypeMap
    └── public/data/ → outputs/*.json
```

---

## 4. Architecture (batch → JSON → static site)

```
 provided CSV (109MB, E:)
        │  src/ingest.py
        ▼
 tidy events (parquet)
        │  src/panel.py + features.py + archetypes.py
        ▼
 cell×week panel  ──► src/model.py + backtest.py ──► forecast + lift
        │                                              │
        ├──► src/impact.py ─► ImpactScore             │
        ├──► src/triage.py ─► chronic / emerging / waste
        └──► src/{deploy,offenders,quality}.py  [P1]
                         │
                         ▼  src/export_json.py
                 outputs/*.json   (committed, small)
                         │  git push
                         ▼
              Next.js static site on Vercel   (Streamlit = fallback)
```

No live ML on Vercel — everything is precomputed. Ankush's loop: `make outputs` → `git push` → Vercel auto-deploys.

---

## 5. JSON data contract (Python → web handoff)

Frozen at M3 so the web app and pipeline develop in parallel.

| File | Shape | Used by |
|---|---|---|
| `meta.json` | `{data_range, n_rows, params, generated_at}` | header/about |
| `cells.json` | `[{cell_id, lat, lng, station, count, pred_pressure, risk_rank, impact_score, impact_rank, archetype, class:"chronic"\|"emerging", reject_rate, top_violation, top_vehicle, junction_share, repeat_share}]` | map, lists |
| `backtest.json` | `{curve:[{n, model, persistence, all_history, static154, oracle}], metrics:{capture@150, lift_vs_persistence, lift_vs_static154}}` | backtest tab (the proof) |
| `work_orders_enforcement.json` | top emerging cells + evidence pack | enforcement list |
| `work_orders_structural.json` | chronic cells → DULT, recommended intervention | structural list |
| `waste_layer.json` | high-reject clusters → process-fix | waste view |
| `deploy_plan.json` *(P1, ✅)* | `{k, plan:[{unit, cell_id, daypart, expected_violations, expected_impact, klass}], summary}` | deployment view |
| `offenders.json` *(P1, ✅)* | `{summary, watchlist:[{plate_hash, count, impact, kind:"resident"\|"roaming", spread_m, n_cells, station}]}` | offenders view |
| `quality.json` *(P1, ✅)* | `{base_reject_rate, model, auc, lift_curve:[{reviewed, caught}], drivers:[{feature, segment, reject_rate, lift}]}` | booking-quality view |

---

## 6. Milestone plan

**P0 = M0–M4 (a complete, submittable demo). M5 adds depth. M6 is stretch.**

### M0 — Scaffold
- git init in `code/`, set remote to `flipkart-round2`; create layout, `.gitignore`, `requirements.txt`
  (pinned: pandas, numpy, lightgbm, scikit-learn, umap-learn, pyarrow/duckdb), `Makefile`, `config.py`
  (all §2 params + vehicle-footprint + severity maps), README skeleton; copy `docs/`.
- **AC:** `git push` succeeds; `python -c "import config"` works; structure matches §3.
- **Feeds:** Repository, Source Code, Instructions.

### M1 — Panel (foundation)
- `ingest.py`: load CSV; `NULL`→NaN; **+5:30 IST**; parse `violation_type` JSON (multi-label) + drop the
  non-parking tail for severity; vehicle = `updated_vehicle_type` else `vehicle_type` → footprint class;
  3-dp `cell_id`; validation state; plate counts; drop 100%-NULL columns.
- `panel.py`: groupby `cell × week` → counts + mix features; apply **active-cell filter**.
- **AC:** panel reproduces the §1 verified numbers (7,816 cells; 63.6% top-5%; 4,971 active retaining 98.0%).
  Cross-check against `verify_panel_stdlib.py`.
- **Feeds:** everything downstream.

### M2 — Backtest ⭐ (credibility centrepiece)
- `features.py`: lag-1w, lag-4w mean, slope, momentum, weeks-since-first-seen; dow/is_weekend/month/
  week-index; signature shares; reject-rate; junction/repeat share — **all leakage-safe (≤ week W-1)**.
- `model.py`: LightGBM on **log1p(count)**; native categoricals (station); no scaling.
- `backtest.py`: **train 2023-11-10 → 2024-02-29, predict March** (Apr = partial sanity). Baselines:
  persistence (last-4-week mean), all-history mean, **static-154 analog** (top-154 train cells). Report
  **oracle ceiling**, Capture@N, Impact-capture@N, PAI, lift chart.
- **AC:** model **≥ persistence** and **≥ static-154**, honestly vs oracle (target: beat the ~55% baseline,
  approach the ~59% oracle); leakage audit passes; lift chart emitted.
- **Feeds:** deck proof slide, web backtest tab.

### M3 — Impact + triage + archetypes + JSON
- `impact.py`: `ImpactScore = pred_pressure × severity(sub-types) × footprint(vehicle) × junction_factor`
  (severity/footprint weights as a config table, calibrated from research; in-dataset values only).
- `triage.py`: **chronic** (top-X% every month / resident-offender-dominated → DULT work-order),
  **emerging** (rising/new → enforcement), **waste-layer** (high reject-rate cluster → process-fix).
- `archetypes.py`: UMAP/PCA on signature vectors → archetype labels + a 2-D behavior map.
- `export_json.py`: write the §5 contract.
- **AC:** all §5 P0 JSON files validate against the contract; chronic list ≈ the ~81-cell finding.
- **Feeds:** work-order lists, impact map, archetype map.

### M4 — Web app (Next.js → Vercel)
- Components: **Map** (deck.gl/MapLibre; toggle impact / risk / count), **BacktestChart** (Recharts),
  **WorkOrderList** ×2, **ArchetypeMap**, deploy-plan stub. Reads `public/data/*.json`. Static export.
- **AC:** deployed Vercel URL loads offline-safe; map + backtest + 2 lists render; screenshots captured.
- **Feeds:** Demo Link, Snapshots, Video. *(Fallback: 1-hour Streamlit if frontend slips.)*

### M5 — Operational depth (P1) ✅
- `deploy.py` (K=10 greedy impact-coverage, evening-aware — reserves ≥1 unit for the evening blind spot),
  `offenders.py` (watchlist, **reproduces 34.2% volume / 66.7% resident / worst-55**),
  `quality.py` (booking-quality classifier on `validation_status`).
- **AC:** ✅ deploy_plan.json + offenders.json + quality.json emitted; stdlib-verified on real CSV; web
  views built & `npm run build` passes. Classifier AUC: stdlib segment baseline **0.573**; LightGBM run
  (Ankush) reports the production AUC + feature importances. (Original ≥0.70 target is aspirational — the
  signal is genuinely moderate; F8 leads on reject *drivers* + the triage lift curve.)

### M6 — Stretch (P2)
- Observed-vs-expected **bias view** (surfaces the evening blind spot), OR-Tools routing, closed-loop
  simulation, **H3 res-10 A/B**, GNN/embeddings experiment. Roadmap-only unless time allows.

---

## 7. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Py 3.14 lacks ML wheels | Ankush uses a **3.11/3.12 venv** (pinned `requirements.txt`) |
| Can't run pandas/LightGBM in sandbox | Claude verifies logic/numbers via stdlib; Ankush runs the stack |
| Frontend time overrun | **Streamlit fallback** kept ready; P0 demo defined to be complete without P1/P2 |
| Leakage inflating backtest | Strict ≤ week W-1 feature window; explicit leakage audit in `backtest.py` |
| Evening blind spot | Don't forecast evening; surface via bias view (M6) + deployment recommendation |
| Non-parking violation tail | Excluded from severity weighting; row retained |
| Reject-rate circularity | Computed on training window only; never from the predicted period |

---

## 8. Definition of done (P0)

A deployed Vercel web app showing: (1) a Bengaluru map lit by **ImpactScore**, (2) a **backtest chart**
beating persistence + static-154 vs the oracle, (3) two ranked lists — **enforcement deployment** and
**DULT structural work-orders**, (4) the **behavior-archetype map** — all from the provided data, $0,
reproducible via `make`. That alone is a competitive submission; M5/M6 are upside.

---

## 9. Open items for Ankush

1. Confirm `code/` as repo root linked to `flipkart-round2` (assumed yes).
2. Confirm copying the deepdive docs into `docs/` for the submission (recommended).
3. Anything you know that improves realism: shift timings, division boundaries, tow-yard locations (for M5 deploy).
4. Go-ahead to start **M0 scaffold** → then **M1/M2** (the proof).
