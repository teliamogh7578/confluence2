# Parkalore — Predictive Parking-Enforcement Intelligence for Bengaluru

**Live demo → https://parkalore.vercel.app**  ·  Flipkart GRiD 2.0 · Round 2 · **Problem Statement 1** (on-street parking)

> Predict tomorrow's illegal-parking hotspots, rank them by **traffic impact** (not ticket count), deploy the 10 tow-trucks where the road actually chokes — and route the chronic spots no ticket can fix to **DULT / GBA** as structural and pricing plans. Trained only on the provided 298k-row BTP dataset; honest about what it can and can't show.

## The problem & the insight

Illegal parking is the **one major violation class Bengaluru still enforces entirely by hand** — invisible to the 87%-AI ITMS cameras, which is why a 298k human-ticketing dataset exists. Today: 10 tow-trucks chase a fixed list of 154 spots, blind to road impact, to repeat offenders, and to whether any of it worked.

The lie hiding in the data: **it measures where officers *went*, not where the cars *are*.** 86% of enforcement happens before noon; the evening congestion peak gets **0.25%** — a **211× blind spot** no other team surfaced.

## What it does — three horizons + proof

**Prevent (now) — stop it at the source**
- Repeat-offender **escalation ladder** (SMS → fines → ANPR → impound): 15% of plates drive 34% of all violations, and the worst re-offend in the same spot, so they flow into a structural fix — not a bigger fine.
- Predictive **pre-position-to-deter** loop + the structural-elimination pipeline.
- **Coverage-gap view** quantifying the 211× evening blind spot.

**Optimise (this week) — run the scarce fleet well**
- `cell × week` **LightGBM hotspot forecast** + an in-dataset **ImpactScore** (violation severity × vehicle footprint × junction).
- **K = 10 deployment plan** (reserves one unit for the evening blind spot) + a **dispatch route** (nearest-neighbour + 2-opt TSP).
- **What-if** coverage planner · **repeat-offender watchlist** (resident vs roaming) · **booking-quality** classifier that cuts the ~30% QC-reject waste · **work-order** queues.

**Plan (this year) — fix the curb for good**
- **Area Parking Plan generator** — structural fixes, **map-grounded on OpenStreetMap** and gated by real road class (never a parking bay on an arterial).
- **Demand-managed pricing** engine — where to introduce paid parking, revenue + congestion relief — operationalising DULT Parking Policy 2.0.

**Proof — rolling-origin backtest:** the top-300 forecast captures **58.3%** of next month's violations vs **44.3%** for BTP's static-154 list (**+14 points**), against a **62.8%** oracle ceiling — reported with confidence intervals. We even tested a fancier ImpactScore, proved it statistically no better, and kept the simpler one.

## The console

A multi-role console (**Dispatcher / Planner / Commissioner** — switch in the top bar) that loads **directly at the live URL — no landing page, no login**. The left rail is grouped by the three horizons:

| Group | Views |
|---|---|
| **Command** | Overview (role-tailored) |
| **Prevent** | Prevention (escalation ladder) · Repeat offenders · Coverage gap (the 211× blind spot) |
| **Optimise** | Hotspot map · Deployment (+ route) · What-if planner · Work orders · Booking quality |
| **Plan** | Curb planner (live map) · Supply fixes (APP generator) · Pricing & revenue |
| **Proof** | Model & proof (rolling-origin backtest) |

Actions (truck assignments, work-order status, plate flags, role) persist locally; many views **export CSV** (dispatch sheets, watchlists, APP candidate lists).

## How it's built

```
provided CSV ─► Python pipeline (pandas / LightGBM) ─► outputs/*.json ─► Next.js static site (deck.gl + MapLibre · Vercel)
                              │
        OpenStreetMap (Nominatim / Overpass) — road class + land use ──┘
```

No live ML backend — every output is **precomputed into a JSON contract** the static web app reads. That makes it **₹0 to run, offline-capable, reproducible, and auditable**, CPU-only.

- **Pipeline (`src/`):** `ingest · panel · features · model · backtest · evaluate · impact · triage · archetypes · deploy · routing · offenders · quality · bias · geo · supply · pricing`.
- **Web (`web/`):** Next.js static export · deck.gl + MapLibre (maps) · Recharts (charts).

## Why it's different

- **Predictive, not reactive** — a forecast, not last year's static list.
- **Ranks by traffic impact**, not ticket count — a choked arterial outranks a quiet lane.
- **Targets repeat offenders** with an escalation ladder — no one else does.
- **Structural fix + pricing**, map-grounded — the only one that turns hotspots into curb redesign and revenue, not just a heatmap.
- **Surfaces the 211× blind spot** — the insight competitors sit on and miss.
- **Honest** — rolling-origin cross-validation + confidence intervals; it prescribes, never overclaims.
- **₹0, offline, no new sensors** — runs on data the city already owns.

## Data & honesty

- **Source:** the provided anonymised BTP parking-violation CSV — **298,450 rows, Nov 2023 – Apr 2024**. Forecast / impact / triage use *only* this dataset.
- **Open-map layer:** the structural/pricing engines additionally use **free/open OpenStreetMap** (road class, land use) to ground recommendations on the real city — *not* a paid/keyed API.
- **Known limits (surfaced in-product):** the data measures *enforcement, not reality* (the bias view quantifies this); outcome fields (`closed_datetime`, `action_taken`) are 100% null, so the system **prescribes** but cannot yet **prove** an intervention worked; pricing figures are labelled planning assumptions.

## Run

**Python pipeline** (use a **Python 3.11 / 3.12** venv):
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# point config.DATA_CSV at the provided CSV, then:
./run_pipeline.sh   # ingest → forecast → backtest → impact/triage → deploy/route → offenders/quality → bias → geo/supply/pricing
```
`./run_pipeline.sh` regenerates `outputs/*.json` and syncs them to `web/public/data/`. No-deps sanity check: `scripts/verify_panel_stdlib.py` re-derives the headline numbers straight from the CSV (bare Python 3, no pandas).

**Web app:**
```bash
cd web && npm install
npm run dev      # local
npm run build    # static export for Vercel (output: out/)
```

## Layout

`src/` — the pipeline · `web/` — the Next.js console · `outputs/` — the JSON data contract · `docs/` — PRD, solution brief, deep-dive, ML-research roadmap (`08`) + ImpactScore-v2 design archive (`09`) · `IMPLEMENTATION_PLAN.md` / `PROGRESS.md` — build plan & status.
