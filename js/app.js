// App controller: render loop, event delegation, tooltips and form handling.

import * as store from './store.js';
import { S, D, roster, setUI, subscribe, toast } from './store.js';
import { esc, icon, badge, download, avatar, initials, PLANNER, greeting, clockText } from './ui/util.js';
import { monthLabel, fmtDate, fmtRanges, rangeDates, WEEKDAYS_LONG } from './engine/dates.js';
import { CALENDARS, STATE_META } from './engine/model.js';
import { previewChange, patchesForChange } from './engine/changes.js';
import { compareStrategies } from './engine/analytics.js';
import { renderOverview } from './ui/views/overview.js';
import { renderRoster } from './ui/views/roster.js';
import { renderLedger } from './ui/views/ledger.js';
import { renderIssues, findSuggestion, liveEnv } from './ui/views/issues.js';
import { renderChanges, quickScenarios } from './ui/views/changes.js';
import { renderSetup } from './ui/views/setup.js';
import { renderActivity } from './ui/views/activity.js';
import { renderOverlay } from './ui/overlays.js';
import { pendingImpacts } from './ui/views/shared.js';

const $ = (s, r = document) => r.querySelector(s);
const appEl = () => $('#app');

const VIEWS = {
  overview: { title: 'Overview', sub: (m) => `Is the ${m} roster ready to go?`, icon: 'dashboard', render: renderOverview },
  roster: { title: 'Roster', sub: () => 'Who is working, who is off — by company, pod, brand, process or person', icon: 'calendar', render: renderRoster },
  ledger: { title: 'Coverage ledger', sub: () => 'Requirement vs supply for every process, every day', icon: 'grid', render: renderLedger },
  issues: { title: 'Conflicts', sub: () => 'Mandatory rules, coverage gaps and preferences — with simulated fixes', icon: 'alert', render: renderIssues },
  changes: { title: 'Change centre', sub: () => 'Preview what a leave or new requirement does before you commit', icon: 'change', render: renderChanges },
  setup: { title: 'Team & setup', sub: () => 'Employees, brands, processes, pods, holidays and rules — no code changes needed', icon: 'users', render: renderSetup },
  activity: { title: 'Activity', sub: () => 'Audit log, publishing and notifications', icon: 'history', render: renderActivity },
};
const NAV = [
  ['Plan', ['overview', 'roster', 'ledger']],
  ['Manage', ['issues', 'changes']],
  ['Configure', ['setup', 'activity']],
];

/* ───────────────────────── rendering ───────────────────────── */

function searchPop(q) {
  const { ctx } = D().A;
  const needle = q.trim().toLowerCase();
  if (!needle) return '';
  const emps = ctx.employees.filter((e) => e.name.toLowerCase().includes(needle) || (e.title || '').toLowerCase().includes(needle)).slice(0, 5);
  const brands = [...ctx.brandById.values()].filter((b) => b.name.toLowerCase().includes(needle)).slice(0, 5);
  const item = (kind, id, lead, name, sub) => `<button class="gs-it" data-act="search-pick" data-kind="${kind}" data-emp="${id}" data-brand="${id}">${lead}<span><b>${esc(name)}</b><span class="s">${esc(sub)}</span></span></button>`;
  const html =
    (emps.length ? `<div class="gs-h">People</div>${emps.map((e) => item('emp', e.id, avatar(e.name, e.id), e.name, `${e.title || ''} · ${ctx.podById.get(e.podId)?.name ?? 'No pod'}`)).join('')}` : '') +
    (brands.length ? `<div class="gs-h">Brands</div>${brands.map((b) => item('brand', b.id, `<span class="tile sm">${icon('layers')}</span>`, b.name, 'Open brand roster')).join('')}` : '');
  return `<div class="gs-pop">${html || `<div class="gs-empty">No people or brands match “${esc(q)}”.</div>`}</div>`;
}

function pageHead(view, st, r, blocking) {
  const action = r.status === 'published'
    ? `<span class="pill ok"><i class="live"></i>Published</span>`
    : `<span class="pill warn"><i class="live"></i>Draft</span>`;
  const publishBtn = r.status === 'published' ? '' : `<button class="btn cta ${st.ui.view === 'overview' ? '' : 'sm'}" data-act="open-publish">${blocking ? 'Review & publish' : 'Publish roster'} ${icon('send')}</button>`;
  const regen = `<button class="btn" data-act="open-generate">${icon('sparkles')} Plans & regenerate</button>`;
  if (st.ui.view === 'overview') return '';
  return `<div class="page-head compact"><div class="lead">${esc(view.sub(monthLabel(st.month)))}</div><div class="page-actions">${action}${regen}${publishBtn}</div></div>`;
}

function shell() {
  const st = S();
  const d = D();
  const r = roster();
  const view = VIEWS[st.ui.view] || VIEWS.overview;
  const blocking = d.v.summary.count.blocking;
  const pending = pendingImpacts().size;
  const notices = st.log.filter((l) => l.type === 'notify').length;
  const badgeFor = { issues: blocking ? badge(blocking, 'solid-danger') : '', changes: pending ? badge(pending, 'primary') : '' };
  const nav = NAV.map(([label, ids]) => `<div class="nav-label">${label}</div>${ids.map((id) => `<button class="nav-item ${st.ui.view === id ? 'active' : ''}" data-act="goto" data-view="${id}" title="${VIEWS[id].title}">${icon(VIEWS[id].icon)}<span>${VIEWS[id].title}</span>${badgeFor[id] || ''}</button>`).join('')}`).join('');
  return `
  <aside class="sidebar">
    <div class="brand"><div class="brand-mark">${icon('shield')}</div><div><div class="brand-name">Coverline</div><div class="brand-tag">Coverage-first rostering</div></div></div>
    ${nav}
    <div class="sidebar-foot">
      <button class="nav-item" data-act="toggle-sidebar" title="${st.ui.collapsed ? 'Expand' : 'Collapse'} sidebar">${icon('chevsLeft')}<span>Collapse</span></button>
      <button class="nav-item" data-act="toggle-theme" title="Toggle theme">${icon(st.theme === 'dark' ? 'sun' : 'moon')}<span>${st.theme === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
      <div class="note">${st.cfg.employees.length} people · ${st.cfg.brands.length} brands<br>Saved in this browser · sample data</div>
    </div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="icon-tile" data-act="toggle-sidebar" aria-label="Toggle sidebar">${icon('menu')}</button>
      <div class="tb-title"><div class="crumb">Coverline</div><div class="page-title">${view.title}</div></div>
      <div class="gsearch">${icon('search')}<input type="search" placeholder="Search people and brands…" value="${esc(st.ui.q || '')}" data-on="globalq" autocomplete="off" aria-label="Search people and brands">${searchPop(st.ui.q || '')}</div>
      <div class="month-nav"><button data-act="month" data-d="-1" aria-label="Previous month">${icon('left')}</button><span class="label">${monthLabel(st.month)}</span><button data-act="month" data-d="1" aria-label="Next month">${icon('right')}</button></div>
      <button class="icon-tile bell-ring" data-act="goto" data-view="activity" aria-label="Notifications" title="Activity & notifications">${icon('bell')}${notices ? `<span class="bell-count">${notices > 9 ? '9+' : notices}</span>` : ''}</button>
      <div class="userchip"><span class="av">${esc(initials(PLANNER.name))}</span><div><b>${esc(PLANNER.name)}</b><span class="r">${esc(PLANNER.role)}</span></div></div>
    </header>
    <main class="content" id="content">${pageHead(view, st, r, blocking)}${view.render()}</main>
  </div>`;
}

setInterval(() => document.querySelectorAll('[data-clock]').forEach((el) => (el.textContent = clockText())), 15000);

let rendering = false;
let lastKey = null;

/** Animate [data-count] numbers from 0 to their value (only when a view is entered, not on every re-render). */
function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = parseFloat(el.dataset.count);
    const dec = +(el.dataset.dec || 0);
    const t0 = performance.now() + 250;
    const dur = 1100;
    el.textContent = (0).toFixed(dec);
    const tick = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      const e = 1 - Math.pow(1 - k, 4);
      el.textContent = (to * e).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (k < 1) requestAnimationFrame(tick);
      else el.textContent = to.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    };
    requestAnimationFrame(tick);
  });
}
function render() {
  if (rendering) return;
  rendering = true;
  try {
    const content = $('#content');
    const scroll = { content: content ? content.scrollTop : 0 };
    const inner = {};
    document.querySelectorAll('[data-scroll]').forEach((el) => (inner[el.dataset.scroll] = [el.scrollLeft, el.scrollTop]));
    const ae = document.activeElement;
    const focus = ae && ae.dataset && ae.dataset.on && ae.tagName === 'INPUT' && ae.type !== 'file' ? { on: ae.dataset.on, key: ae.dataset.key, pos: ae.selectionStart } : null;

    appEl().innerHTML = shell();
    appEl().classList.toggle('collapsed', !!S().ui.collapsed);
    const key = `${S().ui.view}|${S().month}`;
    const entering = key !== lastKey;
    lastKey = key;

    const c2 = $('#content');
    if (c2) c2.scrollTop = entering ? 0 : scroll.content;
    if (c2 && entering) {
      c2.classList.add('enter');
      countUp(c2);
    }
    document.querySelectorAll('[data-scroll]').forEach((el) => {
      const s = inner[el.dataset.scroll];
      if (s) [el.scrollLeft, el.scrollTop] = s;
    });
    if (focus) {
      const el = document.querySelector(`input[data-on="${focus.on}"]${focus.key ? `[data-key="${focus.key}"]` : ''}`);
      if (el) {
        el.focus();
        try { el.setSelectionRange(focus.pos, focus.pos); } catch {}
      }
    }
    const ov = $('#overlay');
    const html = renderOverlay();
    const wasOpen = ov.classList.contains('open');
    const prevScroll = wasOpen ? ($('.drawer-b', ov) || $('.modal-b', ov))?.scrollTop || 0 : 0;
    ov.innerHTML = html || '';
    ov.classList.toggle('open', !!html);
    if (html && wasOpen) {
      const b = $('.drawer-b', ov) || $('.modal-b', ov);
      if (b) b.scrollTop = prevScroll;
    }
    if (html && !wasOpen) {
      const first = ov.querySelector('input[autofocus], textarea[autofocus]');
      if (first) first.focus();
    }
    document.title = `${VIEWS[S().ui.view]?.title || 'Coverline'} · ${monthLabel(S().month)} — Coverline`;
  } finally {
    rendering = false;
  }
}

/* ───────────────────────── actions ───────────────────────── */

const ui = () => S().ui;
const go = (view, extra = {}) => setUI({ view, drawer: null, modal: null, ...extra });
const closeOv = () => setUI({ drawer: null, modal: null });
const midMonth = () => D().A.month.days[11].date;

function runPreview(change) {
  const c = change || ui().change;
  const ok =
    (c.kind === 'absence' && c.empId && c.from && c.to && c.from <= c.to) ||
    (c.kind === 'requirement' && c.dutyId && c.from && c.to && c.from <= c.to) ||
    (c.kind === 'availability' && c.empId) ||
    c.kind === 'approve';
  if (!ok) {
    setUI({ preview: null });
    return;
  }
  const res = previewChange({ cfg: S().cfg, roster: roster() }, c);
  setUI({ preview: { change: c, res } });
}

function commitPreview(withRepair) {
  const p = ui().preview;
  if (!p) return;
  const { change, res } = p;
  const ctx = D().A.ctx;
  const repaired = withRepair && res.repair && res.repair.diff.total ? res.repair.roster : null;
  let label;
  if (change.kind === 'approve') {
    const l = S().cfg.leaves.find((x) => x.id === change.leaveId);
    label = `Approved ${l.type} for ${ctx.empById.get(l.empId)?.name} (${fmtRanges(rangeDates(l.from, l.to))})${repaired ? ` — repaired with ${res.repair.diff.total} minimal change(s)` : ''}`;
  } else if (change.kind === 'absence') label = `Recorded ${change.leaveType === 'sick' ? 'sick leave' : 'absence'} for ${ctx.empById.get(change.empId)?.name} (${fmtRanges(rangeDates(change.from, change.to))})${repaired ? ` — repaired with ${res.repair.diff.total} minimal change(s)` : ''}`;
  else if (change.kind === 'requirement') label = `Set ${ctx.brandById.get(ctx.dutyById.get(change.dutyId)?.brandId)?.name} ${ctx.dutyById.get(change.dutyId)?.process} minimum to ${change.min} on ${fmtRanges(rangeDates(change.from, change.to))}${repaired ? ' — repaired' : ''}`;
  else label = `${ctx.empById.get(change.empId)?.name} can no longer work ${WEEKDAYS_LONG[change.weekday]}s${repaired ? ' — repaired' : ''}`;
  store.commitChange(res.patches, label, repaired);
  setUI({ preview: null });
}

function openEmp(empId) {
  go('roster', { rosterTab: 'employee', sel: { ...ui().sel, emp: empId } });
}

const A = {
  goto: (t) => {
    const patch = {};
    if (t.dataset.mode) patch.ledgerMode = t.dataset.mode;
    go(t.dataset.view, patch);
  },
  close: closeOv,
  'toggle-theme': () => store.toggleTheme(),
  'toggle-sidebar': () => setUI({ collapsed: !ui().collapsed }),
  'search-pick': (t) => {
    setUI({ q: '' }, { silent: true });
    A[t.dataset.kind === 'emp' ? 'open-emp' : 'open-brand'](t);
  },
  month: (t) => store.stepMonth(+t.dataset.d),
  'roster-tab': (t) => setUI({ rosterTab: t.dataset.tab }),
  'setup-tab': (t) => setUI({ setupTab: t.dataset.tab, setupQ: '' }),
  'goto-setup': (t) => go('setup', { setupTab: t.dataset.tab }),
  'ledger-mode': (t) => setUI({ ledgerMode: t.dataset.mode }),
  'issue-filter': (t) => setUI({ issueFilter: t.dataset.f }),
  'toggle-issue': (t) => {
    const e = { ...ui().expanded };
    e[t.dataset.key] = !e[t.dataset.key];
    setUI({ expanded: e });
  },
  'expand-all': () => {
    const e = {};
    D().v.issues.forEach((i) => (e['live' + i.id] = true));
    setUI({ expanded: e });
  },
  revalidate: () => {
    const t0 = performance.now();
    D();
    toast(`Re-validated ${D().v.summary.opDays.toLocaleString()} duty-days in ${Math.max(1, Math.round(performance.now() - t0))} ms`);
  },
  'goto-issue': (t) => go('issues', { expanded: { ...ui().expanded, ['live' + t.dataset.id]: true }, issueFilter: 'all' }),
  'open-emp': (t) => openEmp(t.dataset.emp),
  'open-brand': (t) => go('roster', { rosterTab: 'brand', sel: { ...ui().sel, brand: t.dataset.brand } }),
  'open-duty': (t) => go('roster', { rosterTab: 'brand', sel: { ...ui().sel, brand: D().A.ctx.dutyById.get(t.dataset.duty)?.brandId } }),
  cell: (t) => setUI({ drawer: { type: 'cell', empId: t.dataset.emp, date: t.dataset.date }, modal: null }),
  'duty-day': (t) => {
    if (t.classList.contains('closed')) return;
    setUI({ drawer: { type: 'duty-day', dutyId: t.dataset.duty, date: t.dataset.date }, modal: null });
  },
  day: (t) => setUI({ drawer: { type: 'day', date: t.dataset.date }, modal: null }),
  'pin-wo': (t) => store.setPin(t.dataset.emp, t.dataset.date, 'WO'),
  'pin-w': (t) => store.setPin(t.dataset.emp, t.dataset.date, 'W'),
  'pin-clear': (t) => store.setPin(t.dataset.emp, t.dataset.date, null),
  'remove-cover': (t) => store.applyPatchList([{ type: 'removeCover', id: t.dataset.id }], 'Removed a cover assignment'),
  'set-datemin': (t) => {
    const n = +($('#dm-input')?.value ?? 0);
    const du = D().A.ctx.dutyById.get(t.dataset.duty);
    store.applyPatchList([{ type: 'dateMin', dutyId: t.dataset.duty, date: t.dataset.date, min: n, note: 'Manual override' }], `Set minimum for ${D().A.ctx.brandById.get(du.brandId).name} ${du.process} on ${t.dataset.date} to ${n}`);
  },
  'leave-from-cell': (t) => setUI({ drawer: null, modal: { type: 'leave', pre: { empId: t.dataset.emp, from: t.dataset.date, to: t.dataset.date } } }),
  'export-csv': () => download(`roster-${S().month}.csv`, store.rosterToCSV(), 'text/csv'),
  'export-json': () => download(`coverline-${S().month}.json`, store.exportJSON(), 'application/json'),
  'reset-sample': () => setUI({ modal: { type: 'confirm', title: 'Restore sample data?', body: 'This replaces your current team, rules, leaves and rosters with the original sample dataset.', act: 'do-reset', id: 'x', label: 'Restore' } }),
  'do-reset': () => (store.resetSample(), closeOv()),

  /* generation, publishing */
  'open-generate': () => {
    const plans = compareStrategies(S().cfg, S().month, roster());
    setUI({ plans, modal: { type: 'generate' }, drawer: null });
  },
  'use-plan': (t) => {
    const p = ui().plans.find((x) => x.strategy.id === t.dataset.id);
    store.generate(p.strategy.id, p.roster);
    closeOv();
  },
  'auto-repair': () => store.autoRepair(),
  'open-publish': () => setUI({ modal: { type: 'publish' }, drawer: null }),
  publish: (t) => {
    const override = t.dataset.override === '1';
    const note = $('#override-note')?.value || '';
    if (override && !note.trim()) return toast('Please record a reason for the override');
    if (store.publish({ override, note })) closeOv();
  },
  unpublish: () => store.unpublish(),
  republish: () => store.republish(),

  /* change centre */
  'change-kind': (t) => setUI({ change: { ...ui().change, kind: t.dataset.kind }, preview: null }),
  'preview-change': () => {
    const c = ui().change;
    if (c.kind !== 'requirement' && c.kind !== 'absence' && c.kind !== 'availability') return;
    if ((c.kind === 'absence' || c.kind === 'availability') && !c.empId) return toast('Select an employee first');
    if (c.kind === 'requirement' && !c.dutyId) return toast('Select a process first');
    runPreview();
  },
  'clear-preview': () => setUI({ preview: null }),
  scenario: (t) => {
    const s = quickScenarios(D().A.month)[+t.dataset.i];
    if (!s) return;
    const change = { ...ui().change, ...s.change };
    setUI({ change }, { silent: true });
    runPreview(change);
  },
  'simulate-emp': (t) => {
    const m = D().A.month;
    const change = { ...ui().change, kind: 'absence', empId: t.dataset.emp, from: m.days[11].date, to: m.days[12].date, leaveType: 'sick', note: '' };
    go('changes', { change });
    runPreview(change);
  },
  'open-leave': (t) => {
    const change = { kind: 'approve', leaveId: t.dataset.id };
    go('changes', {});
    runPreview(change);
  },
  'apply-change': () => commitPreview(false),
  'apply-change-repair': () => commitPreview(true),
  'decline-preview': () => {
    const p = ui().preview;
    if (p?.change.kind === 'approve') {
      store.rejectLeave(p.change.leaveId);
      setUI({ preview: null });
      toast('Request declined');
    }
  },
  'apply-sugg': (t) => {
    const s = findSuggestion(t.dataset.issue, t.dataset.sid);
    if (!s) return toast('That suggestion is out of date — please try again');
    if (s.action?.type === 'openAssign') return setUI({ drawer: null, modal: { type: 'assignment', dutyId: s.action.dutyId } });
    store.applyPatchList(s.patches, s.title);
    toast(s.title);
  },
  'apply-preview-sugg': (t) => {
    const p = ui().preview;
    const s = findSuggestion(t.dataset.issue, t.dataset.sid);
    if (!p || !s) return;
    if (s.action?.type === 'openAssign') return setUI({ modal: { type: 'assignment', dutyId: s.action.dutyId } });
    const label = `${describeChange(p.change)} — resolved with: ${s.title}`;
    store.commitChange([...p.res.patches, ...s.patches], label);
    setUI({ preview: null });
  },

  /* setup CRUD */
  'add-employee': () => setUI({ modal: { type: 'employee' } }),
  'edit-employee': (t) => setUI({ modal: { type: 'employee', id: t.dataset.id } }),
  'del-employee': (t) => setUI({ modal: { type: 'confirm', kind: 'employee', title: 'Remove employee?', body: `Removes <b>${esc(store.emp(t.dataset.id)?.name)}</b>, their assignments, leaves and roster entries. Coverage will be re-validated immediately.`, act: 'do-delete', id: t.dataset.id } }),
  'add-brand': () => setUI({ modal: { type: 'brand' } }),
  'edit-brand': (t) => setUI({ drawer: null, modal: { type: 'brand', id: t.dataset.id } }),
  'del-brand': (t) => setUI({ modal: { type: 'confirm', kind: 'brand', title: 'Remove brand?', body: `Removes <b>${esc(S().cfg.brands.find((b) => b.id === t.dataset.id)?.name)}</b> with all its processes and assignments.`, act: 'do-delete', id: t.dataset.id } }),
  'add-duty': (t) => setUI({ modal: { type: 'duty', brandId: t.dataset.brand } }),
  'edit-duty': (t) => setUI({ drawer: null, modal: { type: 'duty', id: t.dataset.id } }),
  'del-duty': (t) => setUI({ modal: { type: 'confirm', kind: 'duty', title: 'Remove process?', body: 'Removes this process and its assignments.', act: 'do-delete', id: t.dataset.id } }),
  'add-assign': (t) => setUI({ modal: { type: 'assignment', dutyId: t.dataset.duty } }),
  'edit-assign': (t) => setUI({ modal: { type: 'assignment', id: t.dataset.id } }),
  'del-assign': (t) => store.removeAssignment(t.dataset.id),
  'add-pod': () => setUI({ modal: { type: 'pod' } }),
  'edit-pod': (t) => setUI({ modal: { type: 'pod', id: t.dataset.id } }),
  'del-pod': (t) => setUI({ modal: { type: 'confirm', kind: 'pod', title: 'Remove pod?', body: 'People and brands in this pod become unassigned.', act: 'do-delete', id: t.dataset.id } }),
  'add-holiday': () => setUI({ modal: { type: 'holiday' } }),
  'del-holiday': (t) => store.removeHoliday(t.dataset.id),
  'add-leave': () => setUI({ modal: { type: 'leave', pre: {} } }),
  'del-leave': (t) => store.removeLeave(t.dataset.id),
  'do-delete': (t) => {
    const kind = ui().modal?.kind;
    const id = t.dataset.id;
    if (kind === 'employee') store.removeEmployee(id);
    if (kind === 'brand') store.removeBrand(id);
    if (kind === 'duty') store.removeDuty(id);
    if (kind === 'pod') store.removePod(id);
    closeOv();
  },
  'add-ptype': () => {
    const code = $('#ptype-code')?.value.trim().toUpperCase();
    const name = $('#ptype-name')?.value.trim();
    if (!code || !name) return toast('Enter a code and a name');
    if (S().cfg.processes.some((p) => p.code === code)) return toast('That code exists already');
    S().cfg.processes.push({ code, name });
    store.touch(`Added process type ${code}.`);
  },
  'del-ptype': (t) => {
    if (S().cfg.duties.some((d) => d.process === t.dataset.id)) return toast('That process type is in use');
    S().cfg.processes = S().cfg.processes.filter((p) => p.code !== t.dataset.id);
    store.touch(`Removed process type ${t.dataset.id}.`);
  },
};

function describeChange(c) {
  const ctx = D().A.ctx;
  if (c.kind === 'approve') {
    const l = S().cfg.leaves.find((x) => x.id === c.leaveId);
    return `Approved ${l.type} for ${ctx.empById.get(l.empId)?.name}`;
  }
  if (c.kind === 'absence') return `Recorded absence for ${ctx.empById.get(c.empId)?.name}`;
  if (c.kind === 'requirement') return 'Requirement change';
  return 'Availability change';
}

/* ───────────────────────── events ───────────────────────── */

document.addEventListener('click', (e) => {
  if (ui().q && !e.target.closest('.gsearch')) setUI({ q: '' });
  const t = e.target.closest('[data-act]');
  if (!t) return;
  // clicks on interactive children (buttons) inside an act-row win over the row
  const inner = e.target.closest('button[data-act], a[data-act]');
  const el = inner && t.contains(inner) ? inner : t;
  const fn = A[el.dataset.act];
  if (fn) {
    e.stopPropagation();
    fn(el, e);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui().q) return setUI({ q: '' });
  if (e.key === 'Escape' && (ui().drawer || ui().modal)) return closeOv();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('td[data-act], .cal .d[data-act]')) {
    e.preventDefault();
    e.target.click();
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  const on = t.dataset?.on;
  if (!on) return;
  if (on === 'sel') {
    const sel = { ...ui().sel, [t.dataset.key]: t.value };
    setUI({ sel });
  } else if (on === 'ledger-pod') setUI({ ledgerPod: t.value });
  else if (on === 'chg') {
    const change = { ...ui().change, [t.dataset.key]: t.type === 'number' ? +t.value : t.value };
    if (t.dataset.key === 'from' && change.to < change.from) change.to = change.from;
    setUI({ change }, { silent: true });
    runPreview(change);
  } else if (on === 'setting') store.updateSettings({ [t.dataset.key]: +t.value });
  else if (on === 'cal-preset') {
    const form = t.closest('form');
    const c = CALENDARS[t.value];
    if (c) {
      form.querySelectorAll('input[name="wd"]').forEach((cb) => (cb.checked = !!c.weekdays[+cb.value]));
      form.querySelector('select[name="holidays"]').value = c.holidays;
    }
  } else if (on === 'import') {
    const f = t.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        store.importJSON(rd.result);
        toast('Imported');
      } catch (err) {
        toast('Import failed: ' + err.message);
      }
    };
    rd.readAsText(f);
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  const on = t.dataset?.on;
  if (on === 'rosterq') setUI({ rosterQ: t.value });
  else if (on === 'ledgerq') setUI({ ledgerQ: t.value });
  else if (on === 'setupq') setUI({ setupQ: t.value });
  else if (on === 'globalq') setUI({ q: t.value });
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const kind = form.dataset.form;
  const id = form.dataset.id || '';
  const cfg = S().cfg;
  const get = (k) => (fd.get(k) ?? '').toString().trim();
  if (kind === 'employee') {
    const name = get('name');
    if (!name) return;
    const obj = { id: id || store.newId('e', name), name, title: get('title'), podId: get('podId') || null, weeklyOffs: +get('weeklyOffs'), workPattern: get('workPattern'), prefOffWeekdays: fd.getAll('pref').map(Number), blockedWeekdays: fd.getAll('blocked').map(Number), active: true };
    store.upsert('employees', obj, `${id ? 'Updated' : 'Added'} employee ${name}.`);
  } else if (kind === 'brand') {
    const name = get('name');
    if (!name) return;
    store.upsert('brands', { id: id || store.newId('b', name), name, podId: get('podId') || null, color: get('color'), active: true }, `${id ? 'Updated' : 'Added'} brand ${name}.`);
  } else if (kind === 'duty') {
    const brandId = form.dataset.brand;
    const weekdayMin = {};
    for (let i = 0; i < 7; i++) if (get('wmin' + i) !== '') weekdayMin[i] = +get('wmin' + i);
    const dateOverrides = get('dates')
      .split('\n')
      .map((l) => l.split(',').map((x) => x.trim()))
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && p[1] !== undefined && p[1] !== '' && !isNaN(+p[1]))
      .map((p) => ({ date: p[0], min: +p[1], note: p.slice(2).join(', ') }));
    const wd = [0, 1, 2, 3, 4, 5, 6].map((i) => (fd.getAll('wd').includes(String(i)) ? 1 : 0));
    const process = get('process');
    const brand = cfg.brands.find((b) => b.id === brandId);
    const obj = { id: id || store.newId('d', `${brandId.slice(2)}-${process.toLowerCase()}`), brandId, process, weekdays: wd, holidays: get('holidays'), minStaff: +get('minStaff'), weekdayMin, dateOverrides, shift: { label: get('shiftLabel') || 'General', start: get('start') || '09:00', end: get('end') || '18:00' }, active: true };
    store.upsert('duties', obj, `${id ? 'Updated' : 'Added'} ${brand?.name} ${process}.`);
  } else if (kind === 'assignment') {
    const dutyId = form.dataset.duty;
    const role = get('role');
    const obj = { id: id || 'a-' + Math.random().toString(36).slice(2, 8), empId: get('empId'), dutyId, role, allocation: role === 'backup' ? 0 : +get('allocation') };
    if (!id && cfg.assignments.some((a) => a.empId === obj.empId && a.dutyId === dutyId)) return toast('That person is already assigned to this process');
    store.upsert('assignments', obj, `${id ? 'Updated' : 'Added'} assignment for ${store.emp(obj.empId)?.name}.`);
  } else if (kind === 'pod') {
    const name = get('name');
    if (!name) return;
    store.upsert('pods', { id: id || store.newId('pod', name), name, leadId: get('leadId') || null }, `${id ? 'Updated' : 'Added'} pod ${name}.`);
  } else if (kind === 'holiday') {
    const date = get('date');
    if (cfg.holidays.some((h) => h.date === date)) return toast('A holiday already exists on that date');
    cfg.holidays.push({ date, name: get('name') });
    store.touch(`Added holiday ${get('name')} (${date}).`);
  } else if (kind === 'leave') {
    const from = get('from');
    const to = get('to') || from;
    if (to < from) return toast('End date is before start date');
    const status = get('status');
    store.upsert('leaves', { id: 'l-' + Math.random().toString(36).slice(2, 8), empId: get('empId'), type: get('type'), from, to, status, note: get('note'), requestedAt: new Date().toISOString().slice(0, 10) }, `Recorded ${get('type')} for ${store.emp(get('empId'))?.name} (${from} → ${to}, ${status}).`);
  }
  closeOv();
});

/* tooltips */
const tip = () => $('#tip');
let tipTarget = null;
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest('[data-tip]');
  if (t === tipTarget) return;
  tipTarget = t;
  if (!t) return (tip().style.display = 'none');
  const html = tipHTML(t);
  if (!html) return (tip().style.display = 'none');
  tip().innerHTML = html;
  tip().style.display = 'block';
  place(e);
});
document.addEventListener('mousemove', (e) => tipTarget && place(e));
document.addEventListener('mouseleave', () => (tip().style.display = 'none'), true);
document.addEventListener('scroll', () => { tip().style.display = 'none'; tipTarget = null; }, true);
function place(e) {
  const el = tip();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  let x = e.clientX + 14;
  let y = e.clientY + 16;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y + h > innerHeight - 8) y = e.clientY - h - 14;
  el.style.left = Math.max(8, x) + 'px';
  el.style.top = Math.max(8, y) + 'px';
}

function tipHTML(t) {
  const d = D();
  const { ctx, month, states, cov } = d.A;
  const kind = t.dataset.tip;
  if (kind === 'cell') {
    const emp = ctx.empById.get(t.dataset.emp);
    const i = month.index.get(t.dataset.date);
    if (!emp || i == null) return '';
    const c = states[emp.id][i];
    const word = c.s === 'W' ? 'Working' : STATE_META[c.s].label;
    let extra = '';
    if (c.s === 'W' && c.duties.length) extra = `<br><span class="tl">${c.duties.map((id) => esc(ctx.brandById.get(ctx.dutyById.get(id).brandId).name + ' ' + ctx.dutyById.get(id).process)).join(', ')}</span>`;
    if ((c.s === 'LV' || c.s === 'CO') && c.leave) extra = `<br><span class="tl">${esc(c.leave.type)}${c.leave.note ? ' — ' + esc(c.leave.note) : ''}</span>`;
    if (c.s === 'PH') extra = `<br><span class="tl">${esc(month.days[i].holiday)}</span>`;
    if (c.pin) extra += `<br><span class="tl">pinned by manager</span>`;
    if (d.causeCells.has(`${emp.id}|${t.dataset.date}`)) extra += `<br><b style="color:#fda29b">Leaves a process below minimum</b>`;
    return `<b>${esc(emp.name)}</b> · ${fmtDate(t.dataset.date)}<br>${esc(word)}${extra}`;
  }
  if (kind === 'cov') {
    const du = ctx.dutyById.get(t.dataset.duty);
    const i = month.index.get(t.dataset.date);
    if (!du) return '';
    const c = cov[du.id][i];
    if (!c.op) return `<b>${esc(ctx.brandById.get(du.brandId).name)} · ${esc(du.process)}</b><br>Closed ${fmtDate(t.dataset.date)}`;
    const nm = (id) => esc(ctx.empById.get(id)?.name.split(' ')[0]);
    return `<b>${esc(ctx.brandById.get(du.brandId).name)} · ${esc(du.process)}</b> · ${fmtDate(t.dataset.date)}<br>${c.supply} working / ${c.min} required<br><span class="tl">working: ${[...c.working.map(nm), ...c.covers.map((x) => nm(x) + ' ↗')].join(', ') || 'nobody'}${c.off.length ? `<br>off: ${c.off.map((o) => nm(o.empId) + ' (' + STATE_META[o.s].short + ')').join(', ')}` : ''}</span>`;
  }
  if (kind === 'day') {
    const day = month.days[month.index.get(t.dataset.date)];
    return `<b>${fmtDate(day.date)}</b>${day.holiday ? `<br>${esc(day.holiday)}` : ''}<br><span class="tl">click for the day snapshot</span>`;
  }
  if (kind === 'pulse') {
    const p = d.pulse[month.index.get(t.dataset.date)];
    return `<b>${fmtDate(p.day.date)}</b>${p.day.holiday ? ' · ' + esc(p.day.holiday) : ''}<br>${p.working} people working · ${p.op} processes<br>${p.gap ? `<b style="color:#fda29b">${p.gap} below minimum</b><br>` : ''}${p.covered} via backup · ${p.exact} exact`;
  }
  return '';
}

/* ───────────────────────── boot ───────────────────────── */

store.boot();
subscribe(render);
render();
window.__coverline = { store, D };
