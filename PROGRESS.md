# Parkalore — Build Progress Log

**For Ankush to review.** Tracks how much of `IMPLEMENTATION_PLAN.md` is done, what's verified, and
any problems that need your decision.

**Legend:** ✅ done & verified here · 🟡 code written, needs your machine to run · ⛔ blocked · ⬜ not started

---

## Milestone status

| Phase | Status | Notes |
|---|---|---|
| M0 — Scaffold | ✅ | repo, config, docs, Makefile |
| M1 — Panel | ✅ | logic verified on real CSV (stdlib); `src/ingest.py`+`src/panel.py` written |
| M2 — Backtest ⭐ | ✅ | baselines verified (persistence 54.6% / oracle 62.3%); **LightGBM pipeline smoke-tested & runs** (synthetic) |
| M3 — Impact/triage/archetypes + JSON | ✅ | stdlib outputs live on web; production modules **smoke-tested** |
| M4 — Web app | ✅ | Next.js + deck.gl + MapLibre — builds & static-exports |
| M5 — P1 depth | ✅ | **deploy plan (F6) / offenders (F7) / quality clf (F8)** — stdlib-verified on real CSV, web views built, `npm run build` passes; production `src/` written + compiled |
| Product refactor | ✅ | infographic → **multi-role console** (landing + 7 workspaces, role switcher, actions, design system); 6 phases, builds |
| Vercel deploy | ✅ | **LIVE → https://parkalore.vercel.app** (prod, data shipped, 200s verified) |
| M6 — Stretch | ⬜ | bias view / routing / H3 A/B |
| Deck + video | ⬜ | content draft on request |

**The production pipeline runs end-to-end** (uv venv + py3.12 + LightGBM). Real LightGBM forecast outputs
are committed (model@300 **0.583** > persistence **0.554**, oracle **0.628**). M5 (deploy/offenders/quality)
is now built on top — verified in the sandbox and live in the web app.

---

## ✅ NO ACTIVE BLOCKER — DEPLOYED

The web app is **live in production: https://parkalore.vercel.app**. The pre-deploy data-ship bug is
fixed (`.gitignore` `data/` → `/data/`, JSON committed under `web/public/data` + shipped on Vercel).
Remaining: M5 still benefits from its **LightGBM upgrade run** (committed M5 outputs are the stdlib
baseline; run `./run_pipeline.sh` then redeploy `npx vercel deploy --prod` from `web/`).

---

## Verified here

- Centrepiece (stdlib, real CSV): persistence@300 **54.6%**, oracle@300 **62.3%**, static-154 43.7%,
  chronic **89**, active **5,353**; top impact cell = Shivajinagar. Powers the live web app data.
- `npm run build` → static export OK (Next 14.2.35).
- `uv` venv (py3.12) + full ML stack installed; **LightGBM imports** (libgomp resolved); production
  pipeline **smoke test passes** end-to-end on synthetic data.

---

## What needs YOU (Ankush)

1. **Run the full pipeline for the LightGBM M5 upgrade:** `cd code && ./run_pipeline.sh`
   (now also runs `src.deploy`, `src.offenders`, `src.quality`). This refreshes `deploy_plan.json`
   (LightGBM-forecast slots) and `quality.json` (real model **AUC** + feature importances), then syncs to
   `web/public/data/`. Commit & push. *(Optional sandbox check first: `python3 scripts/smoke_test.py`.)*
   The committed M5 outputs are currently the **stdlib baseline** — correct shape, real numbers, but
   `deploy_plan` rides on the persistence forecast and `quality.auc` is the segment baseline (0.57).
2. **Deploy `web/` to Vercel** (Root Directory = `web`) → that URL = the Demo Link.
   ⚠️ Pre-deploy bug still open: `web/public/data/` is gitignored → a clean Vercel build ships no JSON.
   Fix before deploying (commit the data dir, or generate at build).
3. **Deck + video** — say the word and I'll draft content/script.
4. Theme = PS-1 on the form.

---

## Problems / blockers log

_(dated; newest first)_

- **2026-06-17 ✅ resolved:** E:-drive disconnect from 2026-06-16 is gone — CSV readable, LightGBM
  outputs committed. M5 built and stdlib-verified on the real 298k rows.
- **2026-06-17 (note):** M5/F8 quality stdlib baseline AUC = **0.573** (naive segment ensemble) — weak by
  design; the LightGBM run upgrades it. F8 is pitched on the *drivers* (BUS 66% reject, evening 55%) +
  the lift curve (review riskiest 50% → catch 58% of rejects), not the AUC.
- **2026-06-17 (note):** F6 deploy `impact_captured_share` denominator = best-slot-per-cell over ALL
  active cells (the realistic ceiling). 10 units → 10% of it = ~54× concentration vs an average zone.
- **2026-06-16 ✅ resolved:** smoke test caught a `build_matrix` merge collision (panel per-week mixes
  vs training profile → `_x/_y` suffixes, missing feature names). Fixed by dropping the leaky per-week
  mixes; profile supplies cell-character features. Re-tested OK.
- **2026-06-16 ✅ resolved:** LightGBM needs `libgomp.so.1`; system lacks it & no sudo. Symlinked
  scikit-learn's vendored `libgomp` into the venv. (On a normal machine, `apt install libgomp1` or it's
  already present — this was a sandbox quirk.)
- **2026-06-16 ✅ resolved:** web build deck.gl 9.0.27 vs luma.gl 9.3.4 → pinned `@luma.gl/*` 9.0.27.
- **2026-06-16 (note):** chronic = 89 (3 full pre-test months, March excluded for a leak-free backtest).

---

## Changelog

_(newest first)_

- **M5: deploy plan (F6) + offender watchlist (F7) + booking-quality (F8)** — shared pure cores in
  `src/{deploy,offenders,quality}.py`, stdlib mirror (`scripts/build_m5_stdlib.py`), 3 new web sections
  (`components/M5.js`), wired into `run_pipeline.sh` + `smoke_test.py`. Verified on real CSV.
- fix+verify: build_matrix collision fix + smoke_test.py + local-CSV fallback (uv venv, LightGBM verified).
- M2/M3: archetypes + backtest + export_json (production pipeline complete).
- M2/M3: features + LightGBM model + impact + triage.
- M4: luma.gl pin + Next 14.2.35 — web build passes.
- M4: web app (Next.js + deck.gl + MapLibre).
- M2/M3(stdlib): reference pipeline → real outputs/*.json.
- M1: ingest + panel.
- M0: scaffold.
