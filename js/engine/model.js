import { buildMonth } from './dates.js';

// Core domain model + derivation.
//
// Design principle: the manager's *inputs* (team, duties, assignments, leaves, pinned
// edits) are stored. The roster grid and every coverage number are *derived* from them
// on demand. That means a new leave or a changed brand requirement is reflected in
// coverage and conflicts instantly, with no stale roster to reconcile.
//
// Vocabulary
//   Duty        = one process of one brand (e.g. "Lumen Skincare · Customer Support").
//                 This is the unit that has an operating calendar and a coverage need.
//   Assignment  = employee ↔ duty, role "primary" (counts toward coverage) or "backup"
//                 (can be called in to cover a gap), with an allocation %.
//   Cell state  = what one employee is doing on one day:
//                 W work · WO weekly off · PH public holiday (not required)
//                 LV leave · CO comp-off · CL brand closed · UA personally unavailable

export const CALENDARS = {
  ALL365: { label: '365 days · incl. Sundays & holidays', short: '365', weekdays: [1, 1, 1, 1, 1, 1, 1], holidays: 'work' },
  DAILY_EX_PH: { label: 'Daily · public holidays off', short: 'Daily ex-PH', weekdays: [1, 1, 1, 1, 1, 1, 1], holidays: 'off' },
  MON_SAT_EX_PH: { label: 'Mon–Sat · Sundays & holidays off', short: 'Mon–Sat', weekdays: [1, 1, 1, 1, 1, 1, 0], holidays: 'off' },
  MON_FRI_EX_PH: { label: 'Mon–Fri · weekends & holidays off', short: 'Mon–Fri', weekdays: [1, 1, 1, 1, 1, 0, 0], holidays: 'off' },
};

export function calendarPresetOf(cal) {
  for (const [key, c] of Object.entries(CALENDARS)) {
    if (c.holidays === cal.holidays && c.weekdays.every((v, i) => !!v === !!cal.weekdays[i])) return key;
  }
  return 'CUSTOM';
}

export const STATE_META = {
  W: { label: 'Working', short: '', work: true },
  WO: { label: 'Weekly off', short: 'WO' },
  PH: { label: 'Public holiday', short: 'PH' },
  LV: { label: 'Leave', short: 'LV' },
  CO: { label: 'Comp-off', short: 'CO' },
  CL: { label: 'Brand closed', short: '' },
  UA: { label: 'Unavailable', short: 'UA' },
};

export const DEFAULT_SETTINGS = {
  maxConsecutive: 6, // longest run of working days before a rest day is mandatory
  maxCoversPerDay: 2, // how many extra duties a backup may absorb in one day
  maxShiftSpanHours: 12, // earliest start → latest end across one employee's duties in a day
  weekendFairnessTolerance: 1, // allowed gap between most/least weekend offs before flagging
};

const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export function shiftWindow(shift) {
  if (!shift) return null;
  const s = toMin(shift.start);
  let e = toMin(shift.end);
  if (e <= s) e += 24 * 60; // overnight
  return [s, e];
}
export function shiftSpanHours(duties) {
  const wins = duties.map((d) => shiftWindow(d.shift)).filter(Boolean);
  if (wins.length < 2) return wins.length ? (wins[0][1] - wins[0][0]) / 60 : 0;
  const lo = Math.min(...wins.map((w) => w[0]));
  const hi = Math.max(...wins.map((w) => w[1]));
  return (hi - lo) / 60;
}

/* ───────────────────────── context (indexes over the config) ───────────────────────── */

export function buildContext(cfg) {
  const employees = cfg.employees.filter((e) => e.active !== false);
  const empById = new Map(cfg.employees.map((e) => [e.id, e]));
  const dutyById = new Map(cfg.duties.map((d) => [d.id, d]));
  const brandById = new Map(cfg.brands.map((b) => [b.id, b]));
  const podById = new Map(cfg.pods.map((p) => [p.id, p]));
  const activeEmp = new Set(employees.map((e) => e.id));

  const primaryDutiesOf = new Map(); // empId -> [duty]
  const backupDutiesOf = new Map();
  const primaryOf = new Map(); // dutyId -> [empId]
  const backupOf = new Map();
  const assignOf = new Map(); // `${emp}|${duty}` -> assignment
  for (const e of employees) {
    primaryDutiesOf.set(e.id, []);
    backupDutiesOf.set(e.id, []);
  }
  for (const d of cfg.duties) {
    primaryOf.set(d.id, []);
    backupOf.set(d.id, []);
  }
  for (const a of cfg.assignments) {
    const duty = dutyById.get(a.dutyId);
    if (!duty || !activeEmp.has(a.empId)) continue;
    assignOf.set(`${a.empId}|${a.dutyId}`, a);
    if (duty.active === false) continue;
    if (a.role === 'backup') {
      backupDutiesOf.get(a.empId).push(duty);
      backupOf.get(duty.id).push(a.empId);
    } else {
      primaryDutiesOf.get(a.empId).push(duty);
      primaryOf.get(duty.id).push(a.empId);
    }
  }

  const leavesByEmp = new Map();
  for (const l of cfg.leaves) {
    if (l.status !== 'approved') continue;
    if (!leavesByEmp.has(l.empId)) leavesByEmp.set(l.empId, []);
    leavesByEmp.get(l.empId).push(l);
  }

  return {
    cfg,
    employees,
    empById,
    dutyById,
    brandById,
    podById,
    primaryDutiesOf,
    backupDutiesOf,
    primaryOf,
    backupOf,
    assignOf,
    leavesByEmp,
    activeDuties: cfg.duties.filter((d) => d.active !== false && brandById.get(d.brandId)?.active !== false),
  };
}

/**
 * Is this person's weekly-off day effectively forced to be Sunday? True when they are the
 * sole, un-backed-up owner of a process that is closed on Sundays but also run another
 * process that operates on Sundays: Sunday is then the only day coverage allows them off.
 * Used so fairness measures do not blame the roster for a structural constraint.
 */
export function sundayForced(ctx, empId) {
  const prim = ctx.primaryDutiesOf.get(empId) || [];
  if (!prim.some((d) => d.weekdays[6])) return false;
  return prim.some((d) => !d.weekdays[6] && (ctx.primaryOf.get(d.id) || []).length === 1 && !(ctx.backupOf.get(d.id) || []).length);
}

/* ───────────────────────── duty calendar ───────────────────────── */

export function dateOverride(duty, date) {
  return (duty.dateOverrides || []).find((o) => o.date === date) || null;
}

/** Does this duty need to be run on this day? */
export function dutyOperates(duty, day) {
  if (duty.active === false) return false;
  const o = dateOverride(duty, day.date);
  if (o) return o.min > 0;
  if (!duty.weekdays[day.wd]) return false;
  if (day.holiday && duty.holidays === 'off') return false;
  return true;
}

/** Minimum number of people that must be working this duty on this day. */
export function dutyMin(duty, day) {
  const o = dateOverride(duty, day.date);
  if (o) return o.min;
  if (!dutyOperates(duty, day)) return 0;
  const w = duty.weekdayMin && duty.weekdayMin[day.wd];
  return w != null ? w : duty.minStaff;
}

/* ───────────────────────── roster helpers ───────────────────────── */

export function emptyRoster(month) {
  return { month, status: 'draft', wo: {}, pins: {}, covers: [], generatedAt: null, strategy: null, publishedAt: null, publishedBy: null, publishSnapshot: null, overrideNote: null };
}

export function cloneRoster(r) {
  return JSON.parse(JSON.stringify(r));
}

/** Final weekly-off dates for an employee = generated ∪ pinned-WO − pinned-W. */
export function woSetOf(roster, empId) {
  const set = new Set(roster.wo[empId] || []);
  const pins = roster.pins[empId] || {};
  for (const [date, v] of Object.entries(pins)) {
    if (v === 'WO') set.add(date);
    else set.delete(date);
  }
  return set;
}

/* ───────────────────────── derivation ───────────────────────── */

/**
 * Base availability for an employee: everything that is determined by *rules* and
 * *approved absences*, before any weekly off is chosen. The generator optimises weekly
 * offs on top of this; the validator re-checks the final result.
 */
export function baseStateFor(ctx, emp, day) {
  const leaves = ctx.leavesByEmp.get(emp.id);
  if (leaves) {
    for (const l of leaves) {
      if (day.date >= l.from && day.date <= l.to) return { s: l.type === 'compoff' ? 'CO' : 'LV', leave: l };
    }
  }
  if ((emp.blockedWeekdays || []).includes(day.wd)) return { s: 'UA' };
  const prim = ctx.primaryDutiesOf.get(emp.id);
  if (!prim.length) {
    // Leads / floaters with no primary duty follow their own work pattern.
    const wp = CALENDARS[emp.workPattern || 'DAILY_EX_PH'] || CALENDARS.DAILY_EX_PH;
    const open = wp.weekdays[day.wd] && !(day.holiday && wp.holidays === 'off');
    return open ? { s: 'W', duties: [] } : { s: day.holiday ? 'PH' : 'CL' };
  }
  const ops = prim.filter((d) => dutyOperates(d, day));
  if (!ops.length) return { s: day.holiday ? 'PH' : 'CL' };
  return { s: 'W', duties: ops.map((d) => d.id) };
}

/**
 * Derive every employee's state for every day of the month.
 * states[empId][dayIdx] = { s, hw, duties, pin, leave }
 */
export function deriveStates(ctx, roster, month) {
  const states = {};
  for (const emp of ctx.employees) {
    const wo = woSetOf(roster, emp.id);
    const pins = roster.pins[emp.id] || {};
    const row = new Array(month.n);
    for (const day of month.days) {
      const base = baseStateFor(ctx, emp, day);
      const cell = { s: base.s, duties: base.duties || [], hw: false, pin: pins[day.date] || null, leave: base.leave || null };
      if (base.s === 'W') {
        if (wo.has(day.date)) cell.s = 'WO';
        else if (day.holiday) cell.hw = true;
      }
      row[day.i] = cell;
    }
    states[emp.id] = row;
  }
  return states;
}

/**
 * Coverage ledger: for every duty and day, who is working, who is off and why, and
 * whether the minimum is met.
 * cov[dutyId][dayIdx] = { op, min, supply, slack, working, off, covers, status }
 * status: closed | gap | covered (met only thanks to a backup) | exact | surplus
 */
export function deriveCoverage(ctx, roster, month, states) {
  const cov = {};
  const coversBy = new Map();
  for (const c of roster.covers) {
    const k = `${c.dutyId}|${c.date}`;
    if (!coversBy.has(k)) coversBy.set(k, []);
    coversBy.get(k).push(c);
  }
  for (const duty of ctx.activeDuties) {
    const row = new Array(month.n);
    const prim = ctx.primaryOf.get(duty.id) || [];
    for (const day of month.days) {
      const op = dutyOperates(duty, day);
      if (!op) {
        row[day.i] = { op: false, min: 0, supply: 0, slack: 0, working: [], off: [], covers: [], status: 'closed' };
        continue;
      }
      const min = dutyMin(duty, day);
      const working = [];
      const off = [];
      for (const id of prim) {
        const cell = states[id]?.[day.i];
        if (!cell) continue;
        if (cell.s === 'W') working.push(id);
        else off.push({ empId: id, s: cell.s });
      }
      const covers = [];
      for (const c of coversBy.get(`${duty.id}|${day.date}`) || []) {
        const cell = states[c.empId]?.[day.i];
        if (cell && cell.s === 'W' && !prim.includes(c.empId)) covers.push(c.empId);
      }
      const supply = working.length + covers.length;
      const slack = supply - min;
      let status;
      if (slack < 0) status = 'gap';
      else if (working.length < min) status = 'covered';
      else status = slack > 0 ? 'surplus' : 'exact';
      row[day.i] = { op: true, min, supply, slack, working, off, covers, status };
    }
    cov[duty.id] = row;
  }
  return cov;
}

/** Everything the UI and validator need, computed once per (config, roster, month). */
export function analyse(cfg, roster, holidays = cfg.holidays) {
  const month = buildMonthCached(roster.month, holidays);
  const ctx = buildContext(cfg);
  const states = deriveStates(ctx, roster, month);
  const cov = deriveCoverage(ctx, roster, month, states);
  return { ctx, month, states, cov };
}

const monthCache = new Map();
function buildMonthCached(key, holidays) {
  const sig = key + '|' + holidays.map((h) => h.date).join(',');
  let m = monthCache.get(sig);
  if (!m) {
    m = buildMonth(key, holidays);
    monthCache.set(sig, m);
    if (monthCache.size > 40) monthCache.delete(monthCache.keys().next().value);
  }
  return m;
}
export { buildMonthCached as getMonth };
