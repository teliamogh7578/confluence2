# The Current System in Bengaluru — and the Exact Gap We Exploit

*If we're going to "change the dynamic," we first have to be honest about what the dynamic is
today. Here is the real state of parking enforcement in our jurisdiction as of mid-2026, and the
precise seam where our solution slots in.*

---

## 1. How parking is enforced in Bengaluru *right now*

**Three systems run in parallel, and parking falls through the crack between them.**

### a) ITMS — the AI camera grid (does NOT do parking)
The Intelligent Traffic Management System runs **250 ANPR + 80 red-light cameras at 50 junctions**,
24×7, and now auto-detects **~87% of all city violations** with **97% contactless** challans.
But it detects **eight moving violations** — speed, signal-jump, helmet, seatbelt, triple-riding,
one-way, mobile-use, stop-line. **Illegal *parking* is not on that list and cannot be, because a
fixed junction camera can't adjudicate a kerbside parking offence across a whole street.**
→ So while 87% of enforcement went contactless, **parking stayed 100% manual** — it is the single
biggest violation class still done the old way. *Our 298k-row dataset is the exhaust of exactly
that manual process.*

### b) ASTraM — the macro brain (sees congestion, not parking offences)
ASTraM ("Actionable Intelligence for Sustainable Traffic Management," built by BTP + Arcadis) is
our city-scale platform: **live congestion every 15 minutes**, CCTV/ANPR ingestion, an incident
bot, event simulation, ambulance tracking, and **predictive analytics for diversions**. It is the
right home for a predictive layer — but today it reasons about **congestion length and incidents**,
**not about where illegal parking will form and how to deploy enforcement against it.** Parking is
a blind spot in the macro brain too.

### c) Manual booking + towing — reactive, experience-driven
- Constables/home-guards book parking via the app → a back-office **validation** queue → **SCITA**.
  (Our data shows this pipeline runs at a **30-hour median lag with ~30% rejection** — see `01-…`.)
- **Towing was banned in 2022** after harassment/bribery scandals. It was **revived in 2025 and
  formally resumed on 5 April 2026** — *weeks ago as we write* — starting in Bengaluru Central and
  expanding citywide, with new fines (₹1,000 for two-wheelers, up to ₹1,500 for others, combining
  the Motor Vehicles Act + the new Greater Bengaluru Governance Act).
- The revived drive deploys **only ~10 tow vehicles** (one per division/sub-division, sought from
  the Greater Bengaluru Authority) against a **hand-picked list of 154 hotspots** — 12 corridors,
  43 junctions, 99 stretches — chosen by **officer experience and the JCP's judgment**, anchored on
  arterials (ORR Tumkur–Goraguntepalya, Hosur Rd St John's–Silk Board, Bellary Rd Chalukya–Hebbal;
  junctions Hebbal, Silk Board, KR Puram, Jedimara).

### d) DULT Parking Policy 2.0 — the structural fix that's stuck
DULT's **Parking Policy 2.0** (Govt. order Feb 2021) already says the right things: *parking is not
a right*, move to **paid/priced on-street parking** (1.5–3× off-street), and prepare **Area Parking
Plans** per zone; DULT even **surveyed 1,089 km** of roads. **But it has "gathered dust" for four
years** — BBMP hasn't executed, tenders went unanswered, commercial-stakeholder resistance, no
real on-street enforcement. The structural lever exists on paper and isn't being pulled.

---

## 2. The four gaps — stated plainly

| # | The gap today | What it costs us | Our data proves it |
|---|---|---|---|
| **G1** | Parking enforcement is **reactive & manual** — no prediction of *where/when* next | Patrols & 10 tow trucks chase yesterday's complaints | Hotspots are **66–73% predictable** month-to-month; train-on-history captures **55%** of future violations |
| **G2** | The **154-hotspot list is static & judgment-based**, leans arterial | Misallocates scarce tow capacity; misses the real epicentre | Data epicentre is the **CBD market belt** (Gandhi Nagar, Chickpete, KR Market, Shivajinagar), not only arterials; **top 5% of cells = 63.5%** of violations |
| **G3** | We treat **chronic and emerging spots identically** — enforce both forever | We burn enforcement on 81 spots that enforcement can't fix | **81 chronic cells carry 32.6%** of all violations and recur every month; **66% of repeat offenders are fixed-location** |
| **G4** | The **evening peak window is unenforced**; back-office wastes ~30% of bookings | Worst-congestion hours go unmanaged; a third of field effort is voided | **0.2%** of bookings 17:00–22:00; **~30% rejection**, 30-hr validation lag |

---

## 3. Where exactly our solution slots in (the seam)

> We are **not** proposing another app, another camera, or a replacement for ASTraM/ITMS/towing.
> We are proposing the **missing predictive parking layer** that makes the assets we *just bought*
> actually work — and that connects enforcement to the structural fix everyone has been avoiding.

```
  ITMS cameras ──(moving violations, 87%)──┐
                                           │      ┌─ today: parking handled manually,
  Manual parking app (our 298k dataset) ───┼─────▶│   reactively, 154 static hotspots,
                                           │      │   10 tow trucks, 30% waste
  ASTraM (congestion, incidents) ──────────┘      └─ GAP: no predictive parking intelligence

        ▼  OUR LAYER  ▼
  Predictive Parking Enforcement Engine
    ├─ forecasts tomorrow's emerging hotspots  → dynamic tow-truck / officer routing (feeds the 154 list, makes it live)
    ├─ separates CHRONIC vs EMERGING            → chronic spots routed to DULT Area Parking Plans / paid bays / bollards
    ├─ weights by traffic IMPACT (not count)    → 10 trucks go where the carriageway actually chokes
    ├─ scores booking quality at capture        → cuts the 30% rejection + 30-hr lag
    └─ closes the loop (did the spot cool?)      → reallocate next week  ──▶ publishes back into ASTraM
```

The point: the city has, in the last 18 months, stood up the **brain (ASTraM)**, the **eyes
(ITMS)**, and just re-armed the **hands (towing)**. **The one thing missing is the part that tells
the hands where to go *before* the jam forms, and which problems to hand to the planners instead.**
That is what we build. See `03-proposed-system-and-differentiation.md`.

---

### Sources (current-situation grounding)
- Towing revival & 154-hotspot plan: [Deccan Herald — 10 tow vehicles, 12 corridors](https://www.deccanherald.com/india/karnataka/bengaluru/dh-exclusive-parking-violations-10-tow-vehicles-to-prowl-on-12-key-corridors-in-bengaluru-3791698), [Towing operations resume (Apr 2026)](https://www.countryandpolitics.in/2026/04/07/towing-operations-resume-in-bengaluru-to-tackle-illegal-parking/), [Restart of towing drive](https://newsfirstprime.com/bengaluru/illegal-parking-crackdown-bengaluru-to-restart-towing-drive-citywide-by-month-end-10918156)
- ASTraM platform: [InsightsOnIndia — ASTraM explainer](https://www.insightsonindia.com/2026/02/27/astram-actionable-intelligence-for-sustainable-traffic-management/), [Deccan Herald — BTP launch ASTraM](https://www.deccanherald.com/india/karnataka/bengaluru/bengaluru-police-launch-astram-all-you-need-to-know-about-the-app-2849148)
- ITMS AI cameras (87% / 50 junctions): [Industrial Automation India — 87% AI-detected 2025](https://www.industrialautomationindia.in/news/bengaluru-ai-cameras-traffic-violations-automation-2025), [BTP ITMS cameras](https://btp.gov.in/itmscameras.aspx)
- DULT Parking Policy 2.0: [DULT — Parking Policy 2.0](https://dult.karnataka.gov.in/81/parking-policy-2.0/en), [Deccan Herald — policy gathering dust](https://www.deccanherald.com/india/karnataka/bengaluru/dusty-policy-crowded-streets-b-luru-s-parking-crisis-deepens-3512654)
