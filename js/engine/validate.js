// Independent validator.
//
// It never looks at how a roster was produced — only at the stored inputs and the
// derived grid — so it also guards manual edits, imported data and generator bugs.
//
// Every issue carries:
//   kind      'mandatory' (a client or labour rule) | 'preference' (a soft wish) | 'note'
//   severity  'blocking' (must be fixed or consciously overridden before publishing)
//             'warning'  (should be reviewed) | 'info'
//   headline / detail / why  — plain-language text for the manager, not just a code.

import { analyse, shiftSpanHours, woSetOf, sundayForced } from './model.js';
import { fmtDate, fmtRanges, WEEKDAYS } from './dates.js';

const STATE_REASON = { LV: 'on leave', CO: 'on comp-off', UA: 'unavailable', WO: 'on weekly off', PH: 'on public holiday', CL: 'off (brand closed)' };

function runs(days) {
  // days: sorted array of indexes -> [[start,end], ...] of consecutive indexes
  const out = [];
  let s = null;
  let p = null;
  for (const d of days) {
    if (s === null) s = p = d;
    else if (d === p + 1) p = d;
    else {
      out.push([s, p]);
      s = p = d;
    }
  }
  if (s !== null) out.push([s, p]);
  return out;
}

const dutyLabel = (ctx, duty) => `${ctx.brandById.get(duty.brandId)?.name ?? '?'} · ${duty.process}`;

export function validate(cfg, roster, analysis) {
  const A = analysis || analyse(cfg, roster);
  const { ctx, month, states, cov } = A;
  const issues = [];
  const push = (i) => issues.push({ kind: 'mandatory', affects: [], emps: [], dates: [], ...i });

  /* ── structural: duty with nobody assigned ── */
  const unassigned = new Set();
  for (const duty of ctx.activeDuties) {
    const opDays = cov[duty.id].filter((c) => c.op && c.min > 0).length;
    if (opDays && !(ctx.primaryOf.get(duty.id) || []).length) {
      unassigned.add(duty.id);
      push({
        id: `NO_PRIMARY:${duty.id}`,
        code: 'NO_PRIMARY',
        severity: 'blocking',
        dutyId: duty.id,
        brandId: duty.brandId,
        headline: `${dutyLabel(ctx, duty)} has nobody assigned`,
        detail: `This process runs on ${opDays} day${opDays > 1 ? 's' : ''} this month but no employee is assigned to it.`,
        why: 'A process with no owner cannot be covered on any day. Assign at least one primary employee.',
      });
    }
  }

  /* ── coverage gaps (the core check) ── */
  for (const duty of ctx.activeDuties) {
    if (unassigned.has(duty.id)) continue;
    const gapIdx = [];
    cov[duty.id].forEach((c, i) => c.status === 'gap' && gapIdx.push(i));
    for (const [a, b] of runs(gapIdx)) {
      const idxs = [];
      for (let i = a; i <= b; i++) idxs.push(i);
      const dates = idxs.map((i) => month.days[i].date);
      const prim = ctx.primaryOf.get(duty.id) || [];
      const causes = new Map(); // empId -> Set(reason)
      let worst = 0;
      for (const i of idxs) {
        const c = cov[duty.id][i];
        worst = Math.max(worst, c.min - c.supply);
        for (const o of c.off) {
          if (!causes.has(o.empId)) causes.set(o.empId, new Set());
          causes.get(o.empId).add(o.s);
        }
      }
      const names = [...causes.entries()].map(([id, set]) => `${ctx.empById.get(id)?.name} (${[...set].map((s) => STATE_REASON[s] || s).join(', ')})`);
      const sole = prim.length === 1;
      const allAbsent = [...causes.values()].every((s) => [...s].every((x) => x === 'LV' || x === 'CO' || x === 'UA'));
      const hasWO = [...causes.values()].some((s) => s.has('WO'));
      const minNeeded = Math.max(...idxs.map((i) => cov[duty.id][i].min));
      const structural = prim.length < minNeeded;
      let cause;
      if (structural) cause = 'understaffed';
      else if (hasWO && !allAbsent) cause = 'weekly-off';
      else cause = 'absence';
      const backups = ctx.backupOf.get(duty.id) || [];
      let why;
      if (cause === 'understaffed') why = `${prim.length} employee(s) are assigned but ${minNeeded} must be working. Even with nobody off, this requirement cannot be met.`;
      else if (cause === 'weekly-off') why = `${sole ? 'The only assignee' : 'Assignees'} must take a weekly off and no one else is available to cover. ${backups.length ? 'The backups are also unavailable or at their cover limit.' : 'No backup resource is configured for this process.'}`;
      else why = `${sole ? 'The only assignee is' : 'Assigned employees are'} unavailable and ${backups.length ? 'no backup could be matched' : 'no backup resource is configured'}.`;
      push({
        id: `GAP:${duty.id}:${dates[0]}`,
        code: 'COVERAGE_GAP',
        cause,
        severity: 'blocking',
        dutyId: duty.id,
        brandId: duty.brandId,
        emps: [...causes.keys()],
        dates,
        deficit: worst,
        headline: `${dutyLabel(ctx, duty)} is uncovered on ${fmtRanges(dates)}`,
        detail: `${worst} more ${worst > 1 ? 'people are' : 'person is'} needed per day. ${names.length ? names.join('; ') + '.' : ''}`.trim(),
        why,
      });
    }
  }

  /* ── cover validity ── */
  const perDayCovers = new Map();
  for (const c of roster.covers) {
    const i = month.index.get(c.date);
    const emp = ctx.empById.get(c.empId);
    const duty = ctx.dutyById.get(c.dutyId);
    if (i == null || !emp || !duty) continue;
    const cell = states[c.empId]?.[i];
    const key = `${c.empId}|${i}`;
    perDayCovers.set(key, (perDayCovers.get(key) || 0) + 1);
    if (!cell || cell.s !== 'W') {
      push({
        id: `COVER_INVALID:${c.id}`,
        code: 'COVER_INVALID',
        severity: 'blocking',
        dutyId: duty.id,
        brandId: duty.brandId,
        emps: [emp.id],
        dates: [c.date],
        headline: `${emp.name} is set to cover ${dutyLabel(ctx, duty)} on ${fmtDate(c.date)} but is not working`,
        detail: `${emp.name} is ${STATE_REASON[cell?.s] || 'unavailable'} that day, so the cover does not count towards coverage.`,
        why: 'A cover only counts when the person is actually working. Reassign the cover or change their schedule.',
      });
    } else if (!(ctx.backupOf.get(duty.id) || []).includes(emp.id)) {
      push({
        id: `COVER_UNTRAINED:${c.id}`,
        code: 'COVER_UNTRAINED',
        severity: 'warning',
        dutyId: duty.id,
        brandId: duty.brandId,
        emps: [emp.id],
        dates: [c.date],
        headline: `${emp.name} covers ${dutyLabel(ctx, duty)} on ${fmtDate(c.date)} without being a designated backup`,
        detail: 'This is a manual cross-cover. It counts towards coverage but the person has no backup assignment for this process.',
        why: 'Untrained cover can hurt client quality. Add a backup assignment if this will recur.',
      });
    }
  }
  for (const [key, count] of perDayCovers) {
    if (count > cfg.settings.maxCoversPerDay) {
      const [empId, i] = key.split('|');
      push({
        id: `COVER_OVERLOAD:${key}`,
        code: 'COVER_OVERLOAD',
        severity: 'warning',
        emps: [empId],
        dates: [month.days[+i].date],
        headline: `${ctx.empById.get(empId)?.name} is covering ${count} extra duties on ${fmtDate(month.days[+i].date)}`,
        detail: `The configured limit is ${cfg.settings.maxCoversPerDay} extra duties per day.`,
        why: 'Overloading a backup risks quality on their own work.',
      });
    }
  }

  /* ── employee-level mandatory rules ── */
  for (const emp of ctx.employees) {
    const row = states[emp.id];
    const k = Math.max(0, emp.weeklyOffs ?? 1);

    // run of working days
    const workIdx = [];
    row.forEach((c, i) => c.s === 'W' && workIdx.push(i));
    for (const [a, b] of runs(workIdx)) {
      const len = b - a + 1;
      if (len > cfg.settings.maxConsecutive) {
        const dates = [];
        for (let i = a; i <= b; i++) dates.push(month.days[i].date);
        push({
          id: `MAX_RUN:${emp.id}:${dates[0]}`,
          code: 'MAX_CONSECUTIVE',
          severity: 'blocking',
          emps: [emp.id],
          dates,
          headline: `${emp.name} works ${len} days in a row (${fmtRanges(dates)})`,
          detail: `The limit is ${cfg.settings.maxConsecutive} consecutive working days.`,
          why: 'A rest day is mandatory. Usually caused by a manual pin or a leave that shifted the pattern.',
        });
      }
    }

    // weekly rest quota (any non-working day counts: WO, closed day, holiday, leave)
    for (const w of month.weeks) {
      const need = w.len === 7 ? k : Math.floor((w.len * k) / 7);
      if (!need) continue;
      let rest = 0;
      for (let i = w.start; i <= w.end; i++) if (row[i].s !== 'W') rest++;
      if (rest < need) {
        const dates = [];
        for (let i = w.start; i <= w.end; i++) dates.push(month.days[i].date);
        push({
          id: `WEEKLY_OFF:${emp.id}:${w.idx}`,
          code: 'WEEKLY_OFF_MISSING',
          severity: 'blocking',
          emps: [emp.id],
          dates,
          headline: `${emp.name} has no weekly off in the week of ${fmtDate(dates[0], { noWeekday: true })}`,
          detail: `${need} rest day${need > 1 ? 's are' : ' is'} required per week; this week has ${rest}.`,
          why: 'Coverage requirements and weekly-off rules are in direct conflict this week. Add backup capacity or decide which rule yields.',
        });
      }
    }

    // incompatible shifts: span of all duties worked in one day
    for (const day of month.days) {
      const cell = row[day.i];
      if (cell.s !== 'W') continue;
      const duties = cell.duties.map((id) => ctx.dutyById.get(id));
      for (const c of roster.covers) if (c.empId === emp.id && c.date === day.date) duties.push(ctx.dutyById.get(c.dutyId));
      if (duties.length < 2) continue;
      const span = shiftSpanHours(duties.filter(Boolean));
      if (span > cfg.settings.maxShiftSpanHours) {
        push({
          id: `SHIFT:${emp.id}:${day.date}`,
          code: 'SHIFT_CONFLICT',
          severity: 'blocking',
          emps: [emp.id],
          dates: [day.date],
          headline: `${emp.name} has incompatible shifts on ${fmtDate(day.date)}`,
          detail: `Their duties that day span ${span.toFixed(1)}h, above the ${cfg.settings.maxShiftSpanHours}h limit.`,
          why: 'One person cannot physically work these windows on the same day. Move one process to another employee.',
        });
      }
    }
  }

  // collapse repeated SHIFT conflicts for the same employee into one issue
  const shiftBy = new Map();
  for (let i = issues.length - 1; i >= 0; i--) {
    const it = issues[i];
    if (it.code !== 'SHIFT_CONFLICT') continue;
    const k = it.emps[0];
    if (!shiftBy.has(k)) shiftBy.set(k, it);
    else {
      shiftBy.get(k).dates.push(...it.dates);
      issues.splice(i, 1);
    }
  }
  for (const it of shiftBy.values()) {
    it.dates.sort();
    if (it.dates.length > 1) it.headline = `${ctx.empById.get(it.emps[0]).name} has incompatible shifts on ${it.dates.length} days`;
    it.id = `SHIFT:${it.emps[0]}`;
  }

  /* ── resource allocation ── */
  for (const emp of ctx.employees) {
    const total = cfg.assignments.filter((a) => a.empId === emp.id && a.role !== 'backup').reduce((s, a) => s + (a.allocation || 0), 0);
    if (total > 100) {
      push({
        id: `OVERALLOC:${emp.id}`,
        code: 'OVER_ALLOCATION',
        severity: 'warning',
        emps: [emp.id],
        headline: `${emp.name} is allocated ${total}% across their assignments`,
        detail: 'Primary allocations add up to more than 100% of one person.',
        why: 'Allocation is the planned split of attention across brands. Above 100% the work cannot all be delivered.',
      });
    }
  }

  /* ── backup-reliant days (visible, not alarming) ── */
  {
    const items = [];
    let total = 0;
    for (const duty of ctx.activeDuties) {
      const idxs = [];
      cov[duty.id].forEach((c, i) => c.status === 'covered' && idxs.push(i));
      if (!idxs.length) continue;
      const dates = idxs.map((i) => month.days[i].date);
      total += dates.length;
      items.push({ dutyId: duty.id, brandId: duty.brandId, text: `${dutyLabel(ctx, duty)} — ${fmtRanges(dates)}`, dates });
    }
    if (items.length) {
      push({
        id: 'BACKUP_RELIANT',
        code: 'BACKUP_RELIANT',
        kind: 'note',
        severity: 'info',
        items,
        dates: items.flatMap((i) => i.dates),
        headline: `${items.length} process${items.length > 1 ? 'es rely' : ' relies'} on backup cover (${total} duty-days)`,
        detail: 'Requirement is met only because a designated backup steps in on these days.',
        why: 'If a backup is unavailable these days become gaps. Review backup depth for the busiest brands.',
      });
    }
  }

  /* ── preferences (soft) ── */
  {
    const items = [];
    let honoured = 0;
    let total = 0;
    for (const emp of ctx.employees) {
      const pref = emp.prefOffWeekdays || [];
      if (!pref.length) continue;
      const wos = [...woSetOf(roster, emp.id)].filter((d) => states[emp.id][month.index.get(d)]?.s === 'WO');
      if (!wos.length) continue;
      const miss = wos.filter((d) => !pref.includes(month.days[month.index.get(d)].wd));
      honoured += wos.length - miss.length;
      total += wos.length;
      if (miss.length) {
        items.push({ empId: emp.id, text: `${emp.name}: ${miss.length} of ${wos.length} outside preferred ${pref.map((w) => WEEKDAYS[w]).join('/')} (${fmtRanges(miss)})`, dates: miss });
      }
    }
    if (items.length) {
      push({
        id: 'PREFERENCE_MISSED',
        code: 'PREFERENCE_MISSED',
        kind: 'preference',
        severity: 'info',
        items,
        emps: items.map((i) => i.empId),
        dates: items.flatMap((i) => i.dates),
        headline: `${honoured} of ${total} weekly offs honour a preferred day · ${items.length} employee${items.length > 1 ? 's' : ''} missed some`,
        detail: 'Preferences are soft. Where a preferred day would have left a brand short, client coverage took priority.',
        why: 'Try the “Preference-first” strategy to see what it costs in buffer.',
      });
    }
  }

  // fairness: Sunday offs among the people who are actually rostered on Sundays
  const sun = ctx.employees
    .filter((emp) => ctx.primaryDutiesOf.get(emp.id).length && !sundayForced(ctx, emp.id))
    .map((emp) => {
      const row = states[emp.id];
      const sundays = month.days.filter((d) => d.isSun);
      const works = sundays.some((d) => row[d.i].s === 'W' || row[d.i].s === 'WO');
      const offs = sundays.filter((d) => row[d.i].s === 'WO').length;
      return { emp, works, offs };
    })
    .filter((x) => x.works);
  if (sun.length > 3) {
    const max = Math.max(...sun.map((x) => x.offs));
    const min = Math.min(...sun.map((x) => x.offs));
    if (max - min > cfg.settings.weekendFairnessTolerance + 1) {
      push({
        id: 'FAIRNESS',
        code: 'WEEKEND_FAIRNESS',
        kind: 'preference',
        severity: 'info',
        emps: sun.filter((x) => x.offs === max || x.offs === min).map((x) => x.emp.id),
        headline: `Sunday offs are unevenly shared (${min}–${max} per person)`,
        detail: `Among ${sun.length} people with a free choice of off-day, some get ${max} Sundays off while others get ${min}.`,
        why: 'Try the “Fair rotation” strategy when regenerating — it rotates each person’s off-day so Sundays are shared out.',
      });
    }
  }

  /* ── holiday work → comp-off credit ── */
  {
    const items = [];
    for (const emp of ctx.employees) {
      const hw = month.days.filter((d) => states[emp.id][d.i].hw).map((d) => d.date);
      if (hw.length) items.push({ empId: emp.id, text: `${emp.name} — ${fmtRanges(hw)}`, dates: hw });
    }
    if (items.length) {
      push({
        id: 'HOLIDAY_WORKED',
        code: 'HOLIDAY_WORKED',
        kind: 'note',
        severity: 'info',
        items,
        emps: items.map((i) => i.empId),
        dates: items.flatMap((i) => i.dates),
        headline: `${items.length} employee${items.length > 1 ? 's work' : ' works'} public holidays · comp-offs due`,
        detail: 'Their brands operate on public holidays. Each holiday worked earns a comp-off.',
        why: 'Schedule the comp-offs in the following weeks (Leaves → Comp-off) so the balance does not build up.',
      });
    }
  }

  const rank = { blocking: 0, warning: 1, info: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.dates[0] || '').localeCompare(b.dates[0] || '') || a.id.localeCompare(b.id));
  const summary = summarise(issues, cov, month);
  return { issues, summary, analysis: A };
}

export function summarise(issues, cov, month) {
  const count = { blocking: 0, warning: 0, info: 0 };
  for (const i of issues) count[i.severity]++;
  let opDays = 0;
  let gapDays = 0;
  let coveredDays = 0;
  let exact = 0;
  for (const row of Object.values(cov)) {
    for (const c of row) {
      if (!c.op || c.min === 0) continue;
      opDays++;
      if (c.status === 'gap') gapDays++;
      else if (c.status === 'covered') coveredDays++;
      else if (c.status === 'exact') exact++;
    }
  }
  return {
    count,
    opDays,
    gapDays,
    coveredDays,
    exactDays: exact,
    coveragePct: opDays ? ((opDays - gapDays) / opDays) * 100 : 100,
    publishable: count.blocking === 0,
  };
}
