# ASTraM-PARK — Solution Brief

*One-page brief for review. Full detail in `06-PRD.md`.*

> **Built on one dataset.** The prototype uses **only the provided BTP parking-violation dataset
> (298k rows)**. The external datasets we surveyed (OSM, Uber Movement, ASTraM, etc.) were **research
> to understand how Bengaluru's traffic and dense areas behave** — that learning shaped our features
> and impact-weights, but **nothing external is ingested by the prototype.**

## The problem we're solving
Illegal parking chokes Bengaluru's carriageways, but it is the **one major violation the city's AI
cameras can't see** — so it's still enforced by hand, reactively. The just-revived towing operation
(10 trucks, from Apr 2026) chases a **static, hand-picked list of 154 hotspots**; ~30% of bookings are
rejected after a ~30-hour lag; and the **evening peak-congestion window is essentially unenforced**.
The brief asks two things — *find hotspots* **and** *quantify their impact on traffic flow* — and most
teams will only do the first (a heatmap).

## What our data proves (grounded, not guessed)
- **Concentrated:** top 5% of ~110 m cells = **63.5%** of all violations.
- **Predictable:** hotspots persist **66–73%** month-to-month; history alone forecasts **55%** of next-period violations (oracle 59%) → a forecast is viable.
- **Two-speed:** **81 chronic cells carry 32.6%** of the city (structural — enforcement can't fix them) vs a churning *emerging* set (what enforcement should chase).
- **Habitual:** **34%** of violations come from repeat plates; **66%** of repeat offenders are fixed-location.

## How we solve it
**ASTraM-PARK** — a predictive parking-enforcement layer. Four engines, all trained on the provided data:
1. **Predict** — forecast next-period hotspots per cell × time-block (incl. the evening window).
2. **Impact** — rank by *traffic harm*, not ticket count, using an **impact proxy read from the violation taxonomy itself**.
3. **Triage** — chronic spots → **DULT structural work-orders** (paid bays / Area Parking Plans); emerging → **enforcement**.
4. **Deploy + learn** — a shift-level plan routing the 10 trucks to highest-impact spots, a repeat-offender watchlist, a booking-quality filter to cut the 30% waste, and a closed outcome loop.

**The differentiator:** we don't show *where tickets were written* — we predict *where tomorrow's jam
will form*, send the spots no ticket can fix to the planners, and **prove it on held-out months** by
beating both the persistence baseline and the static-154 list.

## The technicalities
- **Data:** the 298k BTP violation records — the *only* input. Fields used: lat/long, timestamp, multi-label violation type, vehicle type, junction tag, police station, location text, vehicle number, validation status.
- **Spatial/temporal unit:** **~110 m cells (3-decimal grid)** × day-of-week × daypart, all derived from the dataset's own lat/long + timestamp (no external boundaries/calendars). *(H3 res-10 reserved for post-build grid A/B testing.)*
- **Forecast model:** **LightGBM** on in-dataset features — lagged counts, trend/momentum, daypart/DOW seasonality, violation-mix, vehicle-mix, junction share, station, repeat-offender density, emergence. Baselines = persistence, all-history mean, static-154; report **Capture@N / Impact-capture@N / PAI** vs the oracle. (Design informed by methods like BHIPP & on-street-violation DL.)
- **ImpactScore** = predicted_pressure × severity(violation sub-types: main-road / junction / crossing / double / footpath) × vehicle_footprint(bus/LGV > car > 2-wheeler) × junction_factor — every input from our dataset; the weights are calibrated from our external *research*.
- **Triage** = rule-based chronic (top-X% every month / resident offenders) vs emerging; **booking-quality** = classifier on the real `validation_status` label (~0.70 AUC target).
- **Routing** = greedy impact-coverage assignment of K=10 units (OR-Tools as stretch).
- **Stack:** Python (pandas, h3, LightGBM, DuckDB) + **Streamlit/pydeck** map UI. CPU-only, **$0**, fully offline, one-command reproducible.

## Honest limits (handled, not hidden)
No traffic-flow column → we derive an **impact proxy from the violation taxonomy** (no external fusion
in the prototype; that's the production roadmap). Outcome fields are 100% NULL → we *instrument*
outcomes going forward. Data measures *enforcement, not violations* → we model observed-vs-expected to
surface the evening blind spot.

## What a winning demo shows
A Bengaluru map lit by **impact** (not count), a **backtest chart** beating the baselines, two ranked
lists (**enforcement deployment** + **DULT structural work-orders**), and a one-line pitch: *"We just
put 10 tow trucks back on the road against a list we drew from memory — this tells them where
tomorrow's jam will be, and hands the 80 spots no ticket can fix to the planners — proven on our own data."*
