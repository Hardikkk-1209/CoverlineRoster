// Change handling: patches, what-if simulation, ranked resolutions, minimal repair.
//
// A *patch* is a small plain-data description of one edit ("add this cover", "move that
// weekly off"). Because patches are data, the exact same object can be (a) simulated to
// show its effect, (b) shown to the manager as a suggestion, and (c) applied for real.
// That is what lets every suggestion carry a *measured* effect rather than a guess.

import { analyse, woSetOf, shiftSpanHours, getMonth, deriveStates } from './model.js';
import { validate } from './validate.js';
import { generateRoster } from './generate.js';
import { fmtDate, fmtRanges, rangeDates, addDays } from './dates.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
export const uid = (p = 'x') => `${p}-${Math.random().toString(36).slice(2, 8)}`;

/* ───────────────────────── patches ───────────────────────── */

function applyOne(cfg, roster, p) {
  switch (p.type) {
    case 'addLeave':
      cfg.leaves.push({ id: uid('l'), status: 'approved', requestedAt: null, note: '', ...p.leave });
      break;
    case 'approveLeave': {
      const l = cfg.leaves.find((x) => x.id === p.id);
      if (l) l.status = 'approved';
      break;
    }
    case 'cover':
      roster.covers.push({ id: uid('cv'), date: p.date, empId: p.empId, dutyId: p.dutyId, auto: false });
      break;
    case 'removeCover':
      roster.covers = roster.covers.filter((c) => c.id !== p.id);
      break;
    case 'pin': {
      roster.pins[p.empId] = roster.pins[p.empId] || {};
      if (p.value) roster.pins[p.empId][p.date] = p.value;
      else delete roster.pins[p.empId][p.date];
      break;
    }
    case 'moveWO': {
      roster.pins[p.empId] = roster.pins[p.empId] || {};
      roster.pins[p.empId][p.from] = 'W';
      roster.pins[p.empId][p.to] = 'WO';
      break;
    }
    case 'dateMin': {
      const duty = cfg.duties.find((d) => d.id === p.dutyId);
      if (!duty) break;
      duty.dateOverrides = (duty.dateOverrides || []).filter((o) => o.date !== p.date);
      duty.dateOverrides.push({ date: p.date, min: p.min, note: p.note || '' });
      break;
    }
    case 'assign':
      cfg.assignments.push({ id: uid('a'), empId: p.empId, dutyId: p.dutyId, role: p.role || 'primary', allocation: p.allocation ?? 0 });
      break;
    case 'blockWeekday': {
      const e = cfg.employees.find((x) => x.id === p.empId);
      if (e) e.blockedWeekdays = [...new Set([...(e.blockedWeekdays || []), p.weekday])];
      break;
    }
    default:
      break;
  }
}

export function applyPatches(state, patches) {
  const cfg = clone(state.cfg);
  const roster = clone(state.roster);
  for (const p of patches) applyOne(cfg, roster, p);
  return { cfg, roster };
}

/* ───────────────────────── measuring effect ───────────────────────── */

export function gapKeys(v) {
  const { cov, month } = v.analysis;
  const set = new Set();
  for (const [dutyId, row] of Object.entries(cov)) row.forEach((c, i) => c.status === 'gap' && set.add(`${dutyId}|${month.days[i].date}`));
  return set;
}

const nonGapBlocking = (v) => new Set(v.issues.filter((i) => i.severity === 'blocking' && i.code !== 'COVERAGE_GAP').map((i) => i.id));

/** How did a change move the needle, relative to a set of gap-days we wanted to fix? */
export function effectOf(before, after, scope = null) {
  const gb = gapKeys(before);
  const ga = gapKeys(after);
  const target = scope || [...gb];
  const resolved = target.filter((k) => !ga.has(k)).length;
  const createdGaps = [...ga].filter((k) => !gb.has(k)).length;
  const nb = nonGapBlocking(before);
  const newOther = [...nonGapBlocking(after)].filter((id) => !nb.has(id)).length;
  const na = new Set(after.issues.filter((i) => i.severity === 'warning').map((i) => i.id));
  const nbw = new Set(before.issues.filter((i) => i.severity === 'warning').map((i) => i.id));
  const newWarnings = [...na].filter((id) => !nbw.has(id)).length;
  return { resolved, total: target.length, createdGaps, newBlocking: createdGaps + newOther, newWarnings };
}

/* ───────────────────────── suggestions ───────────────────────── */

const KIND_RANK = { backup: 0, move: 1, work: 2, cross: 3, relax: 4, structural: 5 };

/**
 * Ranked ways to resolve one coverage-gap issue. Every suggestion carries `patches`
 * (what applying it does) and `effect` (what simulating it did).
 */
export function suggestForGap(state, before, issue) {
  const { ctx, month, states, cov } = before.analysis;
  const duty = ctx.dutyById.get(issue.dutyId);
  if (!duty) return [];
  const out = [];
  const gapDates = issue.dates.filter((date) => cov[duty.id][month.index.get(date)]?.status === 'gap');
  if (!gapDates.length) return [];
  const scope = gapDates.map((d) => `${duty.id}|${d}`);
  const prim = ctx.primaryOf.get(duty.id) || [];
  const podOf = ctx.empById.get(prim[0])?.podId;
  const cap = state.cfg.settings.maxCoversPerDay;

  const coversOn = (empId, date) => state.roster.covers.filter((c) => c.empId === empId && c.date === date).length;
  const canCover = (empId, date) => {
    const i = month.index.get(date);
    const cell = states[empId]?.[i];
    if (!cell || cell.s !== 'W') return false;
    if (coversOn(empId, date) >= cap) return false;
    const own = cell.duties.map((id) => ctx.dutyById.get(id));
    const mine = state.roster.covers.filter((c) => c.empId === empId && c.date === date).map((c) => ctx.dutyById.get(c.dutyId));
    return shiftSpanHours([...own, ...mine, duty]) <= state.cfg.settings.maxShiftSpanHours;
  };
  const evaluate = (patches) => {
    const st = applyPatches(state, patches);
    return effectOf(before, validate(st.cfg, st.roster), scope);
  };

  /* 1 · bring in a cover (designated backup first, then cross-cover) */
  const backups = new Set(ctx.backupOf.get(duty.id) || []);
  const candidates = ctx.employees
    .filter((e) => !prim.includes(e.id))
    .map((e) => ({ e, dates: gapDates.filter((d) => canCover(e.id, d)) }))
    .filter((c) => c.dates.length)
    .map((c) => ({ ...c, isBackup: backups.has(c.e.id), samePod: c.e.podId === podOf, busy: states[c.e.id].filter((x) => x.s === 'W').length }))
    .sort((a, b) => Number(b.isBackup) - Number(a.isBackup) || b.dates.length - a.dates.length || Number(b.samePod) - Number(a.samePod) || a.busy - b.busy);
  let crossShown = 0;
  for (const c of candidates) {
    if (!c.isBackup && crossShown >= 4) continue;
    const patches = c.dates.map((date) => ({ type: 'cover', date, empId: c.e.id, dutyId: duty.id }));
    const effect = evaluate(patches);
    const podName = ctx.podById.get(c.e.podId)?.name;
    if (c.isBackup) {
      out.push({
        id: uid('s'),
        kind: 'backup',
        title: `Bring in ${c.e.name} as backup`,
        detail: `Designated backup · ${podName} pod · free on ${c.dates.length === gapDates.length ? 'all' : `${c.dates.length} of ${gapDates.length}`} gap day${gapDates.length > 1 ? 's' : ''}.`,
        patches,
        effect,
      });
    } else {
      crossShown++;
      out.push({
        id: uid('s'),
        kind: 'cross',
        title: `Cross-cover with ${c.e.name}`,
        detail: `Not a designated backup · ${podName} pod${c.samePod ? ' (same pod)' : ''} · working ${fmtRanges(c.dates)}. Counts for coverage but is flagged for review.`,
        patches,
        effect,
      });
    }
  }

  /* 2 · reshuffle weekly offs of assignees who are on WO on a gap day */
  for (const date of gapDates) {
    const i = month.index.get(date);
    for (const empId of prim) {
      if (states[empId][i].s !== 'WO') continue;
      const emp = ctx.empById.get(empId);
      const moves = [];
      for (let t = Math.max(0, i - 6); t <= Math.min(month.n - 1, i + 6); t++) {
        if (t === i || states[empId][t].s !== 'W') continue;
        const target = month.days[t].date;
        const patches = [{ type: 'moveWO', empId, from: date, to: target }];
        const effect = evaluate(patches);
        if (effect.resolved > 0 && effect.newBlocking === 0) moves.push({ target, patches, effect });
      }
      moves.sort((a, b) => Math.abs(month.index.get(a.target) - i) - Math.abs(month.index.get(b.target) - i));
      for (const m of moves.slice(0, 2)) {
        out.push({
          id: uid('s'),
          kind: 'move',
          title: `Move ${emp.name}'s weekly off to ${fmtDate(m.target)}`,
          detail: `Swap ${fmtDate(date)} (needed) for ${fmtDate(m.target)}. Re-validated: no new gaps or rule breaks.`,
          patches: m.patches,
          effect: m.effect,
        });
      }
      const patches = [{ type: 'pin', empId, date, value: 'W' }];
      const effect = evaluate(patches);
      if (effect.resolved > 0 && effect.newBlocking === 0) {
        out.push({
          id: uid('s'),
          kind: 'work',
          title: `Ask ${emp.name} to work ${fmtDate(date)}`,
          detail: 'Cancels the weekly off on that day; grant a comp-off afterwards.',
          patches,
          effect,
        });
      }
    }
  }

  /* 3 · last resort — negotiate the requirement down */
  const reducible = gapDates.filter((d) => cov[duty.id][month.index.get(d)].min > 0);
  if (reducible.length) {
    const patches = reducible.map((date) => {
      const c = cov[duty.id][month.index.get(date)];
      return { type: 'dateMin', dutyId: duty.id, date, min: Math.max(0, c.supply), note: 'Agreed reduced coverage' };
    });
    out.push({
      id: uid('s'),
      kind: 'relax',
      title: `Agree reduced coverage with the client for ${fmtRanges(reducible)}`,
      detail: `Lowers the minimum to what is actually available (${cov[duty.id][month.index.get(reducible[0])].supply}). Needs the client's sign-off.`,
      patches,
      effect: evaluate(patches),
    });
  }

  /* 4 · structural — nothing worked, so say what to add */
  if (!out.some((s) => s.effect.resolved > 0 && s.kind !== 'relax') && !backups.size) {
    out.push({
      id: uid('s'),
      kind: 'structural',
      title: `Add a designated backup for ${ctx.brandById.get(duty.brandId)?.name} · ${duty.process}`,
      detail: 'No backup is configured and nobody else is free. Assign a floater or pod lead as backup so future absences are absorbed automatically.',
      patches: [],
      effect: { resolved: 0, total: scope.length, createdGaps: 0, newBlocking: 0, newWarnings: 0 },
      action: { type: 'openAssign', dutyId: duty.id },
    });
  }

  for (const s of out) s.tone = s.effect.resolved === s.effect.total && s.effect.newBlocking === 0 ? 'clean' : s.effect.resolved > 0 ? 'partial' : 'none';
  const toneRank = { clean: 0, partial: 1, none: 2 };
  out.sort((a, b) => toneRank[a.tone] - toneRank[b.tone] || b.effect.resolved - a.effect.resolved || KIND_RANK[a.kind] - KIND_RANK[b.kind]);
  return out;
}

/* ───────────────────────── diff & repair ───────────────────────── */

/** What moved between two rosters, judged under the same configuration. */
export function diffRosters(cfg, a, b) {
  const month = getMonth(a.month, cfg.holidays);
  const ctx = analyse(cfg, a).ctx;
  const sa = deriveStates(ctx, a, month);
  const sb = deriveStates(ctx, b, month);
  const cells = [];
  for (const emp of ctx.employees) {
    for (const day of month.days) {
      const x = sa[emp.id][day.i].s;
      const y = sb[emp.id][day.i].s;
      if (x !== y) cells.push({ empId: emp.id, date: day.date, from: x, to: y });
    }
  }
  const key = (c) => `${c.date}|${c.empId}|${c.dutyId}`;
  const ka = new Set(a.covers.map(key));
  const kb = new Set(b.covers.map(key));
  const coversAdded = b.covers.filter((c) => !ka.has(key(c)));
  const coversRemoved = a.covers.filter((c) => !kb.has(key(c)));
  return { cells, coversAdded, coversRemoved, woMoves: cells.length, total: cells.length + coversAdded.length + coversRemoved.length };
}

/** People whose schedules are entangled with the given employees through shared duties. */
export function entangled(ctx, empIds) {
  const out = new Set(empIds);
  for (const id of empIds) {
    for (const d of [...(ctx.primaryDutiesOf.get(id) || []), ...(ctx.backupDutiesOf.get(id) || [])]) {
      for (const x of ctx.primaryOf.get(d.id) || []) out.add(x);
      for (const x of ctx.backupOf.get(d.id) || []) out.add(x);
    }
  }
  for (const e of ctx.employees) if (!(ctx.primaryDutiesOf.get(e.id) || []).length) out.add(e.id); // floaters & leads are always flexible
  return out;
}

/**
 * Minimal-disturbance repair. Tries three levels of intervention, least invasive first:
 *   0  re-match backup covers only (no weekly off moves)
 *   1  also let directly-affected colleagues move their weekly offs
 *   2  let everyone move (still penalised for deviating from the published plan)
 * and keeps the gentlest level that reaches the best achievable result.
 */
export function repairRoster(state, focusEmpIds = []) {
  const ctx = analyse(state.cfg, state.roster).ctx;
  const all = new Set(ctx.employees.map((e) => e.id));
  const near = entangled(ctx, focusEmpIds);
  const tiers = [
    { level: 0, freeze: all },
    { level: 1, freeze: new Set([...all].filter((id) => !near.has(id))) },
    { level: 2, freeze: new Set() },
  ];
  const results = tiers.map((t) => {
    const roster = generateRoster(state.cfg, state.roster.month, { strategy: state.roster.strategy || 'balanced', previous: state.roster, freeze: t.freeze, stability: 40 });
    const v = validate(state.cfg, roster);
    return { level: t.level, roster, v, blocking: v.summary.count.blocking, diff: diffRosters(state.cfg, state.roster, roster) };
  });
  const best = Math.min(...results.map((r) => r.blocking));
  return { ...results.find((r) => r.blocking === best), tried: results.map((r) => ({ level: r.level, blocking: r.blocking, changes: r.diff.total })) };
}

/* ───────────────────────── change preview ───────────────────────── */

export function patchesForChange(change) {
  if (change.kind === 'absence') {
    return [{ type: 'addLeave', leave: { empId: change.empId, from: change.from, to: change.to, type: change.leaveType || 'planned', note: change.note || '' } }];
  }
  if (change.kind === 'approve') return [{ type: 'approveLeave', id: change.leaveId }];
  if (change.kind === 'requirement') {
    return rangeDates(change.from, change.to).map((date) => ({ type: 'dateMin', dutyId: change.dutyId, date, min: change.min, note: change.note || 'Requirement change' }));
  }
  if (change.kind === 'availability') return [{ type: 'blockWeekday', empId: change.empId, weekday: change.weekday }];
  return [];
}

/**
 * Answer "what happens if…?" before anything is committed.
 * outcome: safe (nothing breaks) · absorbed (backup cover re-matched, no one's off-day moves)
 *          · repairable (some weekly offs shift) · unresolved (manager decision needed)
 */
export function previewChange(state, change) {
  const before = validate(state.cfg, state.roster);
  const patches = patchesForChange(change);
  const st2 = applyPatches(state, patches);
  const after = validate(st2.cfg, st2.roster);
  const gb = gapKeys(before);
  const ga = gapKeys(after);
  const newGapKeys = [...ga].filter((k) => !gb.has(k));
  const nb = nonGapBlocking(before);
  const newOther = after.issues.filter((i) => i.severity === 'blocking' && i.code !== 'COVERAGE_GAP' && !nb.has(i.id));

  const { ctx } = after.analysis;
  const focus = change.kind === 'absence' || change.kind === 'availability' ? [change.empId] : change.kind === 'approve' ? [state.cfg.leaves.find((l) => l.id === change.leaveId)?.empId].filter(Boolean) : (ctx.primaryOf.get(change.dutyId) || []);
  const byDuty = new Map();
  for (const k of newGapKeys) {
    const [dutyId, date] = k.split('|');
    if (!byDuty.has(dutyId)) byDuty.set(dutyId, []);
    byDuty.get(dutyId).push(date);
  }
  const groups = [...byDuty.entries()].map(([dutyId, dates]) => {
    const duty = ctx.dutyById.get(dutyId);
    return { dutyId, brandId: duty.brandId, brand: ctx.brandById.get(duty.brandId)?.name, process: duty.process, dates: dates.sort() };
  });
  const brands = new Set(groups.map((g) => g.brandId));

  let outcome = 'safe';
  let repair = null;
  if (newGapKeys.length || newOther.length) {
    repair = repairRoster(st2, focus);
    const baseline = before.summary.count.blocking;
    if (repair.blocking <= baseline) outcome = repair.diff.woMoves === 0 ? 'absorbed' : 'repairable';
    else outcome = 'unresolved';
  }
  return { before, after, patches, state: st2, newGapKeys, newOther, groups, brandCount: brands.size, outcome, repair, focus };
}

export { woSetOf, addDays };
