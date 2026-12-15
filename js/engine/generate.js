// Roster generator.
//
// The problem: choose, for every employee, which of their "free" days are weekly offs,
// so that every duty keeps its minimum coverage while weekly-rest rules and (softly)
// preferences, fairness and stability are respected.
//
// Approach — coverage-first, in three layers:
//
//  1. Per-employee dynamic programme. For one employee, given the current plan of
//     everyone else, the best set of weekly offs is solved *exactly* with a DP over
//     days. The DP state is (recent rest history, rests taken this week), so the hard
//     rules ("never more than N working days in a row", "k offs per Mon–Sun week") are
//     guaranteed by construction, not by luck. The DP's per-day cost is the exact
//     marginal change in a global coverage objective g(supply) — see `g()` below.
//
//  2. Coordinate descent. Employees are optimised one at a time, tightest first
//     (the person whose duties have the least slack picks first), and re-optimised
//     in further passes until the plan stops changing. Because each step is an exact
//     best-response to a shared objective, the total objective never increases, so it
//     converges. This is what lets two employees sharing a brand stagger their offs.
//
//  3. Backup cover. Gaps that remain after weekly offs (a lone employee's off day, a
//     leave) are filled by a bipartite matching of gap-units to eligible backups, via
//     augmenting paths — so the number of filled gaps is maximal, not greedy-lucky.
//     Anything still short is left as a visible gap for the validator to flag; the
//     generator never hides a conflict.

import { buildContext, baseStateFor, dutyMin, dutyOperates, emptyRoster, getMonth, shiftSpanHours } from './model.js';

export const STRATEGIES = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    blurb: 'Keeps coverage buffers healthy while honouring preferred off-days where cheap.',
    w: { slack: 1, pref: 4, spread: 1.2, rotate: false },
  },
  preference: {
    id: 'preference',
    label: 'Preference-first',
    blurb: 'Pushes hard to give people their preferred weekly-off day; accepts thinner buffers.',
    w: { slack: 0.6, pref: 14, spread: 0.6, rotate: false },
  },
  fair: {
    id: 'fair',
    label: 'Fair rotation',
    blurb: 'Rotates which weekday each person is off, so weekend offs are shared out evenly.',
    w: { slack: 1, pref: 1, spread: 36, rotate: true },
  },
  resilient: {
    id: 'resilient',
    label: 'Max resilience',
    blurb: 'Maximises spare capacity on every operating day so one surprise absence is survivable.',
    w: { slack: 3, pref: 2, spread: 1, rotate: false },
  },
};

const P_GAP = 1000; // one uncovered person-day with no possible cover
const P_COVER = 30; // one uncovered person-day that a backup could fill
const SLACK_BASE = 12; // pressure to keep spare capacity on every day

const hashStr = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/**
 * @param {object} cfg       configuration (employees, duties, assignments, leaves …)
 * @param {string} monthKey  'YYYY-MM'
 * @param {object} opts      { strategy, previous, freeze:Set<empId>, stability }
 */
export function generateRoster(cfg, monthKey, opts = {}) {
  const t0 = Date.now();
  const strat = STRATEGIES[opts.strategy || 'balanced'] || STRATEGIES.balanced;
  const W = { ...strat.w, stability: opts.stability ?? 0 };
  const month = getMonth(monthKey, cfg.holidays);
  const ctx = buildContext(cfg);
  const n = month.n;
  const prev = opts.previous && opts.previous.month === monthKey ? opts.previous : null;
  const freeze = opts.freeze || new Set();
  const maxRun = cfg.settings.maxConsecutive;
  const L = maxRun + 1; // window length that must contain at least one rest day

  const pins = prev ? JSON.parse(JSON.stringify(prev.pins)) : {};
  const prevWO = (id) => new Set(prev ? prev.wo[id] || [] : []);

  /* ── 1. base availability (rules + approved absences, before any weekly off) ── */
  const base = {};
  for (const e of ctx.employees) base[e.id] = month.days.map((day) => baseStateFor(ctx, e, day));

  // plan[e][d] = 1 working, 0 resting. Starts optimistic: everyone works every free day.
  const plan = {};
  const gen = {}; // generated WO flags
  const fixedRest = {};
  const free = {};
  for (const e of ctx.employees) {
    const p = pins[e.id] || {};
    const frozenWO = freeze.has(e.id) ? prevWO(e.id) : null;
    plan[e.id] = new Uint8Array(n);
    gen[e.id] = new Uint8Array(n);
    fixedRest[e.id] = new Uint8Array(n);
    free[e.id] = new Uint8Array(n);
    for (const day of month.days) {
      const b = base[e.id][day.i];
      const pin = p[day.date];
      if (b.s !== 'W') {
        fixedRest[e.id][day.i] = 1;
        plan[e.id][day.i] = 0;
      } else if (pin === 'WO' || (frozenWO && frozenWO.has(day.date) && pin !== 'W')) {
        fixedRest[e.id][day.i] = 1;
        plan[e.id][day.i] = 0;
      } else {
        plan[e.id][day.i] = 1;
        if (pin !== 'W' && !freeze.has(e.id)) free[e.id][day.i] = 1;
      }
    }
  }

  // workCount[duty][d] = primary assignees currently working
  const workCount = {};
  for (const d of ctx.activeDuties) workCount[d.id] = new Int16Array(n);
  for (const e of ctx.employees) {
    for (const day of month.days) {
      if (!plan[e.id][day.i]) continue;
      for (const dutyId of base[e.id][day.i].duties || []) workCount[dutyId][day.i]++;
    }
  }
  const setPlan = (e, d, v) => {
    if (plan[e.id][d] === v) return;
    plan[e.id][d] = v;
    for (const dutyId of base[e.id][d].duties || []) workCount[dutyId][d] += v ? 1 : -1;
  };

  // backupAvail[duty][d] = backups with a working day available (ignoring their own offs)
  const backupAvail = {};
  for (const d of ctx.activeDuties) {
    backupAvail[d.id] = new Int16Array(n);
    for (const id of ctx.backupOf.get(d.id) || []) {
      if (ctx.primaryOf.get(d.id).includes(id)) continue;
      for (const day of month.days) if (base[id][day.i].s === 'W') backupAvail[d.id][day.i]++;
    }
  }

  /** Global coverage objective for one duty-day at supply s (lower is better). */
  const g = (duty, d, s) => {
    const min = dutyMin(duty, month.days[d]);
    if (s < min) {
      const u = min - s;
      const B = backupAvail[duty.id][d];
      return Math.min(u, B) * P_COVER + Math.max(0, u - B) * P_GAP;
    }
    return (SLACK_BASE * W.slack) / (1 + (s - min)) ** 2;
  };

  /* ── 2. per-employee DP ── */
  const histBits = L - 1;
  const maskAll = (1 << histBits) - 1;

  function solveDP(costs, e, level) {
    const k = Math.max(0, e.weeklyOffs ?? 1);
    const nStates = (maskAll + 1) * (k + 1);
    const INF = 1e18;
    let cur = new Float64Array(nStates).fill(INF);
    const from = new Int32Array(n * nStates);
    const pick = new Uint8Array(n * nStates);
    cur[0] = 0;
    for (let d = 0; d < n; d++) {
      const next = new Float64Array(nStates).fill(INF);
      const day = month.days[d];
      const week = month.weeks[day.week];
      const startOfWeek = d === week.start;
      const endOfWeek = d === week.end;
      const need = week.len === 7 ? k : Math.floor((week.len * k) / 7);
      const forcedRest = fixedRest[e.id][d] === 1;
      const canRest = free[e.id][d] === 1;
      for (let st = 0; st < nStates; st++) {
        const c0 = cur[st];
        if (c0 >= INF) continue;
        const mask = st % (maskAll + 1);
        const cnt = Math.floor(st / (maskAll + 1));
        for (let bit = 0; bit < 2; bit++) {
          if (bit === 1 && !(forcedRest || canRest)) continue;
          if (bit === 0 && forcedRest) continue;
          const add = bit === 1 && !forcedRest ? costs[d] : 0;
          const full = (mask << 1) | bit;
          if (level < 2 && d >= histBits && full === 0) continue; // run-length rule
          const cntBefore = startOfWeek ? 0 : cnt;
          const cntNew = Math.min(k, cntBefore + bit);
          if (level < 1 && endOfWeek && cntNew < need) continue; // weekly quota
          const ns = cntNew * (maskAll + 1) + (full & maskAll);
          const v = c0 + add;
          if (v < next[ns]) {
            next[ns] = v;
            from[d * nStates + ns] = st;
            pick[d * nStates + ns] = bit;
          }
        }
      }
      cur = next;
    }
    let best = INF;
    let bs = -1;
    for (let st = 0; st < nStates; st++) if (cur[st] < best) ((best = cur[st]), (bs = st));
    if (bs < 0) return null;
    const rest = new Uint8Array(n);
    let st = bs;
    for (let d = n - 1; d >= 0; d--) {
      rest[d] = pick[d * nStates + st];
      st = from[d * nStates + st];
    }
    return rest;
  }

  function solveEmployee(e, costs) {
    // Try the full rule set first; if pins/leaves make it infeasible, relax (the
    // validator will then report exactly which rule could not be honoured).
    for (const level of [0, 1, 2]) {
      const r = solveDP(costs, e, level);
      if (r) return r;
    }
    return new Uint8Array(n);
  }

  const prefCost = (e, day, h) => {
    let c = 0;
    if (e.prefOffWeekdays && e.prefOffWeekdays.length && !e.prefOffWeekdays.includes(day.wd)) c += W.pref;
    const phase = W.rotate ? (h + day.week * 3) % 7 : h % 7;
    c += W.spread * (((day.wd - phase + 7) % 7) / 6);
    return c;
  };

  const optimise = (e, extra, primaryMode) => {
    const h = hashStr(e.id);
    const pw = prevWO(e.id);
    // release this employee's generated offs so costs are computed against everyone else
    for (let d = 0; d < n; d++) if (gen[e.id][d]) (setPlan(e, d, 1), (gen[e.id][d] = 0));
    const costs = new Float64Array(n);
    for (let d = 0; d < n; d++) {
      if (!free[e.id][d]) continue;
      const day = month.days[d];
      let c = 1 + prefCost(e, day, h);
      if (prev && W.stability > 0 && !pw.has(day.date)) c += W.stability;
      if (extra) c += extra(e, d);
      if (primaryMode) {
        c += penAt(e, d);
        for (const dutyId of base[e.id][d].duties || []) {
          const duty = ctx.dutyById.get(dutyId);
          const others = workCount[dutyId][d] - 1;
          c += g(duty, d, others) - g(duty, d, others + 1);
        }
      }
      costs[d] = c;
    }
    const rest = solveEmployee(e, costs);
    for (let d = 0; d < n; d++) {
      if (free[e.id][d] && rest[d]) {
        gen[e.id][d] = 1;
        setPlan(e, d, 0);
      }
    }
  };

  const primaryEmps = ctx.employees.filter((e) => ctx.primaryDutiesOf.get(e.id).length > 0);
  const floaters = ctx.employees.filter((e) => ctx.primaryDutiesOf.get(e.id).length === 0 && ctx.backupDutiesOf.get(e.id).length > 0);
  const others = ctx.employees.filter((e) => !primaryEmps.includes(e) && !floaters.includes(e));

  // tightest first: the employee whose duties have the least spare capacity chooses first
  const tight = new Map();
  for (const e of primaryEmps) {
    let t = 0;
    for (const duty of ctx.primaryDutiesOf.get(e.id)) {
      for (const day of month.days) {
        if (!dutyOperates(duty, day)) continue;
        const avail = (ctx.primaryOf.get(duty.id) || []).filter((id) => base[id][day.i].s === 'W').length;
        t += 1 / (1 + Math.max(0, avail - dutyMin(duty, day)));
      }
    }
    tight.set(e.id, t);
  }
  const order = [...primaryEmps].sort((a, b) => tight.get(b.id) - tight.get(a.id) || a.name.localeCompare(b.name));
  const floatOrder = [...floaters].sort((a, b) => a.name.localeCompare(b.name));

  const deficitUnits = (duty, d) => Math.max(0, dutyMin(duty, month.days[d]) - workCount[duty.id][d]);
  const floatCost = (emp, d) => {
    let c = 0;
    for (const duty of ctx.backupDutiesOf.get(emp.id)) {
      const need = deficitUnits(duty, d);
      if (!need) continue;
      let alt = 0; // how many other backups could absorb this gap that day?
      for (const id of ctx.backupOf.get(duty.id)) if (id !== emp.id && plan[id][d]) alt++;
      c += (30 * need) / (1 + alt);
    }
    return c;
  };

  /* ── 3. backup cover via bipartite matching ── */
  const manual = (prev ? prev.covers : []).filter((c) => !c.auto);

  function matchCovers() {
    const covers = [];
    const load = new Map(ctx.employees.map((e) => [e.id, 0]));
    const dayCovers = Array.from({ length: n }, () => new Map());
    const covered = new Map();
    const residual = [];
    const worksOn = (id, d) => plan[id] && plan[id][d] === 1;
    for (const c of manual) {
      const d = month.index.get(c.date);
      if (d == null) continue;
      if (!ctx.dutyById.get(c.dutyId) || !worksOn(c.empId, d) || ctx.primaryOf.get(c.dutyId)?.includes(c.empId)) continue;
      covers.push(c);
      dayCovers[d].set(c.empId, (dayCovers[d].get(c.empId) || 0) + 1);
      covered.set(`${c.dutyId}|${d}`, (covered.get(`${c.dutyId}|${d}`) || 0) + 1);
      load.set(c.empId, load.get(c.empId) + 1);
    }

    let seq = 0;
    for (let d = 0; d < n; d++) {
      const day = month.days[d];
      const units = [];
      for (const duty of ctx.activeDuties) {
        const need = dutyMin(duty, day) - workCount[duty.id][d] - (covered.get(`${duty.id}|${d}`) || 0);
        for (let u = 0; u < need; u++) units.push(duty);
      }
      if (!units.length) continue;

      const cand = units.map((duty) => {
        const podOf = ctx.empById.get(ctx.primaryOf.get(duty.id)[0])?.podId;
        return (ctx.backupOf.get(duty.id) || [])
          .filter((id) => !ctx.primaryOf.get(duty.id).includes(id) && worksOn(id, d))
          .sort((a, b) => {
            const pa = ctx.empById.get(a).podId === podOf ? 0 : 1;
            const pb = ctx.empById.get(b).podId === podOf ? 0 : 1;
            return load.get(a) - load.get(b) || pa - pb || a.localeCompare(b);
          });
      });

      const cap = (id) => cfg.settings.maxCoversPerDay - (dayCovers[d].get(id) || 0);
      // a backup can take several duties in one day only if their shifts fit together
      const compatible = (id, unitIdxs) => {
        const own = (base[id][d].duties || []).map((x) => ctx.dutyById.get(x));
        return shiftSpanHours([...own, ...unitIdxs.map((i) => units[i])]) <= cfg.settings.maxShiftSpanHours;
      };
      const holds = new Map();
      const tryAssign = (u, seen) => {
        for (const id of cand[u]) {
          if (seen.has(id)) continue;
          seen.add(id);
          const list = holds.get(id) || [];
          if (list.length < cap(id) && compatible(id, [...list, u])) {
            list.push(u);
            holds.set(id, list);
            return true;
          }
          for (let i = 0; i < list.length; i++) {
            const u2 = list[i];
            const swapped = list.map((x, j) => (j === i ? u : x));
            if (compatible(id, swapped) && tryAssign(u2, seen)) {
              list[i] = u;
              return true;
            }
          }
        }
        return false;
      };
      const matched = new Set();
      const idxs = units.map((_, i) => i).sort((a, b) => cand[a].length - cand[b].length);
      for (const u of idxs) tryAssign(u, new Set());
      for (const [id, list] of holds) {
        for (const u of list) {
          matched.add(u);
          covers.push({ id: `cv-${month.key}-${d}-${seq++}`, date: day.date, empId: id, dutyId: units[u].id, auto: true });
          dayCovers[d].set(id, (dayCovers[d].get(id) || 0) + 1);
          load.set(id, load.get(id) + 1);
        }
      }
      units.forEach((duty, u) => !matched.has(u) && residual.push({ dutyId: duty.id, d }));
    }
    return { covers, residual };
  }

  /* ── solve → match → learn from unmatched gaps → re-solve ──
     Backup capacity is shared and the DP only sees it approximately. When matching
     leaves a gap, we raise the price of resting on that exact day for the people who
     could have prevented it, then re-optimise. Usually converges in 1–3 rounds. */
  const penalty = new Map(); // empId -> Float64Array(n)
  const penAt = (e, d) => penalty.get(e.id)?.[d] || 0;
  const withPenalty = (fn) => (e, d) => (fn ? fn(e, d) : 0) + penAt(e, d);

  let passes = 0;
  let rounds = 0;
  let covers = [];
  let residual = [];
  const snapshot = (list) => list.map((e) => Array.from(gen[e.id]).join('')).join('|');
  for (; rounds < 10; rounds++) {
    let last = '';
    for (let pass = 0; pass < 8; pass++) {
      passes++;
      for (const e of order) optimise(e, null, true);
      const sig = snapshot(order);
      if (sig === last) break;
      last = sig;
    }
    for (let pass = 0; pass < 2; pass++) for (const e of floatOrder) optimise(e, withPenalty(floatCost));
    for (const e of others) optimise(e, () => 0);

    ({ covers, residual } = matchCovers());
    if (!residual.length) break;
    let learned = false;
    const add = (id, d, amt) => {
      if (!gen[id] || !gen[id][d] || freeze.has(id)) return;
      if (!penalty.has(id)) penalty.set(id, new Float64Array(n));
      penalty.get(id)[d] += amt;
      learned = true;
    };
    for (const r of residual) {
      const duty = ctx.dutyById.get(r.dutyId);
      // the gap's own owners should avoid resting here …
      for (const id of ctx.primaryOf.get(duty.id) || []) add(id, r.d, 400);
      for (const id of ctx.backupOf.get(duty.id) || []) add(id, r.d, 120);
      // … and so should everyone else competing for the same shared backups that day
      for (const other of ctx.activeDuties) {
        if (other.id === duty.id || deficitUnits(other, r.d) === 0) continue;
        for (const id of ctx.primaryOf.get(other.id) || []) add(id, r.d, 150);
      }
    }
    if (!learned) break;
  }

  /* ── assemble ── */
  const roster = emptyRoster(monthKey);
  roster.pins = pins;
  for (const e of ctx.employees) {
    if (freeze.has(e.id) && prev) {
      roster.wo[e.id] = [...(prev.wo[e.id] || [])];
    } else {
      roster.wo[e.id] = month.days.filter((d) => gen[e.id][d.i]).map((d) => d.date);
    }
  }
  roster.covers = covers;
  roster.generatedAt = new Date().toISOString();
  roster.strategy = strat.id;
  roster.status = prev ? prev.status : 'draft';
  if (prev) {
    roster.publishedAt = prev.publishedAt;
    roster.publishedBy = prev.publishedBy;
    roster.publishSnapshot = prev.publishSnapshot;
    roster.overrideNote = prev.overrideNote;
  }
  roster.meta = { passes, rounds: rounds + 1, residualGaps: residual.length, ms: Date.now() - t0 };
  return roster;
}
