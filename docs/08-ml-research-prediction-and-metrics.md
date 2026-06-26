# Parkalore — M6.6 ML Research: Prediction System & Metrics Revamp

**Author framing:** written as a senior ML engineer reviewing our own stack, not a generic ML primer.
**Scope:** every learned/derived signal we ship — the **forecast**, **ImpactScore**, **triage**, **archetypes**, **booking-quality** — plus the cross-cutting evaluation and bias problems. **Date:** 2026-06-17.
**Hard constraint (unchanged):** the *prototype* uses only the provided 298k BTP CSV; anything needing external data is marked **[ROADMAP]** and is research direction, not a build item.

---

## 0. TL;DR — the five things that actually move the needle

Ranked by (expected value × confidence) ÷ effort. Detail in the linked sections.

| # | Change | Where | Why it matters | Effort |
|---|---|---|---|---|
| 1 | **Switch the forecast objective from L2-on-`log1p` to Tweedie/Poisson, and evaluate with rolling-origin CV + intervals** | `model.py`, `backtest.py` | Count data with mass at zero is mis-modeled by L2-on-log1p; a single train/test split can't tell us if our +2.8pt lift is real | M |
| 2 | **ImpactScore v2: event-level harm aggregation + interpretable units + sensitivity analysis** (§3) | `impact.py`, `config.py` | Current score is a product-of-means (statistically wrong), unitless, uncalibrated, and never stress-tested | M |
| 3 | **Spatial features** (neighbor-ring lags, distance-to-chronic) and an **H3 re-grid A/B** | `features.py`, `panel.py` | Parking pressure is spatially autocorrelated; we model cells independently — this is the biggest untapped accuracy lever and fixes cold-start | M–L |
| 4 | **Reframe the headline metric to impact-weighted capture + emerging-cell recall**, not raw Capture@N | `backtest.py` | We're already at ~93% of the oracle on raw capture — the remaining value is in the *churn*, not the bulk | S |
| 5 | **Name and attack the enforcement-bias feedback loop** (off-policy / contextual-bandit framing; the evening probe is ε-greedy exploration) | `deploy.py`, target def | The deepest validity threat: we predict enforcement, deploy on it, and manufacture the next training label | L / [ROADMAP] |

**One-line thesis:** our prediction *accuracy* is near its achievable ceiling on the current metric; the high-leverage research is in **what we optimize, how we measure it, and de-biasing the signal** — not in a fancier model.

---

## 0.5 UPDATE — R1 built, R3 measured, decision made (2026-06-17)

We executed **R1** (`src/evaluate.py`, rolling-origin CV, 14 single-week-ahead folds, mean ± 95% CI)
and used it to test the **R3** premise before implementing anything. Two findings, both measured on
the real 298k data:

| Metric @300 | mean ± CI95 | Read |
|---|---|---|
| ImpactScore **v2 − v1** harm-capture | **+0.0006 ± 0.013** | **null** — the product-of-means fix does not change the ranking |
| harm-capture: vol-only / v1 / v2 | 0.554 / 0.558 / 0.559 | the harm multiplier barely moves it; **`pred_pressure` (volume) dominates** |
| forecast model vs persistence (viol) | 0.570 vs 0.561 (±0.012) | lift is ~**+0.9pt**, *within noise* — the single-split +2.8pt did not hold up |

**Why:** `ImpactScore = pred_pressure × harm_profile`; volume spans orders of magnitude across cells
while the harm multiplier spans ~2–4×, so volume sets the sort order. Fixing product-of-means is
*statistically* correct but *operationally inert* for ranking. You only see this by measuring — which
is exactly why R1 precedes R3.

**Decision (Ankush): retain ImpactScore v1.** A full v2 was designed by a multi-agent judge panel and
is archived in `09-impactscore-v2-design-archive.md` (event-level harm + mean/p90 tail-blend +
percentile comms + structural/volume split). It is **not shipped** — its only measurable edge would be
on a *volume-free* structural (DULT) list, which we did not pursue now.

**Revised priorities given the data:** the real headroom is the **oracle gap** (0.70 vs model 0.57 @300)
and the fact that the model barely beats persistence → **R4 spatial features** is the accuracy lever, not
metric tweaks. And the deck should be **honest**: lead with the *coverage* win vs the static-154 list
(0.583 vs 0.443) and the rigor of the harness, not an overstated model-vs-persistence lift. **R1 stays as
the standing instrument** — every future change runs through it.

---

---

## 1. Honest scorecard (live numbers, `outputs/backtest.json`)

Capture@N = share of next-month (March) violations that fall in the top-N forecast cells.

| N | Model | Persistence | All-history | **Oracle (ceiling)** | Model ÷ Oracle |
|---|---|---|---|---|---|
| 100 | 0.383 | 0.368 | 0.375 | 0.411 | **93%** |
| 300 | 0.583 | 0.554 | 0.567 | 0.628 | **93%** |
| 600 | 0.715 | 0.689 | 0.693 | 0.769 | 93% |

Status-quo analog — the real **static-154 hand-picked hotspot list** captures **0.443**. Our model's top-300 (0.583) is the headline win over today's practice.

**What this says, as a reviewer:**
- The model **beats persistence at every N** but only by ~+1.5–2.8 pts. On *aggregate* Capture@N it is nearly saturated (93% of a perfect-foresight oracle).
- Therefore **the oracle is the binding constraint, not the model.** ~37% of March volume lands in cells that *no* ranking of history could have caught at N=300 — genuine churn/sparsity. Squeezing the last 7% to the oracle is low ROI; **raising the oracle** (better spatial unit, capturing moving hotspots) and **changing the objective** (impact, churn) is where the gains are.
- The **+2.8pt lift is reported from a single split** with no interval — we cannot currently say it's distinguishable from noise. Fixing that (§7) is prerequisite to any "we improved X" claim.

---

## 2. The prediction system (`features.py`, `model.py`, `backtest.py`)

**Current:** LightGBM regressor, target `log1p(count)`, cell×week panel; features = lags (1/2/4w-mean/8w-mean, slope, momentum, weeks-seen, cum-prior) + train-window profile (severity/footprint/junction/repeat/reject means, daypart signature, weekend) + week-index + station (native categorical). Rank cells by back-transformed prediction; eval Capture@N.

### 2.1 Objective is mis-specified for count data — **fix first**
L2 loss on `log1p(count)` is a workaround for skew, but it implicitly assumes Gaussian noise on the log scale and biases the back-transform (`expm1` of a mean ≠ mean of counts). Cell×week counts are **zero-inflated, over-dispersed counts** — textbook Tweedie/Poisson territory.
- **Do:** `LGBMRegressor(objective="tweedie", tweedie_variance_power=1.2–1.5)` (or `"poisson"`). Drop the `log1p`/`expm1` dance; predict the mean count directly. Tweedie handles the zero-spike and the heavy tail in one model.
- **Or, cleaner for our spike-and-zeros:** a **two-part (hurdle) model** — a classifier `P(active next week)` × a positive-count regressor — then `E[count] = p × λ⁺`. Matches the data-generating process (most cell-weeks are 0; a few spike).
- **Expected effect:** better-calibrated tails (where Capture@N lives), and a principled probability we can reuse for uncertainty (§2.4) and impact (§3).

### 2.2 Loss/metric mismatch — train the ranking we evaluate
We train a regressor but deploy a **ranking** (top-N cells). Consider **`objective="lambdarank"`** optimizing NDCG/Capture@N directly, with cells grouped per test week. Even if Tweedie wins on calibration, a ranking head is worth an A/B because Capture@N *is* the product.

### 2.3 Spatial structure is unused — **biggest accuracy lever**
Cells are modeled i.i.d., but 110 m grid cells are strongly spatially autocorrelated (a hotspot bleeds into neighbors; new hotspots emerge *adjacent* to old ones). All in-dataset (pure geometry):
- **Neighbor-ring lag:** mean/sum of the 8 (or k-ring) adjacent cells' prior-week counts. Likely the single largest lift.
- **Distance-to-nearest-chronic**, **local hotspot continuity** (a Getis-Ord Gi* / Moran's-I style local statistic on prior weeks).
- **Re-grid A/B to H3 res-9/10** (the deferred decision): hexagons give uniform neighbor topology and remove the lat/lng-rounding seam artifacts of the decimal grid. Run as a clean A/B on Capture@N; H3 is `h3.latlng_to_cell` — no external data.
- **Why it also fixes cold-start:** a brand-new cell currently has all-zero lags → predicted low → never surfaced → never enforced → invisible forever (a feedback trap, §6). Neighbor features let geography speak for a cell with no history of its own.

### 2.4 No uncertainty — dispatch should be risk-aware
We ship a point `pred_pressure`. Sending 10 trucks is a decision under uncertainty; a high-*mean* cell and a high-*upside* cell are different bets.
- **Do:** LightGBM **quantile regression** (α = 0.5 and 0.9) or **conformal prediction** intervals. Surface `pred_p50` / `pred_p90`. The deploy planner (`deploy.py`) can then optimize expected impact *or* worst-case coverage, and the UI can show a band, not a false-precision number.

### 2.5 Validation is one split — **make every claim carry an interval**
A single train≤Feb / test=Mar fold over a 22-week series is one sample. Move to **rolling-origin (expanding-window) backtest**: predict each of weeks ~14→22 from all prior weeks → a *distribution* of Capture@N, mean ± CI, and immunity to a lucky/unlucky month. This is what turns "+2.8 pts" into "+2.8 ± 1.1 pts, significant" — or honestly retires the claim. (See §7.)

### 2.6 Feature & leakage notes (mostly good)
- Leakage handling is **correct and deliberate** — profile features built on the train window only, lags via `groupby.shift`, `build_matrix` explicitly drops per-week mixes that would leak. Keep this discipline; add an automated leakage assertion to the harness.
- Calendar features are thin (`week_index` only). Add cyclic month / week-of-month; be honest that 22 weeks (~5 months) is too short to *learn* seasonality — it's a roadmap item once multi-year data exists. **[partial ROADMAP]**

---

## 3. ImpactScore — the metric revamp (the one you care most about)

**Current (`impact.py`):**
`impact_score = pred_pressure × severity_mean × footprint_mean × (1 + (JUNCTION_FACTOR−1) × junction_share)`
— a forecast multiplied by three cell-mean profile factors.

This is the right *idea* (rank by traffic harm, not ticket count) with four real problems:

### 3.1 Product-of-means is statistically wrong
`mean(severity) × mean(footprint)` ≠ `mean(severity × footprint)` whenever severity and footprint co-vary at the event level — and they do (a bus on a main road is both high-severity *and* high-footprint, correlated). The current form **systematically under-weights the dangerous co-occurrences** that are the whole point.
- **Fix:** compute harm **per event**, then aggregate:
  `h_i = severity_i × footprint_i × junction_factor_i`; `H_cell = aggregate_i(h_i)`.
  This is a one-pass change in the pipeline and the stdlib mirror, and it captures the tail correctly.

### 3.2 Mean throws away the tail
Even done per-event, a *mean* dilutes rare catastrophic obstructions among many minor scooter tickets. Report and consider ranking on a **robust upper aggregate** (p90 of `h_i`, or a mean with a tail bonus). Decision: structural-fix prioritization (DULT) should arguably weight the *worst* incidents; dispatch should weight the *expected*. Expose both.

### 3.3 Unitless & uninterpretable → it doesn't survive a commissioner's "so what?"
"impact_score = 2024.7" is meaningless to a stakeholder. Two fixes, both worth doing:
- **Comms layer:** present a **0–100 percentile index** (rank-normalized) for dashboards, keep the raw continuous score for internal ranking.
- **[ROADMAP] Physical anchor:** calibrate `H_cell` toward an interpretable unit — *vehicle-obstruction-minutes* or *estimated delay-minutes* — via a small, **documented** assumption table (dwell-time × lane-fraction by footprint class). Same precedent as the severity weights; clearly labeled as an assumption.

### 3.4 The multiplicative form and its weights are uncalibrated and never stress-tested
Why a product and not a weighted geometric mean? Why severity∈{1..3}, footprint∈{1..4}, junction=1.5? These are defensible priors but **arbitrary**, and we've never asked *does the ranking even depend on them?*
- **Deliverable (high credibility, low effort): a sensitivity / rank-stability analysis.** Perturb each weight ±50%, recompute, measure **Kendall's τ of the top-100** and top-50 set-overlap. If the leaders are stable (likely — `pred_pressure` dominates the product), we can say "the priority list is robust to the exact weights," which is a *stronger* pitch than any single weighting. If they're unstable, we've found a real problem.
- **Weight provenance:** turn the config tables into an explicit, cited rationale (arterial-choke literature + an AHP/pairwise-elicitation form for BTP officers — legitimate domain input, not data leakage).
- **Form choice:** prefer a **transparent weighted geometric mean** `exp(Σ wₖ·log factorₖ)` with documented elasticities `wₖ` over an implicit product — it makes "how much does each factor matter" a tunable, explainable number.

### 3.5 Separate "structural harm" from "volume forecast"
`impact = λ × H` couples a **volatile** weekly forecast with a **stable** intrinsic-harm profile. They answer different questions:
- `H_cell` (stable): *"this is a high-harm location"* → DULT structural decision.
- `λ_cell` (volatile): *"this will be busy next week"* → tow dispatch decision.
The code already computes `impact_profile` separately — **surface both** in the contract/UI so users see whether a cell ranks for *what it is* or *what's coming*.

### 3.6 Proposed ImpactScore v2 (concrete spec)
```
per event:    h_i      = severity_i × footprint_i × (JUNCTION_FACTOR if junction else 1)
cell harm:    H_cell   = mean_i(h_i)           # + report p90_i(h_i) as "peak harm"
volume:       λ_cell   = pred_p50  (and pred_p90 for upside)   [from §2.4]
score (raw):  impact   = λ_cell × H_cell
score (comms):impact_pct = percentile_rank(impact) ∈ [0,100]
+ uncertainty band from (λ_p50, λ_p90)
+ sensitivity report: Kendall τ(top-100) under ±50% weight perturbation
```
Still 100% in-dataset. The only [ROADMAP] piece is the optional delay-minute calibration.

---

## 4. Triage metrics (`triage.py`)
**Current:** chronic = intersection of monthly top-150 across Dec/Jan/Feb; emerging = `pred > 1.2×hist_mean AND pred ≥ 3`; waste = `reject_rate ≥ 0.40`. Recommendations rule-based on junction/footprint/repeat.

- **Hard thresholds create cliff effects** (a cell at 149 vs 151, 1.19× vs 1.21×). Replace the binary gates with **continuous scores**: a **persistence score** = fraction of weeks/months in the top decile (chronic-ness as a 0–1 dial), and an **emergence score** = standardized trend vs the cell's own baseline (per-cell z-score or a simple change-point/CUSUM). Threshold once, at the UI, with a justified cut — don't bury three magic numbers in the pipeline.
- **Inconsistency:** chronic is defined on raw **count** top-150 while the whole product ranks by **impact**. Define chronic on the impact-weighted ranking for coherence.
- Keep the rules **explainable** (a learned cohort model is worse for a civic stakeholder), but **derive the thresholds from the distribution** and add a stability check (do the chronic set members persist if you shift the window by a week?).

---

## 5. Archetypes (`archetypes.py`)
**Current:** KMeans(k=5) on StandardScaled daypart+weekend **share** vectors; UMAP/PCA for the 2-D map; clusters named by rule thresholds.

- **Compositional-data error:** the features are shares that sum to ~1 — a constrained simplex. Euclidean distance + StandardScaler is technically inappropriate; use a **centered-log-ratio (CLR) transform** then cluster (GMM or KMeans), or a simplex-aware metric (Aitchison).
- **No model selection / stability:** k=5 is arbitrary. Pick k via **silhouette / BIC**, and report **cluster stability** across seeds and bootstraps. Consider **soft assignment** (a cell is 0.7 office / 0.3 market) — land use is genuinely mixed and a hard label oversells it.
- **Brittle naming rules.** Fine to keep human-readable names, but assign them from cluster *centroids* with documented cutoffs, and show the centroid signature in the UI so the label is auditable.
- **Priority: moderate.** Archetypes are a supporting land-use proxy (and now feed the M6 bias view's commercial-signature), not a core decision metric. Worth a cleanup pass, not a rebuild.

---

## 6. Booking-quality classifier (`quality.py`)
**Current:** LightGBM on rejected-vs-approved (validated only), honest time-split, AUC moderate (~0.57–0.60). Pitched on reject **drivers** + a triage **lift curve**.

- **The weak AUC is honest, not a bug** — the tabular signal is genuinely limited. The right success metric is **operational, not AUC**: "review the riskiest X% → catch Y% of rejections" (the lift curve we already emit). Make that the headline; add a **calibration plot** (reliability) because triage cares about probability calibration more than ranking.
- **Class imbalance:** set `scale_pos_weight`/`is_unbalance`; report PR-AUC alongside ROC-AUC (more honest under imbalance).
- **[ROADMAP] The real signal is in fields we don't model** — the booking photo/text/officer notes. Rejections are largely about evidence quality (blurry plate, wrong geotag). Tabular features will plateau; an image/text model on the booking artifact is where AUC would jump — but that data isn't in the 298k CSV.
- Leakage is handled correctly (cell reject-rate is train-only). Keep it.

---

## 7. Cross-cutting #1 — the evaluation harness (makes everything else credible)
Right now: one split, point metrics, no intervals, no ablations. For a "research" footing, build a small **evaluation module** that every change is run through:
1. **Rolling-origin CV** → Capture@N (and impact-capture, emerging-recall) with mean ± CI.
2. **Ablation table** — drop each feature group, measure ΔCapture@N (proves which features earn their place; I suspect lags ≫ profile, and that spatial features will dominate once added).
3. **SHAP / gain importances** with a plain-English readout (we emit gains for quality; do it for the forecast).
4. **Calibration & rank-stability** plots (ties to §3.4).
5. **Automated leakage assertion** (fail the build if any feature correlates with the target beyond a sane bound on a shuffled control).
This is mostly plumbing around code we have; it's the highest-credibility, lowest-risk investment and unblocks honest before/after claims for items 1–3.

## 8. Cross-cutting #2 — the enforcement-bias feedback loop (the north star)
The deepest validity issue, stated plainly: **our only signal is enforcement, so the model learns the patrol routine, not the violation reality; we then deploy on the model, generating more enforcement where we predicted — a self-fulfilling loop.** Two research directions, both [ROADMAP]-flavored but partly actionable now:
- **Off-policy framing:** treat each historical deployment as an action under an unknown logging policy and apply **inverse-propensity weighting** to de-bias the training target (down-weight over-sampled dawn-to-noon CBD cells). Even a crude propensity proxy (officers-active-per-station-day, derivable from booking-timestamp density) helps.
- **Contextual bandit / explore-exploit:** the reserved evening probe unit in `deploy.py` is, formally, an **ε-greedy exploration arm** — *name it that* in the writeup. Generalize: allocate a small exploration budget each shift to under-sampled (cell × daypart) slots, which both breaks the loop and collects the unbiased samples that, over weeks, de-bias the data. This is the principled version of the M6 bias view's intuition.
- This reframes Parkalore from "a forecaster" to "an **active-learning enforcement policy**" — a genuinely stronger research narrative.

## 9. The data ceiling — what we cannot fix with the 298k alone
Be explicit about the floor so we don't over-claim:
- **No outcome labels** (`closed_datetime` / `action_taken_timestamp` 100% NULL) → we cannot measure intervention *effect*; the what-if simulator is honestly a **coverage** tool, not an outcome predictor.
- **Enforcement = sampling bias** → no ground-truth violation rate to validate against; the bias loop (§8) is fundamental, not tunable away.
- **~22 weeks** → seasonality/holiday effects are unlearnable.
- **[ROADMAP] data that lifts the ceiling (RTI/MoU):** ASTraM congestion/flow feed (real impact weighting), raw tow/outcome records (effect measurement + exposure), OSM road class + HERE/TomTom jam-factor (true congestion impact), longer history (seasonality). File `05-dataset-catalogue.md` already inventories these.

## 10. Prioritized roadmap (what I'd actually do, in order)
| Phase | Work | In-dataset? | Risk | Payoff |
|---|---|---|---|---|
| **R1** | Evaluation harness: rolling-origin CV, intervals, ablation, leakage assert (§7) | ✅ | low | unblocks every claim |
| **R2** | Forecast objective → Tweedie/Poisson (+ hurdle A/B); add quantiles for uncertainty (§2.1, §2.4) | ✅ | low | better tails, principled uncertainty |
| **R3** | ImpactScore v2: event-level harm, units/percentile, sensitivity analysis, split structural-vs-volume (§3) | ✅ (calib = roadmap) | low | the metric you asked to revamp, made correct + defensible |
| **R4** | Spatial features + H3 A/B; fixes cold-start (§2.3) | ✅ | med | biggest accuracy lever; raises the oracle |
| **R5** | Metric reframe → impact-capture + emerging-recall as headline (§4 of forecast, §1) | ✅ | low | measures the value we actually add |
| **R6** | Triage continuous scores; archetype CLR+stability cleanup (§4, §5) | ✅ | low | removes magic thresholds |
| **R7** | Bias loop: IPW de-biasing + explicit explore-exploit policy (§8) | partial | high | the strongest research story; long-horizon |

**Sequencing logic:** R1 first (you can't improve what you can't measure), then the two cheap-but-high-value model/metric corrections (R2, R3), then the one real accuracy investment (R4). R7 is the visionary thread for the deck's "what's next."

## 11. What we should *not* do (avoid over-engineering)
- **No deep nets / GNNs** on 298k rows and 22 weeks — they'll overfit and won't beat gradient-boosted trees with good spatial features; keep them as a one-line "future work" mention, not a build. (This was already the right call dropping the M6 GNN experiment.)
- **Don't chase the last 7% to the oracle** on raw Capture@N — it's saturated; spend effort on R3/R4/R7 instead.
- **Don't add external APIs to the prototype** — the dataset-only constraint is a feature of the pitch (free, reproducible, no vendor lock). All external signals stay [ROADMAP].
- Keep the **pure-core + stdlib-mirror** architecture — it's why we can verify every number in a sandbox; any new metric must preserve it.

---

### Appendix — concrete first experiment (R1+R2, one sitting)
1. Add `src/evaluate.py`: rolling-origin loop over weeks 14→22; for each, train on prior weeks, score Capture@{100,300}, impact-capture@{...}, emerging-recall; return mean ± CI.
2. In `model.py`, branch the objective (`l2-log1p` vs `tweedie` vs `hurdle`) behind a config flag.
3. Run all three through `evaluate.py`; produce a table with intervals. **Decision rule:** adopt the objective with the best mean impact-capture whose CI clears the current baseline. This single experiment tells us whether R2 is real before we touch anything downstream.
