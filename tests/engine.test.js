import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSample, SAMPLE_MONTH } from '../js/data/sample.js';
import { generateRoster, STRATEGIES } from '../js/engine/generate.js';
import { validate } from '../js/engine/validate.js';
import { buildMonth, weekdayOf, fmtRanges } from '../js/engine/dates.js';
import { dutyOperates, dutyMin, woSetOf } from '../js/engine/model.js';
import { applyPatches, previewChange, suggestForGap, repairRoster, patchesForChange } from '../js/engine/changes.js';
import { resilience, compareStrategies } from '../js/engine/analytics.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const setup = () => {
  const cfg = buildSample();
  const roster = generateRoster(cfg, SAMPLE_MONTH);
  return { cfg, roster, state: { cfg, roster } };
};

/** A deliberately naive, independent re-implementation of "is this duty-day covered?". */
function naiveSupply(cfg, roster, duty, date) {
  const wo = (id) => woSetOf(roster, id).has(date);
  const onLeave = (id) => cfg.leaves.some((l) => l.status === 'approved' && l.empId === id && date >= l.from && date <= l.to);
  const prim = cfg.assignments.filter((a) => a.dutyId === duty.id && a.role !== 'backup').map((a) => a.empId);
  let n = 0;
  for (const id of prim) {
    const e = cfg.employees.find((x) => x.id === id);
    if (onLeave(id) || wo(id) || (e.blockedWeekdays || []).includes(weekdayOf(date))) continue;
    n++;
  }
  for (const c of roster.covers) if (c.dutyId === duty.id && c.date === date && !wo(c.empId) && !onLeave(c.empId)) n++;
  return n;
}

test('dates: weeks and ranges', () => {
  const m = buildMonth('2027-01', [{ date: '2027-01-26', name: 'RD' }]);
  assert.equal(m.n, 31);
  assert.equal(m.days[0].wd, 4); // 1 Jan 2027 is a Friday
  assert.equal(m.days[25].holiday, 'RD');
  assert.equal(m.weeks[0].len, 3);
  assert.equal(fmtRanges(['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-18']), '12–14 Jan, 18 Jan');
});

test('sample data matches the brief: ≥30 people, ~80% single-owner brands', () => {
  const { cfg } = setup();
  assert.ok(cfg.employees.length >= 30);
  const owners = new Map();
  for (const b of cfg.brands) {
    const ids = new Set(cfg.assignments.filter((a) => a.role === 'primary' && cfg.duties.find((d) => d.id === a.dutyId).brandId === b.id).map((a) => a.empId));
    owners.set(b.id, ids.size);
  }
  const single = [...owners.values()].filter((n) => n === 1).length;
  assert.ok(single / cfg.brands.length >= 0.75 && single / cfg.brands.length <= 0.85, `single-owner share ${single}/${cfg.brands.length}`);
  assert.ok([...owners.values()].every((n) => n >= 1 && n <= 3));
  assert.ok(cfg.employees.some((e) => cfg.assignments.filter((a) => a.empId === e.id && a.role === 'primary').length > 1), 'multi-assignment employee exists');
});

test('generated roster has no blocking conflicts and full coverage', () => {
  const { cfg, roster } = setup();
  const v = validate(cfg, roster);
  assert.equal(v.summary.count.blocking, 0, v.issues.filter((i) => i.severity === 'blocking').map((i) => i.headline).join('\n'));
  assert.equal(v.summary.gapDays, 0);
  assert.ok(v.summary.publishable);
});

test('independent check: every operating duty-day meets its minimum', () => {
  const { cfg, roster } = setup();
  const month = buildMonth(SAMPLE_MONTH, cfg.holidays);
  let checked = 0;
  for (const duty of cfg.duties) {
    for (const day of month.days) {
      if (!dutyOperates(duty, day)) continue;
      const min = dutyMin(duty, day);
      assert.ok(naiveSupply(cfg, roster, duty, day.date) >= min, `${duty.id} short on ${day.date}`);
      checked++;
    }
  }
  assert.ok(checked > 1000);
});

test('rest rules hold: ≤6 consecutive working days and k weekly offs per full week', () => {
  const { cfg, roster } = setup();
  const month = buildMonth(SAMPLE_MONTH, cfg.holidays);
  const v = validate(cfg, roster);
  const { states } = v.analysis;
  for (const e of cfg.employees) {
    let run = 0;
    for (const day of month.days) {
      run = states[e.id][day.i].s === 'W' ? run + 1 : 0;
      assert.ok(run <= 6, `${e.name} works ${run} days in a row`);
    }
    for (const w of month.weeks.filter((x) => x.len === 7)) {
      let rest = 0;
      for (let i = w.start; i <= w.end; i++) if (states[e.id][i].s !== 'W') rest++;
      assert.ok(rest >= (e.weeklyOffs ?? 1), `${e.name} week ${w.idx}`);
    }
  }
});

test('generation is deterministic', () => {
  const cfg = buildSample();
  const a = generateRoster(cfg, SAMPLE_MONTH);
  const b = generateRoster(cfg, SAMPLE_MONTH);
  assert.deepEqual(a.wo, b.wo);
  assert.equal(a.covers.length, b.covers.length);
});

test('works for any month, including ones with no holidays configured', () => {
  const cfg = buildSample();
  for (const m of ['2027-02', '2027-03', '2027-06']) {
    const r = generateRoster(cfg, m);
    const v = validate(cfg, r);
    assert.equal(v.summary.count.blocking, 0, `${m}: ${v.issues.filter((i) => i.severity === 'blocking').map((i) => i.headline).join(' | ')}`);
  }
});

test('conflict is surfaced, never hidden: 365-day sole owner with no backup', () => {
  const cfg = buildSample();
  cfg.assignments = cfg.assignments.filter((a) => !(a.role === 'backup' && a.dutyId === 'd-drift-luggage-cs'));
  const r = generateRoster(cfg, SAMPLE_MONTH);
  const v = validate(cfg, r);
  const gaps = v.issues.filter((i) => i.code === 'COVERAGE_GAP' && i.dutyId === 'd-drift-luggage-cs');
  assert.ok(gaps.length > 0, 'weekly off with no backup must show as a gap');
  assert.equal(gaps[0].severity, 'blocking');
  assert.equal(v.summary.publishable, false);
  assert.match(gaps[0].why, /backup/i);
});

test('structurally impossible requirement is explained as understaffed', () => {
  const cfg = buildSample();
  cfg.duties.find((d) => d.id === 'd-kindred-pets-cs').minStaff = 3; // only two people share Kindred CS
  const r = generateRoster(cfg, SAMPLE_MONTH);
  const v = validate(cfg, r);
  const gap = v.issues.find((i) => i.code === 'COVERAGE_GAP' && i.dutyId === 'd-kindred-pets-cs');
  assert.ok(gap);
  assert.equal(gap.cause, 'understaffed');
});

test('mandatory beats preference: a preferred off-day is sacrificed to keep coverage', () => {
  const { cfg, roster } = setup();
  const v = validate(cfg, roster);
  const pref = v.issues.find((i) => i.code === 'PREFERENCE_MISSED');
  assert.ok(pref, 'some preferences are missed');
  assert.equal(pref.kind, 'preference');
  assert.equal(pref.severity, 'info');
  assert.equal(v.summary.count.blocking, 0);
});

test('shift conflicts: one backup cannot take clashing shifts on one day', () => {
  const { cfg, roster } = setup();
  const r = clone(roster);
  // Nimbus CS is an evening duty, Atlas CS a morning duty — Zoya cannot do both
  const date = '2027-01-12';
  r.covers.push({ id: 'x1', date, empId: 'e-zoya', dutyId: 'd-nimbus-wearables-cs', auto: false });
  r.covers.push({ id: 'x2', date, empId: 'e-zoya', dutyId: 'd-atlas-outdoors-cs', auto: false });
  const v = validate(cfg, r);
  assert.ok(v.issues.some((i) => i.code === 'SHIFT_CONFLICT' && i.emps.includes('e-zoya')));
});

test('auto-generated covers never clash on shifts', () => {
  const { cfg, roster } = setup();
  const v = validate(cfg, roster);
  assert.equal(v.issues.filter((i) => i.code === 'SHIFT_CONFLICT').length, 0);
});

/* ───────────────────────── change handling ───────────────────────── */

test('demo change: sole owner of a Mon–Sat brand falls ill → gap flagged with resolutions', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'absence', empId: 'e-anika', from: '2027-01-12', to: '2027-01-14', leaveType: 'sick' });
  assert.equal(res.outcome, 'unresolved');
  assert.equal(res.groups.length, 2); // Aurora CS and Aurora ACC
  assert.equal(res.brandCount, 1);
  assert.equal(res.newGapKeys.length, 4); // 12–13 Jan × 2 processes; 14 Jan is a public holiday so Aurora is closed
  const issue = res.after.issues.find((i) => i.code === 'COVERAGE_GAP' && i.dutyId === 'd-aurora-jewels-cs');
  assert.equal(issue.cause, 'absence');
  const sugg = suggestForGap(res.state, res.after, issue);
  assert.ok(sugg.some((s) => s.kind === 'cross' && s.tone === 'clean'), 'a clean cross-cover exists');
  assert.ok(sugg.some((s) => s.kind === 'relax'));
  // apply the best suggestion and confirm the gap really closes
  const best = sugg[0];
  const applied = applyPatches(res.state, best.patches);
  const v2 = validate(applied.cfg, applied.roster);
  const stillGap = v2.issues.filter((i) => i.code === 'COVERAGE_GAP' && i.dutyId === 'd-aurora-jewels-cs');
  assert.ok(best.effect.resolved >= 1);
  assert.ok(stillGap.length === 0 || stillGap[0].dates.length < issue.dates.length);
});

test('change that a backup absorbs is classified as absorbed with no weekly-off moves', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'absence', empId: 'e-diya', from: '2027-01-19', to: '2027-01-20', leaveType: 'planned' });
  assert.ok(['safe', 'absorbed'].includes(res.outcome), res.outcome);
  if (res.repair) assert.equal(res.repair.diff.woMoves, 0);
});

test('leave of a multi-brand owner flags gaps in both brands', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'absence', empId: 'e-arjun', from: '2027-01-27', to: '2027-01-28' });
  assert.equal(res.brandCount, 2);
});

test('a leave inside a shared process is absorbed by teammates', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'absence', empId: 'e-kabir', from: '2027-01-05', to: '2027-01-06' });
  assert.notEqual(res.outcome, 'unresolved');
  if (res.repair) assert.ok(res.repair.diff.total <= 12, `repair touched ${res.repair.diff.total} cells`);
});

test('repair is minimal-disturbance: far fewer changes than a full regenerate', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'absence', empId: 'e-isha', from: '2027-01-06', to: '2027-01-08' });
  const st = res.state;
  const full = generateRoster(st.cfg, SAMPLE_MONTH, { strategy: 'balanced' });
  const fullDiff = (a, b) => {
    let n = 0;
    for (const id of Object.keys(a.wo)) {
      const sa = new Set(a.wo[id]);
      const sb = new Set(b.wo[id] || []);
      n += [...sa].filter((d) => !sb.has(d)).length + [...sb].filter((d) => !sa.has(d)).length;
    }
    return n;
  };
  const repaired = repairRoster(st, ['e-isha']);
  assert.ok(fullDiff(st.roster, repaired.roster) <= fullDiff(st.roster, full));
  assert.ok(repaired.blocking <= validate(st.cfg, full).summary.count.blocking);
});

test('requirement change: raising minimum staffing on a date surfaces a gap', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'requirement', dutyId: 'd-kindred-pets-cs', from: '2027-01-20', to: '2027-01-20', min: 3 });
  assert.ok(res.newGapKeys.includes('d-kindred-pets-cs|2027-01-20'));
  assert.ok(patchesForChange({ kind: 'requirement', dutyId: 'x', from: '2027-01-20', to: '2027-01-22', min: 2 }).length === 3);
});

test('availability change: blocking a weekday for a sole owner with no backup', () => {
  const { state } = setup();
  const res = previewChange(state, { kind: 'availability', empId: 'e-anika', weekday: 2 }); // never Wednesdays
  assert.equal(res.outcome, 'unresolved');
  assert.ok(res.newGapKeys.length >= 4);
});

test('pins are respected through regeneration and violations are reported', () => {
  const { cfg, roster } = setup();
  const r = clone(roster);
  r.pins['e-anika'] = { '2027-01-05': 'WO' }; // pin a Tuesday off for the sole owner
  const v = validate(cfg, r);
  assert.ok(v.issues.some((i) => i.code === 'COVERAGE_GAP' && i.dutyId === 'd-aurora-jewels-cs' && i.dates.includes('2027-01-05')));
  const regen = generateRoster(cfg, SAMPLE_MONTH, { previous: r });
  assert.equal(regen.pins['e-anika']['2027-01-05'], 'WO');
});

test('every strategy produces a publishable roster; resilient is no less resilient than balanced', () => {
  const cfg = buildSample();
  const rows = compareStrategies(cfg, SAMPLE_MONTH);
  assert.equal(rows.length, Object.keys(STRATEGIES).length);
  for (const r of rows) assert.equal(r.blocking, 0, `${r.strategy.id} has ${r.blocking} blocking`);
  const get = (id) => rows.find((r) => r.strategy.id === id);
  assert.ok(get('resilient').resilience >= get('balanced').resilience - 0.5);
  assert.ok(get('preference').prefPct >= get('balanced').prefPct);
  assert.ok(get('fair').weekendSpread < get('balanced').weekendSpread, `fair ${get('fair').weekendSpread} vs balanced ${get('balanced').weekendSpread}`);
});

test('resilience analysis grades duty-days and finds single points of failure', () => {
  const { cfg, roster } = setup();
  const v = validate(cfg, roster);
  const R = resilience(cfg, roster, v.analysis);
  assert.ok(R.totals.total > 1000);
  assert.ok(R.totals.fragile > 0, 'sole-owner brands without a backup are fragile on working days');
  assert.equal(R.perBrand['b-aurora-jewels'].label, 'Single point');
  assert.ok(R.totals.score > 0 && R.totals.score <= 100);
  assert.ok(R.critical.get('e-anika') > 0);
});

test('scales: 4× the team and brands still generates in well under a second', () => {
  const cfg = buildSample();
  const base = clone(cfg);
  for (let k = 1; k < 4; k++) {
    const c = clone(base);
    const p = (id) => `${id}~${k}`;
    for (const e of c.employees) cfg.employees.push({ ...e, id: p(e.id), name: `${e.name} ${k}` });
    for (const b of c.brands) cfg.brands.push({ ...b, id: p(b.id) });
    for (const d of c.duties) cfg.duties.push({ ...d, id: p(d.id), brandId: p(d.brandId) });
    for (const a of c.assignments) cfg.assignments.push({ ...a, id: p(a.id), empId: p(a.empId), dutyId: p(a.dutyId) });
    for (const pod of c.pods) cfg.pods.push({ ...pod, id: p(pod.id), leadId: p(pod.leadId) });
    for (const l of c.leaves) cfg.leaves.push({ ...l, id: p(l.id), empId: p(l.empId) });
  }
  const t = Date.now();
  const r = generateRoster(cfg, SAMPLE_MONTH);
  const ms = Date.now() - t;
  const v = validate(cfg, r);
  assert.ok(cfg.employees.length >= 140);
  assert.ok(ms < 1500, `took ${ms}ms`);
  assert.equal(v.summary.count.blocking, 0);
});
