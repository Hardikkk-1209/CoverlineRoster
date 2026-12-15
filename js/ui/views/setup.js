// Team & setup: every entity the scheduler uses is editable here — no code changes needed.

import { S, D } from '../../store.js';
import { esc, icon, badge, avatar, WD3 } from '../util.js';
import { CALENDARS, calendarPresetOf } from '../../engine/model.js';
import { fmtRanges, rangeDates, WEEKDAYS, parseISO, MONTHS } from '../../engine/dates.js';

const TABS = [
  ['employees', 'Employees', 'users'],
  ['brands', 'Brands & processes', 'layers'],
  ['pods', 'Pods', 'columns'],
  ['holidays', 'Holidays', 'calendar'],
  ['leaves', 'Leaves & comp-offs', 'umbrella'],
  ['rules', 'Rules & data', 'sliders'],
];

export function renderSetup() {
  const ui = S().ui;
  const tab = ui.setupTab;
  const tabs = `<div class="seg" style="flex-wrap:wrap">${TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="setup-tab" data-tab="${k}">${l}</button>`).join('')}</div>`;
  const body = { employees, brands, pods, holidays, leaves, rules }[tab]();
  return `<div class="content-inner"><div class="toolbar">${tabs}</div>${body}</div>`;
}

const addBtn = (act, label, extra = '') => `<button class="btn primary" data-act="${act}" ${extra}>${icon('plus')} ${label}</button>`;
const rowBtns = (editAct, delAct, id, extra = '') => `<div class="row" style="justify-content:flex-end;gap:4px">${extra}<button class="btn icon ghost" title="Edit" aria-label="Edit" data-act="${editAct}" data-id="${esc(id)}">${icon('edit')}</button><button class="btn icon ghost" title="Delete" aria-label="Delete" data-act="${delAct}" data-id="${esc(id)}" style="color:var(--danger)">${icon('trash')}</button></div>`;

/* ───────── employees ───────── */
function employees() {
  const { cfg } = D();
  const q = (S().ui.setupQ || '').toLowerCase();
  const list = cfg.employees.filter((e) => !q || e.name.toLowerCase().includes(q));
  const podName = (id) => cfg.pods.find((p) => p.id === id)?.name || '—';
  return `<div class="card"><div class="card-h"><h3>${cfg.employees.length} employees</h3><div class="search right" style="width:220px">${icon('search')}<input type="search" placeholder="Search…" value="${esc(S().ui.setupQ)}" data-on="setupq"></div>${addBtn('add-employee', 'Add employee')}</div>
  <div class="card-b flush" style="max-height:calc(100vh - 260px);overflow:auto"><table class="tbl"><thead><tr><th>Name</th><th>Pod</th><th>Assignments</th><th>Allocation</th><th>Weekly offs</th><th>Preferences & limits</th><th></th></tr></thead><tbody>${list
    .map((e) => {
      const as = cfg.assignments.filter((a) => a.empId === e.id);
      const prim = as.filter((a) => a.role !== 'backup');
      const alloc = prim.reduce((s, a) => s + (a.allocation || 0), 0);
      return `<tr><td><div class="row">${avatar(e.name, e.id)}<div><div style="font-weight:600">${esc(e.name)}${cfg.pods.some((p) => p.leadId === e.id) ? ' ' + badge('Pod lead', 'primary') : ''}</div><div class="faint" style="font-size:12px">${esc(e.title || '')}</div></div></div></td>
      <td>${esc(podName(e.podId))}</td><td>${prim.length} primary${as.length - prim.length ? ` · ${as.length - prim.length} backup` : ''}</td>
      <td>${prim.length ? badge(alloc + '%', alloc > 100 ? 'warn' : alloc === 100 ? 'ok' : '') : '<span class="faint">—</span>'}</td>
      <td>${e.weeklyOffs ?? 1} / week</td>
      <td style="font-size:12.5px">${(e.prefOffWeekdays || []).length ? `<span class="muted">Prefers</span> ${e.prefOffWeekdays.map((w) => WEEKDAYS[w]).join(', ')}` : ''}${(e.blockedWeekdays || []).length ? ` <span class="muted">· cannot work</span> ${e.blockedWeekdays.map((w) => WEEKDAYS[w]).join(', ')}` : ''}${!(e.prefOffWeekdays || []).length && !(e.blockedWeekdays || []).length ? '<span class="faint">—</span>' : ''}</td>
      <td>${rowBtns('edit-employee', 'del-employee', e.id, `<button class="btn sm ghost" data-act="open-emp" data-emp="${e.id}">View</button>`)}</td></tr>`;
    })
    .join('')}</tbody></table></div></div>`;
}

/* ───────── brands & processes ───────── */
function brands() {
  const { cfg, A } = D();
  const ctx = A.ctx;
  const q = (S().ui.setupQ || '').toLowerCase();
  const list = cfg.brands.filter((b) => !q || b.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="row" style="margin-bottom:14px"><div class="search" style="width:240px">${icon('search')}<input type="search" placeholder="Search brands…" value="${esc(S().ui.setupQ)}" data-on="setupq"></div><span class="muted">${cfg.brands.length} brands · ${cfg.duties.length} processes</span><div class="right">${addBtn('add-brand', 'Add brand')}</div></div>
  <div class="col" style="gap:14px">${list
    .map((b) => {
      const duties = cfg.duties.filter((d) => d.brandId === b.id);
      return `<div class="card"><div class="card-h"><span class="brand-dot" style="background:${esc(b.color)};width:12px;height:12px"></span><h3>${esc(b.name)}</h3><span class="faint">${esc(cfg.pods.find((p) => p.id === b.podId)?.name || 'No pod')} pod</span><div class="right row"><button class="btn sm" data-act="add-duty" data-brand="${b.id}">${icon('plus')} Process</button><button class="btn icon ghost" title="Edit brand" aria-label="Edit brand" data-act="edit-brand" data-id="${b.id}">${icon('edit')}</button><button class="btn icon ghost" title="Delete brand" aria-label="Delete brand" data-act="del-brand" data-id="${b.id}" style="color:var(--danger)">${icon('trash')}</button></div></div>
      <div class="card-b flush">${duties.length ? duties.map((du) => dutyBlock(du, cfg, ctx)).join('') : '<div class="empty">No processes yet.</div>'}</div></div>`;
    })
    .join('')}</div>`;
}

function dutyBlock(du, cfg, ctx) {
  const as = cfg.assignments.filter((a) => a.dutyId === du.id);
  const preset = calendarPresetOf(du);
  const cal = preset === 'CUSTOM' ? 'Custom: ' + du.weekdays.map((v, i) => (v ? WEEKDAYS[i] : null)).filter(Boolean).join(' ') + (du.holidays === 'work' ? ' + holidays' : '') : CALENDARS[preset].label;
  const extras = [];
  if (Object.keys(du.weekdayMin || {}).length) extras.push(Object.entries(du.weekdayMin).map(([w, n]) => `${WEEKDAYS[w]} ${n}`).join(', '));
  if ((du.dateOverrides || []).length) extras.push(`${du.dateOverrides.length} special date${du.dateOverrides.length > 1 ? 's' : ''}`);
  return `<div style="padding:12px 18px;border-bottom:1px solid var(--border)"><div class="row wrap"><span class="badge primary">${esc(du.process)}</span><span class="muted" style="font-size:12.5px">${esc(cal)}</span><span class="faint" style="font-size:12.5px">· min ${du.minStaff}${extras.length ? ' (' + esc(extras.join(' · ')) + ')' : ''} · ${esc(du.shift?.label || '')} ${esc(du.shift?.start || '')}–${esc(du.shift?.end || '')}</span>
  <div class="right row"><button class="btn sm" data-act="add-assign" data-duty="${du.id}">${icon('plus')} Assign</button><button class="btn icon ghost" title="Edit process" aria-label="Edit process" data-act="edit-duty" data-id="${du.id}">${icon('edit')}</button><button class="btn icon ghost" title="Delete process" aria-label="Delete process" data-act="del-duty" data-id="${du.id}" style="color:var(--danger)">${icon('trash')}</button></div></div>
  <div class="row wrap" style="margin-top:8px;gap:6px">${
    as.length
      ? as.map((a) => { const e = ctx.empById.get(a.empId); if (!e) return ''; return `<span class="assign" style="padding:4px 8px 4px 5px;gap:6px">${avatar(e.name, e.id)}<span style="font-weight:550">${esc(e.name)}</span>${a.role === 'backup' ? badge('Backup', '') : badge(a.allocation + '%', 'primary')}<button class="btn icon ghost" style="width:22px;height:22px" title="Edit" aria-label="Edit assignment" data-act="edit-assign" data-id="${a.id}">${icon('edit')}</button><button class="btn icon ghost" style="width:22px;height:22px;color:var(--danger)" title="Remove" aria-label="Remove assignment" data-act="del-assign" data-id="${a.id}">${icon('x')}</button></span>`; }).join('')
      : `<span class="badge danger">Nobody assigned</span>`
  }</div></div>`;
}

/* ───────── pods ───────── */
function pods() {
  const { cfg } = D();
  return `<div class="card"><div class="card-h"><h3>${cfg.pods.length} pods</h3><div class="right">${addBtn('add-pod', 'Add pod')}</div></div><div class="card-b flush"><table class="tbl"><thead><tr><th>Pod</th><th>Lead</th><th>People</th><th>Brands</th><th></th></tr></thead><tbody>${cfg.pods
    .map((p) => {
      const lead = cfg.employees.find((e) => e.id === p.leadId);
      return `<tr><td style="font-weight:600">${esc(p.name)}</td><td>${lead ? `<div class="row">${avatar(lead.name, lead.id)}${esc(lead.name)}</div>` : '<span class="faint">None</span>'}</td><td>${cfg.employees.filter((e) => e.podId === p.id).length}</td><td>${cfg.brands.filter((b) => b.podId === p.id).length}</td><td>${rowBtns('edit-pod', 'del-pod', p.id)}</td></tr>`;
    })
    .join('')}</tbody></table></div></div>`;
}

/* ───────── holidays ───────── */
function holidays() {
  const { cfg } = D();
  const list = [...cfg.holidays].sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="card"><div class="card-h"><h3>Public holidays</h3><span class="faint" style="font-size:12.5px">Apply to every brand whose calendar says “holidays off”</span><div class="right">${addBtn('add-holiday', 'Add holiday')}</div></div><div class="card-b flush"><table class="tbl"><thead><tr><th>Date</th><th>Day</th><th>Holiday</th><th></th></tr></thead><tbody>${list
    .map((h) => { const p = parseISO(h.date); return `<tr><td class="mono">${h.date}</td><td>${WEEKDAYS[(new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7]}</td><td style="font-weight:550">${esc(h.name)}</td><td><div class="row" style="justify-content:flex-end"><button class="btn icon ghost" title="Delete" aria-label="Delete" data-act="del-holiday" data-id="${h.date}" style="color:var(--danger)">${icon('trash')}</button></div></td></tr>`; })
    .join('')}</tbody></table></div></div>`;
}

/* ───────── leaves ───────── */
function leaves() {
  const { cfg, A } = D();
  const ctx = A.ctx;
  const list = [...cfg.leaves].sort((a, b) => b.from.localeCompare(a.from));
  const sk = { approved: 'ok', pending: 'warn', rejected: '' };
  const tl = { planned: 'Planned leave', sick: 'Sick / emergency', compoff: 'Comp-off' };
  return `<div class="card"><div class="card-h"><h3>Leave register</h3><span class="faint" style="font-size:12.5px">Only approved leave and comp-offs affect the roster</span><div class="right">${addBtn('add-leave', 'Add leave')}</div></div><div class="card-b flush"><table class="tbl"><thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Status</th><th>Note</th><th></th></tr></thead><tbody>${list
    .map((l) => { const e = ctx.empById.get(l.empId); return `<tr><td><div class="row">${e ? avatar(e.name, e.id) : ''}<span style="font-weight:550">${esc(e?.name || 'Removed')}</span></div></td><td>${tl[l.type] || l.type}</td><td>${fmtRanges(rangeDates(l.from, l.to))}</td><td>${badge(l.status[0].toUpperCase() + l.status.slice(1), sk[l.status])}</td><td class="muted">${esc(l.note || '')}</td><td><div class="row" style="justify-content:flex-end;gap:4px">${l.status === 'pending' ? `<button class="btn sm" data-act="open-leave" data-id="${l.id}">Review impact</button>` : ''}<button class="btn icon ghost" title="Delete" aria-label="Delete" data-act="del-leave" data-id="${l.id}" style="color:var(--danger)">${icon('trash')}</button></div></td></tr>`; })
    .join('')}</tbody></table></div></div>`;
}

/* ───────── rules & data ───────── */
function rules() {
  const { cfg } = D();
  const s = cfg.settings;
  const num = (k, label, hint, min = 0, max = 99) => `<div class="field"><label>${label}</label><input type="number" min="${min}" max="${max}" value="${s[k]}" data-on="setting" data-key="${k}"><span class="hint">${hint}</span></div>`;
  return `<div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h"><h3>Scheduling rules</h3><span class="faint" style="font-size:12.5px">Mandatory constraints applied to every employee</span></div><div class="card-b form-grid">
      ${num('maxConsecutive', 'Max consecutive working days', 'A rest day is forced after this many.', 3, 10)}
      ${num('maxCoversPerDay', 'Max covers per backup per day', 'Extra processes one backup may absorb.', 1, 5)}
      ${num('maxShiftSpanHours', 'Max shift span (hours)', 'Earliest start → latest end in one day.', 6, 24)}
      ${num('weekendFairnessTolerance', 'Fairness tolerance (Sundays)', 'Allowed gap before flagging.', 0, 5)}
    </div></div>
    <div class="card"><div class="card-h"><h3>Process types</h3></div><div class="card-b col">
      ${cfg.processes.map((p) => `<div class="row"><span class="badge primary">${esc(p.code)}</span><span class="grow">${esc(p.name)}</span><button class="btn icon ghost" style="color:var(--danger)" aria-label="Remove process type" data-act="del-ptype" data-id="${esc(p.code)}">${icon('trash')}</button></div>`).join('')}
      <div class="row"><input type="text" id="ptype-code" placeholder="Code" style="width:90px"><input type="text" id="ptype-name" placeholder="Name"><button class="btn" data-act="add-ptype">${icon('plus')} Add</button></div>
    </div></div>
    <div class="card" style="grid-column:1/-1"><div class="card-h"><h3>Data</h3><span class="faint" style="font-size:12.5px">Everything is stored in this browser. Export to back up or move to another machine.</span></div><div class="card-b row wrap" style="gap:10px">
      <button class="btn" data-act="export-json">${icon('download')} Export JSON</button>
      <label class="btn" style="cursor:pointer">${icon('upload')} Import JSON<input type="file" accept="application/json" data-on="import" style="display:none"></label>
      <button class="btn" data-act="export-csv">${icon('download')} Roster CSV</button>
      <button class="btn danger right" data-act="reset-sample">${icon('refresh')} Restore sample data</button>
    </div></div>
  </div>`;
}
