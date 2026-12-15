// Analytics derived from a validated roster: resilience (how survivable is one
// surprise absence?), fairness, per-employee stats and strategy comparison.

import { generateRoster, STRATEGIES } from './generate.js';
import { validate } from './validate.js';
import { woSetOf, sundayForced } from './model.js';

/**
 * Resilience grading for every operating duty-day:
 *   robust  — a spare person beyond the minimum is already working
 *   backed  — exactly enough, but a free backup could step in if someone drops out
 *   fragile — exactly enough and nobody could step in: a single absence breaks it
 *   gap     — already short
 * Score weights: robust 1 · backed .7 · fragile .25 · gap 0.
 */
export function resilience(cfg, roster, A) {
  const { ctx, month, states, cov } = A;
  const cap = cfg.settings.maxCoversPerDay;
  const coverLoad = new Map();
  for (const c of roster.covers) {
    const k = `${c.empId}|${c.date}`;
    coverLoad.set(k, (coverLoad.get(k) || 0) + 1);
  }
  const grade = {}; // dutyId -> array(day) of grade|null
  const perDuty = {};
  const critical = new Map(); // empId -> number of duty-days where they are the single point of failure
  const w = { robust: 1, backed: 0.7, fragile: 0.25, gap: 0 };

  for (const duty of ctx.activeDuties) {
    const row = new Array(month.n).fill(null);
    const tally = { robust: 0, backed: 0, fragile: 0, gap: 0, total: 0 };
    for (const day of month.days) {
      const c = cov[duty.id][day.i];
      if (!c.op || c.min === 0) continue;
      let g;
      if (c.status === 'gap') g = 'gap';
      else if (c.slack > 0) g = 'robust';
      else {
        const free = (ctx.backupOf.get(duty.id) || []).filter((id) => states[id]?.[day.i]?.s === 'W' && !c.covers.includes(id) && (coverLoad.get(`${id}|${day.date}`) || 0) < cap);
        g = free.length ? 'backed' : 'fragile';
        if (g === 'fragile' || g === 'backed') {
          // who is the single point of failure here?
          for (const id of c.working) critical.set(id, (critical.get(id) || 0) + (g === 'fragile' ? 1 : 0));
        }
      }
      row[day.i] = g;
      tally[g]++;
      tally.total++;
    }
    grade[duty.id] = row;
    perDuty[duty.id] = { ...tally, score: tally.total ? ((tally.robust * w.robust + tally.backed * w.backed + tally.fragile * w.fragile) / tally.total) * 100 : 100 };
  }

  const perBrand = {};
  for (const duty of ctx.activeDuties) {
    const t = perDuty[duty.id];
    const b = (perBrand[duty.brandId] = perBrand[duty.brandId] || { robust: 0, backed: 0, fragile: 0, gap: 0, total: 0 });
    for (const k of ['robust', 'backed', 'fragile', 'gap', 'total']) b[k] += t[k];
  }
  let totals = { robust: 0, backed: 0, fragile: 0, gap: 0, total: 0 };
  for (const b of Object.values(perBrand)) {
    b.score = b.total ? ((b.robust * w.robust + b.backed * w.backed + b.fragile * w.fragile) / b.total) * 100 : 100;
    b.label = b.gap > 0 ? 'At risk' : b.score >= 85 ? 'Robust' : b.score >= 55 ? 'Backed' : 'Single point';
    for (const k of Object.keys(totals)) totals[k] += b[k];
  }
  totals.score = totals.total ? ((totals.robust * w.robust + totals.backed * w.backed + totals.fragile * w.fragile) / totals.total) * 100 : 100;
  return { grade, perDuty, perBrand, totals, critical };
}

export function employeeStats(cfg, roster, A, empId) {
  const { month, states } = A;
  const row = states[empId];
  const c = { W: 0, WO: 0, PH: 0, LV: 0, CO: 0, CL: 0, UA: 0 };
  let hw = 0;
  let run = 0;
  let longest = 0;
  let weekendOffs = 0;
  for (const day of month.days) {
    const cell = row[day.i];
    c[cell.s]++;
    if (cell.hw) hw++;
    if (cell.s === 'W') longest = Math.max(longest, ++run);
    else run = 0;
    if (cell.s === 'WO' && day.isWeekend) weekendOffs++;
  }
  const covers = roster.covers.filter((x) => x.empId === empId).length;
  return { ...c, hw, longest, weekendOffs, covers };
}

export function fairness(cfg, roster, A) {
  const { ctx, month, states } = A;
  const sundays = month.days.filter((d) => d.isSun);
  const rows = [];
  for (const emp of ctx.employees) {
    const row = states[emp.id];
    if (!ctx.primaryDutiesOf.get(emp.id).length || sundayForced(ctx, emp.id)) continue;
    if (!sundays.some((d) => row[d.i].s === 'W' || row[d.i].s === 'WO')) continue;
    rows.push({ empId: emp.id, sundayOffs: sundays.filter((d) => row[d.i].s === 'WO').length });
  }
  if (!rows.length) return { rows, spread: 0, mean: 0 };
  const vals = rows.map((r) => r.sundayOffs);
  return { rows, spread: Math.max(...vals) - Math.min(...vals), mean: vals.reduce((a, b) => a + b, 0) / vals.length };
}

export function preferenceHit(cfg, roster, A) {
  const { ctx, month, states } = A;
  let honoured = 0;
  let total = 0;
  for (const emp of ctx.employees) {
    const pref = emp.prefOffWeekdays || [];
    if (!pref.length) continue;
    for (const d of woSetOf(roster, emp.id)) {
      const i = month.index.get(d);
      if (i == null || states[emp.id][i].s !== 'WO') continue;
      total++;
      if (pref.includes(month.days[i].wd)) honoured++;
    }
  }
  return { honoured, total, pct: total ? (honoured / total) * 100 : 100 };
}

export function dailyPulse(A) {
  const { ctx, month, cov } = A;
  return month.days.map((day) => {
    let op = 0;
    let gap = 0;
    let covered = 0;
    let exact = 0;
    for (const duty of ctx.activeDuties) {
      const c = cov[duty.id][day.i];
      if (!c.op || c.min === 0) continue;
      op++;
      if (c.status === 'gap') gap++;
      else if (c.status === 'covered') covered++;
      else if (c.status === 'exact') exact++;
    }
    const working = ctx.employees.filter((e) => A.states[e.id][day.i].s === 'W').length;
    return { day, op, gap, covered, exact, working, pct: op ? ((op - gap) / op) * 100 : 100 };
  });
}

/** Generate every strategy and measure it, so the manager can pick on evidence. */
export function compareStrategies(cfg, monthKey, previous) {
  return Object.values(STRATEGIES).map((s) => {
    const roster = generateRoster(cfg, monthKey, { strategy: s.id, previous: previous ? { ...previous, wo: {}, covers: previous.covers.filter((c) => !c.auto) } : null });
    const v = validate(cfg, roster);
    const R = resilience(cfg, roster, v.analysis);
    const F = fairness(cfg, roster, v.analysis);
    const P = preferenceHit(cfg, roster, v.analysis);
    return {
      strategy: s,
      roster,
      blocking: v.summary.count.blocking,
      warnings: v.summary.count.warning,
      gaps: v.summary.gapDays,
      covers: roster.covers.length,
      resilience: R.totals.score,
      fragile: R.totals.fragile,
      prefPct: P.pct,
      prefText: `${P.honoured}/${P.total}`,
      weekendSpread: F.spread,
      ms: roster.meta?.ms ?? 0,
    };
  });
}
