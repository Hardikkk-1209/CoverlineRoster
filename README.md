# Coverline — coverage-first roster planning

A Smart Roster Management System for a multi-brand operations team. Plan a month, see exactly which client is covered and which is not, and understand what any change (leave, new requirement, resignation) does *before* committing it.

- Zero build, zero dependencies: vanilla ES modules, static files. No backend, no `.env` needed.
- Data persists in the browser (`localStorage`). "Restore sample data" in Team & setup → Rules & data resets the demo.
- 35 people · 24 brands · 47 processes · 4 pods, with a deterministic seeded dataset for January 2027.

## Run it

```bash
npm start          # python3 -m http.server 5173  → http://localhost:5173
npm test           # node --test tests/   (23 engine tests, no installs)
```

Any static host works for deployment (GitHub Pages, Netlify, Vercel, Cloudflare Pages): publish the repo root, no build command, output directory `/`.

## Look and feel

A soft "portal" interface: lavender canvas, large rounded white cards, tinted icon tiles, pill status badges and a dark pill call-to-action. Includes a collapsible sidebar, global search (people and brands), a notification bell driven by the audit log, light/dark themes, and motion: staggered page entrance, count-up numbers, growing chart bars and progress bars, hover lifts, a pulsing live-status dot, and illustrated empty states. All animation is CSS or a few lines of JS, and is switched off for `prefers-reduced-motion`. The signed-in name in the header is a constant in `js/ui/util.js` (`PLANNER`).

## The idea: coverage-first, not person-first

Most roster tools ask *"what is each person doing today?"*. Coverline asks *"is every client covered today, and what would break if one person dropped out?"* That one inversion drives the design:

1. **The roster is derived, never stored.** What is stored is the configuration (people, brands, duties, assignments, holidays, leaves) plus a small set of per-month inputs: weekly-off choices, manual pins, covers, status. Cell states, coverage, conflicts and fairness are recomputed from those. Nothing can drift out of sync, and every number on screen is traceable to its inputs.
2. **Every cell is explainable.** Click any cell, ledger entry or bar and you get who is working, who is off, and *why*.
3. **Resilience is a first-class metric.** Each duty-day is graded robust / backed / fragile / gap depending on whether it survives one person dropping out. A roster with 100% coverage can still be 60/100 resilient, and the app says so.
4. **Change is previewed, simulated and minimal.** The Change centre simulates a leave or new requirement against the live roster, lists every break, and offers fixes that were each *simulated* on the post-change roster (not guessed). Applying a fix disturbs as little of the published plan as possible.

## Vocabulary (the data model)

| Concept | Meaning |
|---|---|
| **Employee** | Person with a pod, weekly offs owed (`k`/week), preferred off-days (soft), blocked weekdays (hard), work pattern |
| **Brand** | A client |
| **Process** | A function (CS, ACC, NDR…) |
| **Duty** | A brand × process pair. Owns its operating calendar (7 weekday flags + per-holiday work/off), minimum staff, per-weekday minimums, date overrides, shift |
| **Assignment** | Employee ↔ duty with a role (`primary` counts toward coverage, `backup` is a cover candidate) and an allocation % |
| **Pod** | Group of employees with a lead; **floaters** sit above pods and are optimised as extra capacity |

Cell states: `W` working · `WO` weekly off · `PH` public holiday · `LV` leave · `CO` comp-off · `CL` brand closed · `UA` blocked weekday. Holiday-worked days carry a flag so a comp-off is owed.

## Tell us how you think

**1. How did you model employees, brands, processes, pods and their relationships?**
As above: brand × process is a *duty*, and a duty is the unit that has an operating calendar and a minimum. People attach to duties through *assignments* with a role and a percentage, which is what lets one person own several brands (with an allocation check) and one brand have two or three owners. Pods are an organisational overlay (rest rules and leads live there), and floaters are people with no primary duty who exist to absorb gaps. Because duties carry their own calendar (365-day, daily excluding holidays, Sundays+holidays off, per-holiday overrides), the same engine handles every client pattern in the brief.

**2. How does the system generate a roster and decide whether it satisfies the constraints?**
Generation and validation are separate on purpose.
- *Generate*: for each person, an exact dynamic programme over the month chooses their off-days subject to hard rest rules (at most 6 consecutive working days, and the required offs per Mon–Sun week). The cost of a candidate plan is the *exact marginal change in coverage deficit* across every duty they primarily cover, plus preference, rotation/spread and stability terms. People are optimised in coordinate descent, tightest-first. Floaters and leads are optimised afterwards, then a bipartite matching assigns cover (respecting max covers per day and shift-span limits). A learned-penalty loop re-runs the process, penalising the people who caused remaining gaps, until it converges (≤10 rounds). It is deterministic: same inputs, same roster.
- *Validate*: an independent pass derives coverage from the final cell states and emits typed issues (see Q5). The test suite also includes an independent naïve coverage checker to guard against the generator and validator sharing a bug.

**3. Single-resource brands vs brands with multiple employees?**
It falls out of the same mechanism. A single-owner brand has supply of 1 against a minimum of 1, so *zero slack*: the owner's off-days must land on days the brand is closed (Sundays, holidays) or be covered by a designated backup. The generator prices this explicitly — a deficit a backup could fill costs 30, an unfillable one costs 1000 — and slack pressure grows as slack shrinks. Multi-owner brands have slack, so the optimiser staggers owners' offs and uses the freed flexibility for preferences and fairness. The Resilience view labels brands *Robust / Backed / Single point / At risk* so you can see this at a glance.

**4. What if someone who manages *all* processes for a brand is unavailable on a required day?**
This is the headline case (the "Sole owner falls ill" scenario in the Change centre). Resolution order: (a) a designated **backup** takes over (counts as covered, flagged "via backup"); (b) else a **cross-cover** by someone in the same pod/floater pool, flagged for review because they are untrained on that process; (c) else move a colleague's weekly off; (d) else ask someone to work a day off (comp-off); (e) else, with the client's sign-off, **relax the requirement for that date**; (f) else a structural recommendation (add a backup). Each option is simulated against the full rule set and shows "closes N of M gap-days / creates N new conflicts / +N warnings". If nothing works the conflict stays open, in red, and blocks publishing.

**5. Conflicting requirements or insufficient staffing?**
Every issue is tagged **mandatory** (client/labour rule: coverage gap, over-allocation, max-consecutive, missing weekly off, shift clash, invalid cover) or **preference** (missed preferred off-day, weekend fairness) or **note**, and graded blocking / warning / info. The system never silently trades a mandatory rule for a preference. Gaps carry a *cause* (understaffed, weekly off, absence). Over-allocation (e.g. a person at 110%) is reported, not hidden. The roster can still be published with a documented override, but the reason is required and goes in the audit log.

**6. What is automated and what is left to humans?**
*Automated*: roster generation, validation, cover matching, simulation of every suggested fix, minimal-disturbance repair, notifications on changes to a published roster. *Human*: approving leave, choosing among simulated fixes, anything that needs a client's sign-off (reduced coverage), the publish decision (and any override reason), and structural changes to staffing. Reasoning: the machine is better at search and arithmetic; people own trade-offs that affect relationships and consent. The UI shows the options with evidence rather than deciding for you ("Auto-repair" exists but is explicit and diffed).

**7. If the company doubled its team and brand count?**
The engine already runs a 4× scaled sample in the test suite within interactive time, because it is per-employee exact DP and incremental matching rather than a global solver. The next steps would be: move derived state to a worker thread, persist to a real database with per-month rosters, shard generation by pod (pods are near-independent subproblems; only floaters cross them), virtualise the roster grid, add role-based access, and cache the per-duty deficit tables across passes.

**8. One more week?**
Honest answer: (1) a server and multi-user approval workflow with real notifications (email/Slack) instead of the in-app log; (2) a stronger optimiser for the hardest cases (a CP-SAT or MIP model as a fallback when the heuristic leaves residual gaps, with the current DP as warm start); (3) multi-month rest rules across month boundaries and automatic comp-off scheduling; (4) richer plan comparison (the app already compares balanced / preference / fair / resilient strategies, but differences on the sample are modest and I report them as such rather than overselling).

## Assumptions

- A weekly off is any non-working day (weekly off, public holiday, leave, comp-off, brand-closed day, blocked weekday all count as rest).
- The rest rule is "≥k non-working days per full Mon–Sun week" (partial weeks get `floor(len·k/7)`), and no more than 6 consecutive working days (configurable).
- A person who works a public holiday earns a comp-off; it is surfaced, not auto-scheduled.
- A primary assignment is the only thing that counts toward coverage. A backup counts only when explicitly matched as a cover.
- Allocation % is a planning check (sums per person), not a scheduling input.
- Shift conflicts: a cover that would put someone on two shifts whose combined span exceeds 12h is rejected.
- Weekend fairness considers Sunday offs only among people with a free choice of off-day (people whose brands are closed on Sundays are excluded).
- Sample dataset is synthetic. Names are invented.

## Demo walk-through (the "post-generation change")

1. **Overview** → note coverage, resilience, publish readiness.
2. **Change centre → "Sole owner falls ill"** (Anika Rao, Aurora Jewels, 19–20 Jan). Preview shows it *cannot be absorbed*: 2 processes break for 2 days. Expand a gap to see simulated options.
3. Apply "Cross-cover with Aditi Sharma": one gap closes; the other stays open and the Conflicts badge reflects it. The cover is flagged as an unusual cover (warning).
4. **Leave requests**: Kabir's request shows *no impact*; Anika's, Arjun's and Kavya's each show *needs decision*.
5. **Publish**: blocked while a mandatory conflict is open; override requires a written reason that lands in **Activity**.
6. Edit any roster cell: the drawer validates "make it a weekly off" and reports the conflicts it would create *before* you apply.

## Layout

```
index.html            shell
css/styles.css        design system (light/dark)
js/engine/            dates, model, generate, validate, changes, analytics   ← all logic, no DOM
js/data/sample.js     deterministic seed data
js/store.js           state, persistence, actions
js/app.js             router, event delegation, rendering
js/ui/                grid, overlays, views/*
tests/engine.test.js  23 tests
```

## Submission checklist (yours to complete)

Deployed URL · GitHub repo link · LinkedIn · 3–5 min demo video · 2–3 sentence approach note. Suggested approach note: *"Coverline derives the roster from configuration instead of storing it, generates it with a per-person exact DP driven by marginal coverage cost, and validates it independently. Every proposed change, from a leave to a new client requirement, is simulated before it is committed, so managers see what breaks and which fixes actually work."*
