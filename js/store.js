// Application state. Stores only *inputs* (config, per-month roster inputs, audit log);
// everything displayed is derived and memoised per revision.

import { buildSample, SAMPLE_MONTH } from './data/sample.js';
import { generateRoster } from './engine/generate.js';
import { validate } from './engine/validate.js';
import { analyse, emptyRoster, getMonth } from './engine/model.js';
import { resilience, dailyPulse, fairness, preferenceHit } from './engine/analytics.js';
import { applyPatches, repairRoster, uid } from './engine/changes.js';
import { shiftMonth } from './engine/dates.js';

const KEY = 'coverline.v1';
const CODE = { W: 'w', WO: 'o', PH: 'p', LV: 'l', CO: 'c', CL: 'x', UA: 'u' };

const clone = (x) => JSON.parse(JSON.stringify(x));
const listeners = new Set();
let rev = 0;
let memo = { rev: -1 };
let saveTimer = null;
let memoryOnly = false;

export const defaultUI = () => ({
  view: 'overview',
  rosterTab: 'calendar',
  sel: { pod: null, brand: null, process: 'CS', emp: null },
  setupTab: 'employees',
  setupQ: '',
  issueFilter: 'all',
  expanded: {},
  suggDate: {},
  drawer: null,
  modal: null,
  change: { kind: 'absence', empId: null, from: '2027-01-12', to: '2027-01-14', leaveType: 'sick', dutyId: null, min: 2, weekday: 6, note: '' },
  preview: null,
  ledgerMode: 'coverage',
  ledgerPod: '',
  ledgerQ: '',
  rosterQ: '',
  dayFocus: null,
});

let state;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.cfg && s.rosters && s.month) return s;
    }
  } catch {
    memoryOnly = true;
  }
  return null;
}

function fresh() {
  const cfg = buildSample();
  const month = SAMPLE_MONTH;
  const roster = generateRoster(cfg, month, { strategy: 'balanced' });
  roster.generatedAt = new Date().toISOString();
  return {
    cfg,
    rosters: { [month]: roster },
    month,
    log: [{ id: uid('g'), t: Date.now(), type: 'generate', text: `Generated ${month} roster with the Balanced strategy — ${cfg.employees.length} people, ${cfg.brands.length} brands.` }],
    theme: 'light',
  };
}

export function boot() {
  const saved = load();
  state = saved ? { ...saved } : fresh();
  state.ui = defaultUI();
  state.ui.view = (saved && saved.view) || 'overview';
  state.theme = state.theme || 'light';
  if (!state.rosters[state.month]) ensureRoster(state.month);
  document.documentElement.dataset.theme = state.theme;
  return state;
}

export const S = () => state;
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn());

function persist() {
  if (memoryOnly) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ cfg: state.cfg, rosters: state.rosters, month: state.month, log: state.log.slice(-300), theme: state.theme, view: state.ui.view }));
    } catch {
      memoryOnly = true;
    }
  }, 150);
}

export const roster = () => state.rosters[state.month];

/** Memoised derived data for the current month. */
export function D() {
  if (memo.rev === rev && memo.month === state.month) return memo;
  const r = roster();
  const A = analyse(state.cfg, r);
  const v = validate(state.cfg, r, A);
  const R = resilience(state.cfg, r, A);
  const causeCells = new Set();
  const gapByDuty = new Set();
  for (const i of v.issues) {
    if (i.code !== 'COVERAGE_GAP') continue;
    for (const date of i.dates) {
      gapByDuty.add(`${i.dutyId}|${date}`);
      for (const e of i.emps) causeCells.add(`${e}|${date}`);
    }
  }
  memo = { rev, month: state.month, cfg: state.cfg, roster: r, A, v, R, pulse: dailyPulse(A), F: fairness(state.cfg, r, A), P: preferenceHit(state.cfg, r, A), causeCells, gapByDuty };
  return memo;
}

/* ───────────────────────── mutation plumbing ───────────────────────── */

function snapshotOf(A) {
  const out = {};
  for (const [id, row] of Object.entries(A.states)) out[id] = row.map((c) => CODE[c.s]).join('');
  return out;
}

export function logEntry(type, text, meta = {}) {
  state.log.push({ id: uid('g'), t: Date.now(), type, text, ...meta });
  if (state.log.length > 400) state.log.shift();
}

/** Called after every mutation. Re-renders, persists, and — for a published roster — notifies. */
function commit(label, opts = {}) {
  rev++;
  const r = roster();
  if (r.status === 'published' && !opts.silent) {
    const { A, cfg } = D();
    const now = snapshotOf(A);
    const was = r.notified || r.publishSnapshot?.states;
    if (was) {
      const changed = [];
      for (const [id, str] of Object.entries(now)) {
        const prev = was[id];
        if (prev && prev !== str) {
          const days = [];
          for (let i = 0; i < str.length; i++) if (prev[i] !== str[i]) days.push(i + 1);
          changed.push({ id, days });
        }
      }
      if (changed.length) {
        const names = changed.map((c) => cfg.employees.find((e) => e.id === c.id)?.name).filter(Boolean);
        const leads = new Set(changed.map((c) => state.cfg.pods.find((p) => p.id === cfg.employees.find((e) => e.id === c.id)?.podId)?.leadId));
        const leadNames = [...leads].map((id) => cfg.employees.find((e) => e.id === id)?.name).filter(Boolean);
        logEntry('notify', `Published roster changed (${label}). Notified ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4} more` : ''}${leadNames.length ? ` and pod lead${leadNames.length > 1 ? 's' : ''} ${leadNames.join(', ')}` : ''}.`);
        toast(`${names.length} ${names.length > 1 ? 'people' : 'person'} notified of roster change`);
      }
      r.notified = now;
    }
  }
  persist();
  emit();
}

export function toast(msg) {
  const wrap = document.getElementById('toasts');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function setUI(patch, { silent = false } = {}) {
  Object.assign(state.ui, patch);
  if (patch.view) persist();
  if (!silent) emit();
}

export function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = state.theme;
  persist();
  emit();
}

/* ───────────────────────── roster actions ───────────────────────── */

function ensureRoster(month) {
  if (state.rosters[month]) return;
  state.rosters[month] = generateRoster(state.cfg, month, { strategy: 'balanced' });
  logEntry('generate', `Generated ${month} roster (Balanced) — first view of this month.`);
}

export function setMonth(month) {
  state.month = month;
  ensureRoster(month);
  state.ui.preview = null;
  state.ui.drawer = null;
  commit('month', { silent: true });
}

export const stepMonth = (d) => setMonth(shiftMonth(state.month, d));

export function generate(strategy = 'balanced', rosterOverride = null) {
  const prev = roster();
  const next = rosterOverride || generateRoster(state.cfg, state.month, { strategy, previous: prev });
  next.status = prev.status === 'published' ? 'published' : 'draft';
  next.publishedAt = prev.publishedAt;
  next.publishedBy = prev.publishedBy;
  next.publishSnapshot = prev.publishSnapshot;
  next.notified = prev.notified;
  state.rosters[state.month] = next;
  logEntry('generate', `Regenerated ${state.month} with the ${strategy} strategy. Pinned edits and manual covers were kept.`);
  commit('regenerated');
  toast('Roster regenerated');
}

export function adoptRoster(r, label) {
  const prev = roster();
  r.status = prev.status;
  r.publishedAt = prev.publishedAt;
  r.publishedBy = prev.publishedBy;
  r.publishSnapshot = prev.publishSnapshot;
  r.notified = prev.notified;
  state.rosters[state.month] = r;
  logEntry('edit', label);
  commit(label);
}

export function applyPatchList(patches, label) {
  const st = applyPatches({ cfg: state.cfg, roster: roster() }, patches);
  state.cfg = st.cfg;
  state.rosters[state.month] = st.roster;
  logEntry('edit', label);
  commit(label);
}

export function autoRepair() {
  const st = { cfg: state.cfg, roster: roster() };
  const res = repairRoster(st, []);
  const before = D().v.summary.count.blocking;
  adoptRoster(res.roster, `Auto-repair (level ${res.level}): ${res.diff.woMoves} weekly-off move(s), ${res.diff.coversAdded.length} cover(s) added — blocking ${before} → ${res.blocking}.`);
  toast(`Repaired: blocking issues ${before} → ${res.blocking}`);
}

export function setPin(empId, date, value) {
  applyPatchList([{ type: 'pin', empId, date, value }], `${value ? `Pinned ${value === 'WO' ? 'weekly off' : 'working day'}` : 'Cleared pin'} for ${emp(empId)?.name} on ${date}`);
}

export function publish({ override = false, note = '' } = {}) {
  const r = roster();
  const { v, A } = D();
  if (v.summary.count.blocking && !override) return false;
  r.status = 'published';
  r.publishedAt = new Date().toISOString();
  r.publishedBy = 'Operations Manager';
  r.overrideNote = override && v.summary.count.blocking ? note || 'No reason given' : null;
  r.publishSnapshot = { states: snapshotOf(A), covers: clone(r.covers) };
  r.notified = r.publishSnapshot.states;
  logEntry('publish', `Published ${state.month} roster${r.overrideNote ? ` with ${v.summary.count.blocking} blocking issue(s) overridden — “${r.overrideNote}”` : ' — all mandatory checks passed'}.`);
  commit('published', { silent: true });
  toast(`${state.month} roster published`);
  return true;
}

export function unpublish() {
  const r = roster();
  r.status = 'draft';
  logEntry('publish', `Moved ${state.month} roster back to draft.`);
  commit('unpublished', { silent: true });
}

export function changesSincePublish() {
  const r = roster();
  if (r.status !== 'published' || !r.publishSnapshot) return [];
  const { A } = D();
  const now = snapshotOf(A);
  const out = [];
  for (const [id, str] of Object.entries(now)) {
    const prev = r.publishSnapshot.states[id];
    if (!prev) continue;
    for (let i = 0; i < str.length; i++) if (prev[i] !== str[i]) out.push({ empId: id, day: i, from: prev[i], to: str[i] });
  }
  return out;
}

export function republish() {
  const r = roster();
  r.publishSnapshot = { states: snapshotOf(D().A), covers: clone(r.covers) };
  r.publishedAt = new Date().toISOString();
  logEntry('publish', `Re-published ${state.month} roster with approved changes.`);
  commit('republished', { silent: true });
  toast('Re-published');
}

/* ───────────────────────── leaves & changes ───────────────────────── */

export function approveLeave(id, repairedRoster = null) {
  const l = state.cfg.leaves.find((x) => x.id === id);
  if (!l) return;
  l.status = 'approved';
  const name = emp(l.empId)?.name;
  if (repairedRoster) {
    const prev = roster();
    Object.assign(repairedRoster, { status: prev.status, publishedAt: prev.publishedAt, publishedBy: prev.publishedBy, publishSnapshot: prev.publishSnapshot, notified: prev.notified });
    state.rosters[state.month] = repairedRoster;
  }
  logEntry('change', `Approved ${l.type} for ${name} (${l.from}${l.to !== l.from ? ' → ' + l.to : ''})${repairedRoster ? ' and repaired the roster with minimal changes' : ''}.`);
  commit(`approved leave for ${name}`);
  toast(`Leave approved for ${name}`);
}

export function rejectLeave(id) {
  const l = state.cfg.leaves.find((x) => x.id === id);
  if (!l) return;
  l.status = 'rejected';
  logEntry('change', `Declined ${l.type} request from ${emp(l.empId)?.name} (${l.from} → ${l.to}).`);
  commit('declined leave', { silent: true });
}

export function commitChange(patches, label, repairedRoster = null) {
  const st = applyPatches({ cfg: state.cfg, roster: roster() }, patches);
  state.cfg = st.cfg;
  state.rosters[state.month] = repairedRoster || st.roster;
  if (repairedRoster) {
    // repaired roster was computed on top of the patched config; keep its identity fields
    const prev = roster();
    state.rosters[state.month].status = prev.status;
  }
  logEntry('change', label);
  commit(label);
  toast(label);
}

/* ───────────────────────── configuration CRUD ───────────────────────── */

export const emp = (id) => state.cfg.employees.find((e) => e.id === id);

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function upsert(coll, obj, label) {
  const list = state.cfg[coll];
  const i = list.findIndex((x) => x.id === obj.id);
  if (i >= 0) list[i] = { ...list[i], ...obj };
  else list.push(obj);
  logEntry('edit', label || `Updated ${coll}.`);
  commit(label || 'config');
}

/** Record a config change that was already applied in place. */
export function touch(label) {
  logEntry('edit', label);
  commit(label);
}

export function newId(prefix, name) {
  let id = `${prefix}-${slug(name) || uid('n')}`;
  const all = new Set([...state.cfg.employees, ...state.cfg.brands, ...state.cfg.duties, ...state.cfg.pods].map((x) => x.id));
  let n = 2;
  const base = id;
  while (all.has(id)) id = `${base}-${n++}`;
  return id;
}

export function removeEmployee(id) {
  const cfg = state.cfg;
  const name = emp(id)?.name;
  cfg.employees = cfg.employees.filter((e) => e.id !== id);
  cfg.assignments = cfg.assignments.filter((a) => a.empId !== id);
  cfg.leaves = cfg.leaves.filter((l) => l.empId !== id);
  cfg.pods.forEach((p) => p.leadId === id && (p.leadId = null));
  for (const r of Object.values(state.rosters)) {
    delete r.wo[id];
    delete r.pins[id];
    r.covers = r.covers.filter((c) => c.empId !== id);
  }
  logEntry('edit', `Removed ${name} and all their assignments.`);
  commit('removed employee');
}

export function removeDuty(id) {
  const cfg = state.cfg;
  cfg.duties = cfg.duties.filter((d) => d.id !== id);
  cfg.assignments = cfg.assignments.filter((a) => a.dutyId !== id);
  for (const r of Object.values(state.rosters)) r.covers = r.covers.filter((c) => c.dutyId !== id);
  logEntry('edit', 'Removed a process and its assignments.');
  commit('removed process');
}

export function removeBrand(id) {
  const cfg = state.cfg;
  const name = cfg.brands.find((b) => b.id === id)?.name;
  for (const d of cfg.duties.filter((d) => d.brandId === id)) removeDuty(d.id);
  cfg.brands = cfg.brands.filter((b) => b.id !== id);
  logEntry('edit', `Removed brand ${name}.`);
  commit('removed brand');
}

export function removePod(id) {
  const cfg = state.cfg;
  cfg.pods = cfg.pods.filter((p) => p.id !== id);
  cfg.employees.forEach((e) => e.podId === id && (e.podId = null));
  cfg.brands.forEach((b) => b.podId === id && (b.podId = null));
  logEntry('edit', 'Removed a pod.');
  commit('removed pod');
}

export function removeAssignment(id) {
  state.cfg.assignments = state.cfg.assignments.filter((a) => a.id !== id);
  logEntry('edit', 'Removed an assignment.');
  commit('removed assignment');
}

export function removeLeave(id) {
  state.cfg.leaves = state.cfg.leaves.filter((l) => l.id !== id);
  logEntry('edit', 'Removed a leave record.');
  commit('removed leave');
}

export function removeHoliday(date) {
  state.cfg.holidays = state.cfg.holidays.filter((h) => h.date !== date);
  logEntry('edit', `Removed holiday ${date}.`);
  commit('removed holiday');
}

export function updateSettings(patch) {
  Object.assign(state.cfg.settings, patch);
  logEntry('edit', 'Updated global scheduling rules.');
  commit('rules');
}

export function resetSample() {
  const f = fresh();
  state.cfg = f.cfg;
  state.rosters = f.rosters;
  state.month = f.month;
  state.log = f.log;
  state.ui = { ...defaultUI(), view: state.ui.view };
  commit('reset', { silent: true });
  toast('Sample data restored');
}

export function exportJSON() {
  return JSON.stringify({ cfg: state.cfg, rosters: state.rosters, month: state.month }, null, 2);
}

export function importJSON(text) {
  const obj = JSON.parse(text);
  if (!obj.cfg || !obj.cfg.employees || !obj.cfg.duties) throw new Error('Not a Coverline export.');
  state.cfg = obj.cfg;
  state.rosters = obj.rosters || {};
  state.month = obj.month || state.month;
  ensureRoster(state.month);
  logEntry('edit', 'Imported configuration from file.');
  commit('import', { silent: true });
}

export function rosterToCSV() {
  const { A, cfg } = D();
  const { month, states, ctx } = A;
  const head = ['Employee', 'Pod', 'Title', ...month.days.map((d) => d.date)];
  const rows = [head];
  for (const e of ctx.employees) {
    const pod = ctx.podById.get(e.podId)?.name || '';
    rows.push([e.name, pod, e.title || '', ...month.days.map((d) => {
      const c = states[e.id][d.i];
      const covers = roster().covers.filter((x) => x.empId === e.id && x.date === d.date).map((x) => ctx.dutyById.get(x.dutyId)?.process + '@' + ctx.brandById.get(ctx.dutyById.get(x.dutyId)?.brandId)?.name);
      return c.s === 'W' ? (covers.length ? `W (cover: ${covers.join('; ')})` : 'W') : c.s;
    })]);
  }
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

export { getMonth };

export const getRev = () => rev;
