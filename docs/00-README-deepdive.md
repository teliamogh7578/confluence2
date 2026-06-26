# Problem 1 — Deep Dive: Predictive Parking-Enforcement for Bengaluru

*Read as a working note from inside the Traffic Planning Cell, not a vendor pitch.*

## The whole argument in five lines
1. Our 298k records are the exhaust of **manual parking enforcement** — the one major violation
   class ITMS cameras still can't see. It measures *our patrolling*, not the *violation reality*.
2. The problem is **brutally concentrated and predictable**: top 5% of ~110 m cells = **63.5%** of
   violations; hotspots persist **66–73%** month-to-month; history alone forecasts **55%** of
   future violations (oracle ceiling 59%).
3. It is really **two problems**: **81 chronic cells carry 32.6%** of the city (enforcement will
   never fix these — they're structural) and a churning set of **emerging** cells (what a
   predictive model should chase). 66% of repeat offenders are **fixed-location habituals**.
4. The city just stood up the **brain (ASTraM)**, the **eyes (ITMS, 87% AI)**, and re-armed the
   **hands (towing resumed 5 Apr 2026, 10 trucks vs 154 static hotspots)** — but there is **no
   predictive parking layer** connecting them, and **DULT Parking Policy 2.0 has gathered dust 4
   years** for want of a prioritised, evidence-backed target list.
5. We build that missing layer: **ASTraM-PARK** — predict tomorrow's hotspots, route trucks by
   **traffic impact** (not count), **triage chronic→DULT vs emerging→enforcement**, fix the
   evening blind spot and the 30% back-office waste, and **close the loop.**

## Read in this order
| File | What it delivers |
|---|---|
| `00-README-deepdive.md` | This summary |
| `01-dataset-deep-analysis.md` | Complete structure + pattern analysis; the 10 findings; what the data **can't** say |
| `02-current-system-and-the-gap.md` | Real state of Bengaluru enforcement (ITMS/ASTraM/towing/DULT) + the 4 exact gaps (sourced) |
| `03-proposed-system-and-differentiation.md` | The 4-engine predictive system, before→after, KPIs, differentiators, hackathon build plan |
| `05-dataset-catalogue.md` | **Research & production-enrichment sources** (OSM, Uber Movement, ASTraM, …) — used to *understand* Bengaluru traffic and tune our model; **NOT ingested by the prototype**, which runs on the provided dataset alone |
| `06-PRD.md` | **Full prototype PRD** — goals, personas, prioritised features (P0/P1/P2), data, architecture, stack, build plan, risks, roadmap |
| `07-solution-brief.md` | **One-page solution brief** (problem + how + technicalities) for quick manual review |

## The headline numbers (memorise these for the pitch)
- **63.5%** of violations in **5%** of cells · **81 chronic cells = 32.6%** of the city
- Forecast feasibility: **66–73%** monthly persistence · **55% vs 59% oracle** out-of-sample
- **34%** of violations from repeat plates · **66%** of repeat offenders are fixed-location
- Operational waste: **~30%** of bookings rejected · **30-hr** median validation lag ·
  **0.2%** of enforcement in the **17:00–22:00 peak** window
- Reality check: **10 tow trucks**, **154 static hotspots**, towing live since **5 Apr 2026**;
  parking is **0%** of ITMS's 87% AI coverage; DULT Policy 2.0 **stalled 4 years**

## Why this wins (vs the median "hotspot heatmap" submission)
**Predict, don't describe** · **triage chronic→structural vs emerging→enforcement** ·
**rank by impact, not count** · **plug into the real 2026 stack and assets** · **model our own
bias** · **close the loop** — and **backtest the whole thing on held-out months** so the claim is
a number, not a slogan.
