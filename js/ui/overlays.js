// Drawers (inspectors) and modals (forms, publish gate, plan comparison).

import { S, D, roster, getRev } from '../store.js';
import { esc, icon, badge, avatar, sevIcon, WD3 } from './util.js';
import { STATE_META, CALENDARS, calendarPresetOf, dutyMin, dutyOperates } from '../engine/model.js';
import { applyPatches, effectOf } from '../engine/changes.js';
import { validate } from '../engine/validate.js';
import { fmtDate, fmtRanges, WEEKDAYS_LONG, MONTHS, parseISO } from '../engine/dates.js';
import { issueCard, suggestionsFor, liveEnv } from './views/issues.js';
import { dutyName } from './grid.js';

const WD2 = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const STATE_WORD = { W: 'Working', WO: 'Weekly off', PH: 'Public holiday', LV: 'On leave', CO: 'Comp-off', CL: 'Brand closed', UA: 'Unavailable' };
const STATE_BADGE = { W: 'info', WO: 'warn', PH: 'primary', LV: 'danger', CO: 'ok', CL: '', UA: '' };

const head = (title, sub, extra = '') => `<div class="drawer-h"><div class="grow"><div style="font-size:16px;font-weight:650">${title}</div><div class="muted" style="font-size:13px">${sub}</div></div>${extra}<button class="btn icon ghost" data-act="close" aria-label="Close">${icon('x')}</button></div>`;

function whatIf(patches) {
  const st = applyPatches({ cfg: S().cfg, roster: roster() }, patches);
  const v2 = validate(st.cfg, st.roster);
  const before = D().v;
  const e = effectOf(before, v2);
  const newIssues = v2.issues.filter((i) => i.severity === 'blocking' && !before.issues.some((b) => b.id === i.id));
  return { e, newIssues, v2 };
}

function effectLine(w) {
  if (w.e.newBlocking === 0) return `<div class="row" style="gap:6px">${badge('Valid', 'ok')}<span class="muted" style="font-size:12.5px">${w.e.resolved ? `closes ${w.e.resolved} gap-day${w.e.resolved > 1 ? 's' : ''}` : 'no new conflicts'}</span></div>`;
  return `<div class="row wrap" style="gap:6px">${badge(`Creates ${w.e.newBlocking} conflict${w.e.newBlocking > 1 ? 's' : ''}`, 'danger')}<span class="muted" style="font-size:12.5px">${esc(w.newIssues.slice(0, 2).map((i) => i.headline).join(' · '))}</span></div>`;
}

/* ───────────────────────── drawers ───────────────────────── */

function cellDrawer(empId, date) {
  const d = D();
  const { ctx, month, states, cov } = d.A;
  const emp = ctx.empById.get(empId);
  if (!emp) return '';
  const i = month.index.get(date);
  const cell = states[empId][i];
  const day = month.days[i];
  const myCovers = roster().covers.filter((c) => c.empId === empId && c.date === date);
  const pin = cell.pin;

  let reason = '';
  if (cell.s === 'W') reason = cell.duties.length ? `Scheduled on ${cell.duties.map((id) => ctx.dutyById.get(id).process).join(', ')}.` : 'Available (no primary duty — acts as floater / lead).';
  if (cell.s === 'WO') reason = pin === 'WO' ? 'Pinned by a manager.' : 'Placed by the generator to keep coverage and rest rules intact.';
  if (cell.s === 'LV' || cell.s === 'CO') reason = `${cell.leave?.type === 'sick' ? 'Sick leave' : cell.leave?.type === 'compoff' ? 'Comp-off' : 'Planned leave'} (approved)${cell.leave?.note ? ' — ' + cell.leave.note : ''}.`;
  if (cell.s === 'PH') reason = `${day.holiday}. None of ${emp.name.split(' ')[0]}'s processes operate today.`;
  if (cell.s === 'CL') reason = `All of ${emp.name.split(' ')[0]}'s processes are closed on ${WEEKDAYS_LONG[day.wd]}s — counts as the weekly rest.`;
  if (cell.s === 'UA') reason = `${emp.name.split(' ')[0]} is unavailable on ${WEEKDAYS_LONG[day.wd]}s (availability rule).`;
  if (cell.hw) reason += ` Works a public holiday — earns a comp-off.`;

  const dutyRows = cell.duties
    .map((id) => {
      const du = ctx.dutyById.get(id);
      const c = cov[id][i];
      const kind = c.status === 'gap' ? 'danger' : c.status === 'covered' ? 'warn' : c.status === 'exact' ? 'ok' : 'ok';
      return `<div class="res-row" data-act="duty-day" data-duty="${id}" data-date="${date}"><span class="brand-dot" style="background:${esc(ctx.brandById.get(du.brandId).color)}"></span><span class="grow"><b>${dutyName(ctx, du)}</b><div class="faint" style="font-size:12px">${c.working.length - 1 > 0 ? c.working.length - 1 + ' other' + (c.working.length - 1 > 1 ? 's' : '') + ' working' : 'working alone'}</div></span>${badge(`${c.supply}/${c.min}`, kind)}</div>`;
    })
    .join('');

  let edit = '';
  if (cell.s === 'W' || cell.s === 'WO') {
    const toWO = cell.s === 'W' ? whatIf([{ type: 'pin', empId, date, value: 'WO' }]) : null;
    const toW = cell.s === 'WO' ? whatIf([{ type: 'pin', empId, date, value: 'W' }]) : null;
    const opt = (label, sub, w, act, on) => `<div class="sugg ${on ? 'partial' : ''}" style="${on ? '' : ''}"><div class="grow"><div class="t">${label}</div><div class="d">${sub}</div><div class="eff">${effectLine(w)}</div></div><button class="btn sm ${w.e.newBlocking ? '' : 'primary'}" data-act="${act}" data-emp="${empId}" data-date="${date}">Apply</button></div>`;
    edit = `<div><div style="font-weight:650;margin-bottom:8px">Edit this day <span class="faint" style="font-weight:500">— validated before you commit</span></div><div class="col">${
      cell.s === 'W'
        ? opt('Make it a weekly off', 'Pins the day off; it survives regeneration.', toWO, 'pin-wo')
        : opt('Make it a working day', 'Cancels the weekly off. Grant a comp-off afterwards.', toW, 'pin-w')
    }${pin ? `<button class="btn sm" data-act="pin-clear" data-emp="${empId}" data-date="${date}" style="align-self:flex-start">${icon('lock')} Clear manual pin</button>` : ''}</div></div>`;
  }

  return `${head(esc(emp.name), `${fmtDate(date)} · ${esc(ctx.podById.get(emp.podId)?.name || '')} pod`, badge(STATE_WORD[cell.s], STATE_BADGE[cell.s]))}
  <div class="drawer-b">
    <div class="why">${esc(reason)}</div>
    ${dutyRows ? `<div><div style="font-weight:650;margin-bottom:6px">Processes covered today</div><div class="card"><div class="card-b flush">${dutyRows}</div></div></div>` : ''}
    ${myCovers.length ? `<div><div style="font-weight:650;margin-bottom:6px">Also covering</div><div class="card"><div class="card-b flush">${myCovers.map((c) => `<div class="res-row" data-act="duty-day" data-duty="${c.dutyId}" data-date="${date}">↗ <span class="grow">${dutyName(ctx, ctx.dutyById.get(c.dutyId))}</span>${c.auto ? badge('auto', '') : badge('manual', 'primary')}<button class="btn icon ghost" data-act="remove-cover" data-id="${c.id}" aria-label="Remove cover" style="color:var(--danger)">${icon('x')}</button></div>`).join('')}</div></div></div>` : ''}
    ${edit}
    <div class="row wrap"><button class="btn" data-act="leave-from-cell" data-emp="${empId}" data-date="${date}">${icon('umbrella')} Record absence…</button><button class="btn" data-act="open-emp" data-emp="${empId}">${icon('user')} Full month</button><button class="btn" data-act="simulate-emp" data-emp="${empId}">${icon('flask')} Simulate</button></div>
  </div>`;
}

function dutyDayDrawer(dutyId, date) {
  const d = D();
  const { ctx, month, states, cov } = d.A;
  const duty = ctx.dutyById.get(dutyId);
  if (!duty) return '';
  const i = month.index.get(date);
  const c = cov[dutyId][i];
  const day = month.days[i];
  const brand = ctx.brandById.get(duty.brandId);
  const statusBadge = { gap: badge('Below minimum', 'danger'), covered: badge('Met via backup', 'warn'), exact: badge('Exactly met', 'ok'), surplus: badge('Spare capacity', 'ok'), closed: badge('Closed', '') }[c.status];
  const person = (id, extra = '') => { const e = ctx.empById.get(id); return `<div class="res-row" data-act="cell" data-emp="${id}" data-date="${date}">${avatar(e.name, e.id)}<span class="grow">${esc(e.name)}</span>${extra}</div>`; };
  const working = c.working.map((id) => person(id, badge('Primary', 'info'))).join('') + c.covers.map((id) => person(id, badge('Cover ↗', 'warn'))).join('');
  const off = c.off.map((o) => person(o.empId, badge(STATE_WORD[o.s], STATE_BADGE[o.s]))).join('');
  const backups = (ctx.backupOf.get(dutyId) || []).filter((id) => !(ctx.primaryOf.get(dutyId) || []).includes(id));
  const bk = backups.map((id) => { const s = states[id][i].s; const used = c.covers.includes(id); return person(id, used ? badge('Covering', 'warn') : badge(s === 'W' ? 'Free' : STATE_WORD[s], s === 'W' ? 'ok' : STATE_BADGE[s])); }).join('');

  let sugg = '';
  if (c.status === 'gap') {
    const pseudo = { id: `GAPDAY:${dutyId}:${date}`, code: 'COVERAGE_GAP', dutyId, dates: [date], brandId: duty.brandId };
    const list = suggestionsFor(pseudo, liveEnv());
    sugg = `<div><div style="font-weight:650;margin-bottom:8px">${icon('zap')} Ways to resolve</div><div class="col">${
      list.length
        ? list.map((s) => `<div class="sugg ${s.tone}"><div class="grow"><div class="t">${esc(s.title)}</div><div class="d">${esc(s.detail)}</div><div class="eff">${s.effect.resolved ? badge('Closes the gap', 'ok') : badge('Does not close the gap', 'danger')}${s.effect.newBlocking ? badge(`Creates ${s.effect.newBlocking} conflict(s)`, 'danger') : badge('No new conflicts', 'ok')}</div></div><button class="btn sm ${s.tone === 'clean' ? 'primary' : ''}" data-act="apply-sugg" data-issue="${esc(pseudo.id)}" data-sid="${s.id}">${s.action ? 'Configure' : 'Apply'}</button></div>`).join('')
        : '<div class="muted">Nothing available automatically.</div>'
    }</div></div>`;
  }

  const cal = CALENDARS[calendarPresetOf(duty)]?.label || 'Custom calendar';
  return `${head(`<span class="row"><span class="brand-dot" style="background:${esc(brand.color)}"></span>${dutyName(ctx, duty)}</span>`, fmtDate(date) + (day.holiday ? ' · ' + esc(day.holiday) : ''), statusBadge)}
  <div class="drawer-b">
    <div class="row" style="gap:10px"><div class="stat"><b>${c.min}</b><span>required</span></div><div class="stat"><b style="color:${c.supply < c.min ? 'var(--danger)' : 'var(--ok)'}">${c.supply}</b><span>working</span></div><div class="stat"><b>${c.supply - c.min >= 0 ? '+' + (c.supply - c.min) : c.supply - c.min}</b><span>spare / short</span></div></div>
    ${sugg}
    <div><div style="font-weight:650;margin-bottom:6px">Working (${c.working.length + c.covers.length})</div><div class="card"><div class="card-b flush">${working || '<div class="empty" style="padding:14px">Nobody</div>'}</div></div></div>
    ${off ? `<div><div style="font-weight:650;margin-bottom:6px">Assigned but off (${c.off.length})</div><div class="card"><div class="card-b flush">${off}</div></div></div>` : ''}
    ${bk ? `<div><div style="font-weight:650;margin-bottom:6px">Designated backups</div><div class="card"><div class="card-b flush">${bk}</div></div></div>` : `<div class="hint-box">No backup is configured for this process.</div>`}
    <div class="card"><div class="card-b"><div style="font-weight:650;margin-bottom:6px">Requirement for ${esc(fmtDate(date, { noWeekday: true }))}</div><div class="row"><input type="number" min="0" max="20" value="${c.min}" id="dm-input" style="width:80px"><button class="btn" data-act="set-datemin" data-duty="${dutyId}" data-date="${date}">Set minimum for this date</button></div><div class="faint" style="font-size:12.5px;margin-top:6px">${esc(cal)} · normally min ${duty.minStaff}. A date override is validated instantly.</div></div></div>
    <div class="row"><button class="btn" data-act="edit-duty" data-id="${dutyId}">${icon('edit')} Edit process rules</button><button class="btn" data-act="open-brand" data-brand="${duty.brandId}">${icon('layers')} Brand view</button></div>
  </div>`;
}

function dayDrawer(date) {
  const d = D();
  const { ctx, month, states, cov } = d.A;
  const i = month.index.get(date);
  const day = month.days[i];
  const pulse = d.pulse[i];
  const byState = {};
  for (const e of ctx.employees) {
    const s = states[e.id][i].s;
    (byState[s] = byState[s] || []).push(e);
  }
  const attention = ctx.activeDuties.filter((du) => ['gap', 'covered'].includes(cov[du.id][i].status));
  const grp = (s) => (byState[s] || []).length ? `<div><div class="row" style="margin-bottom:6px"><b>${STATE_WORD[s]}</b>${badge(byState[s].length, STATE_BADGE[s])}</div><div class="row wrap" style="gap:6px">${byState[s].map((e) => `<span class="badge" style="cursor:pointer;padding:3px 9px" data-act="cell" data-emp="${e.id}" data-date="${date}">${esc(e.name)}</span>`).join('')}</div></div>` : '';
  return `${head(`${WEEKDAYS_LONG[day.wd]} ${day.dom} ${MONTHS[month.m - 1]}`, day.holiday ? `Public holiday · ${esc(day.holiday)}` : 'Working day snapshot')}
  <div class="drawer-b">
    <div class="row wrap" style="gap:10px"><div class="stat"><b>${pulse.working}</b><span>people working</span></div><div class="stat"><b>${pulse.op}</b><span>processes operating</span></div><div class="stat"><b style="color:${pulse.gap ? 'var(--danger)' : 'var(--ok)'}">${pulse.gap}</b><span>below minimum</span></div><div class="stat"><b>${pulse.covered}</b><span>via backup</span></div></div>
    ${attention.length ? `<div><div style="font-weight:650;margin-bottom:6px">Processes needing attention</div><div class="card"><div class="card-b flush">${attention.map((du) => `<div class="res-row" data-act="duty-day" data-duty="${du.id}" data-date="${date}"><span class="brand-dot" style="background:${esc(ctx.brandById.get(du.brandId).color)}"></span><span class="grow">${dutyName(ctx, du)}</span>${cov[du.id][i].status === 'gap' ? badge('Gap', 'danger') : badge('Backup cover', 'warn')}</div>`).join('')}</div></div></div>` : `<div class="banner ok">${icon('shield')}<div>Every operating process meets its minimum${pulse.covered ? ' (some through backup cover)' : ''}.</div></div>`}
    ${['WO', 'LV', 'CO', 'UA', 'PH'].map(grp).join('')}
    ${grp('W')}
  </div>`;
}

/* ───────────────────────── modals ───────────────────────── */

const modal = (title, body, foot, cls = '') => `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h"><h3>${esc(title)}</h3><button class="btn icon ghost right" data-act="close" aria-label="Close">${icon('x')}</button></div><div class="modal-b">${body}</div><div class="modal-f">${foot}</div></div>`;
const wdPick = (name, selected = []) => `<div class="wd-pick">${WD2.map((w, i) => `<label title="${WEEKDAYS_LONG[i]}"><input type="checkbox" name="${name}" value="${i}" ${selected.map(Number).includes(i) ? 'checked' : ''}><span>${w}</span></label>`).join('')}</div>`;
const field = (label, input, hint = '', cls = '') => `<div class="field ${cls}"><label>${label}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
const sel = (name, opts, val) => `<select name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const foot = (formId, label = 'Save') => `<button class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit" form="${formId}">${label}</button>`;

function employeeModal(id) {
  const cfg = S().cfg;
  const e = id ? cfg.employees.find((x) => x.id === id) : { name: '', title: 'Support Executive', podId: cfg.pods[0]?.id, weeklyOffs: 1, prefOffWeekdays: [], blockedWeekdays: [], workPattern: 'DAILY_EX_PH' };
  return modal(id ? 'Edit employee' : 'Add employee', `<form id="f-emp" data-form="employee" data-id="${id || ''}" class="form-grid">
    ${field('Full name', `<input type="text" name="name" required value="${esc(e.name)}" autofocus>`, '', 'full')}
    ${field('Title', `<input type="text" name="title" value="${esc(e.title || '')}">`)}
    ${field('Pod', sel('podId', [['', 'No pod'], ...cfg.pods.map((p) => [p.id, p.name])], e.podId))}
    ${field('Weekly offs per week', `<input type="number" name="weeklyOffs" min="0" max="3" value="${e.weeklyOffs ?? 1}">`, 'Rest days owed in every Mon–Sun week')}
    ${field('Work pattern', sel('workPattern', Object.entries(CALENDARS).map(([k, c]) => [k, c.label]), e.workPattern || 'DAILY_EX_PH'), 'Used only when the person has no primary process (floaters, leads)')}
    ${field('Preferred weekly-off days', wdPick('pref', e.prefOffWeekdays || []), 'Soft — honoured when coverage allows', 'full')}
    ${field('Cannot work on', wdPick('blocked', e.blockedWeekdays || []), 'Hard availability rule, every week', 'full')}
  </form>`, foot('f-emp', id ? 'Save changes' : 'Add employee'));
}

function brandModal(id) {
  const cfg = S().cfg;
  const b = id ? cfg.brands.find((x) => x.id === id) : { name: '', podId: cfg.pods[0]?.id, color: '#6366f1' };
  return modal(id ? 'Edit brand' : 'Add brand', `<form id="f-brand" data-form="brand" data-id="${id || ''}" class="form-grid">
    ${field('Brand name', `<input type="text" name="name" required value="${esc(b.name)}" autofocus>`, '', 'full')}
    ${field('Owning pod', sel('podId', [['', 'No pod'], ...cfg.pods.map((p) => [p.id, p.name])], b.podId))}
    ${field('Colour', `<input type="color" name="color" value="${esc(b.color)}" style="height:34px;width:100%;padding:2px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface)">`)}
  </form>`, foot('f-brand', id ? 'Save changes' : 'Add brand'));
}

function dutyModal(id, brandId) {
  const cfg = S().cfg;
  const du = id
    ? cfg.duties.find((x) => x.id === id)
    : { brandId, process: cfg.processes[0]?.code, weekdays: [...CALENDARS.MON_SAT_EX_PH.weekdays], holidays: 'off', minStaff: 1, weekdayMin: {}, dateOverrides: [], shift: { label: 'General', start: '09:00', end: '18:00' } };
  const brand = cfg.brands.find((b) => b.id === du.brandId);
  const preset = calendarPresetOf(du);
  const wmin = (i) => `<div class="field" style="gap:2px"><label style="text-align:center;font-size:11px">${WD2[i]}</label><input type="number" name="wmin${i}" min="0" max="20" placeholder="${du.minStaff}" value="${du.weekdayMin?.[i] ?? ''}" style="padding:0 4px;text-align:center"></div>`;
  return modal(id ? 'Edit process' : 'Add process', `<form id="f-duty" data-form="duty" data-id="${id || ''}" data-brand="${du.brandId}" class="form-grid">
    <div class="full muted">For <b>${esc(brand?.name || '')}</b></div>
    ${field('Process', sel('process', cfg.processes.map((p) => [p.code, `${p.code} · ${p.name}`]), du.process))}
    ${field('Minimum people working', `<input type="number" name="minStaff" min="0" max="20" value="${du.minStaff}">`, 'On every operating day, unless overridden below')}
    ${field('Operating calendar', `<select name="preset" data-on="cal-preset">${Object.entries(CALENDARS).map(([k, c]) => `<option value="${k}" ${preset === k ? 'selected' : ''}>${c.label}</option>`).join('')}<option value="CUSTOM" ${preset === 'CUSTOM' ? 'selected' : ''}>Custom…</option></select>`, '', 'full')}
    ${field('Operates on', wdPick('wd', du.weekdays.map((v, i) => (v ? i : null)).filter((x) => x !== null)))}
    ${field('Public holidays', sel('holidays', [['off', 'Closed on public holidays'], ['work', 'Operates on public holidays']], du.holidays))}
    ${field('Different minimum on specific weekdays', `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${[0, 1, 2, 3, 4, 5, 6].map(wmin).join('')}</div>`, 'Leave blank to use the default minimum', 'full')}
    ${field('Special dates', `<textarea name="dates" rows="3" placeholder="2027-01-15, 2, Winter Sale&#10;2027-01-26, 0, Client closed">${esc((du.dateOverrides || []).map((o) => `${o.date}, ${o.min}${o.note ? ', ' + o.note : ''}`).join('\n'))}</textarea>`, 'One per line: date, minimum, note. Minimum 0 closes the process that day; above 0 opens it even if it is normally closed.', 'full')}
    ${field('Shift', `<input type="text" name="shiftLabel" value="${esc(du.shift?.label || 'General')}">`)}
    <div class="field"><label>Hours</label><div class="row"><input type="time" name="start" value="${esc(du.shift?.start || '09:00')}"><span>–</span><input type="time" name="end" value="${esc(du.shift?.end || '18:00')}"></div></div>
  </form>`, foot('f-duty', id ? 'Save changes' : 'Add process'), 'lg');
}

function assignModal(id, dutyId) {
  const cfg = S().cfg;
  const a = id ? cfg.assignments.find((x) => x.id === id) : { dutyId, empId: cfg.employees[0]?.id, role: 'primary', allocation: 100 };
  const du = cfg.duties.find((d) => d.id === a.dutyId);
  const brand = cfg.brands.find((b) => b.id === du?.brandId);
  return modal(id ? 'Edit assignment' : 'Assign employee', `<form id="f-as" data-form="assignment" data-id="${id || ''}" data-duty="${a.dutyId}" class="form-grid">
    <div class="full muted">To <b>${esc(brand?.name || '')} · ${esc(du?.process || '')}</b></div>
    ${field('Employee', sel('empId', cfg.employees.map((e) => [e.id, e.name]), a.empId), '', 'full')}
    ${field('Role', sel('role', [['primary', 'Primary — counts toward coverage'], ['backup', 'Backup — can be called in to cover']], a.role))}
    ${field('Allocation %', `<input type="number" name="allocation" min="0" max="100" value="${a.allocation ?? 0}">`, 'Share of this person’s time (primary only)')}
  </form>`, foot('f-as', id ? 'Save' : 'Assign'));
}

function podModal(id) {
  const cfg = S().cfg;
  const p = id ? cfg.pods.find((x) => x.id === id) : { name: '', leadId: '' };
  return modal(id ? 'Edit pod' : 'Add pod', `<form id="f-pod" data-form="pod" data-id="${id || ''}" class="form-grid">
    ${field('Pod name', `<input type="text" name="name" required value="${esc(p.name)}" autofocus>`, '', 'full')}
    ${field('Pod lead', sel('leadId', [['', 'None'], ...cfg.employees.map((e) => [e.id, e.name])], p.leadId), '', 'full')}
  </form>`, foot('f-pod'));
}

function holidayModal() {
  return modal('Add public holiday', `<form id="f-hol" data-form="holiday" class="form-grid">${field('Date', `<input type="date" name="date" required>`)}${field('Name', `<input type="text" name="name" required placeholder="e.g. Diwali">`)}</form>`, foot('f-hol', 'Add holiday'));
}

function leaveModal(pre = {}) {
  const cfg = S().cfg;
  const m = D().A.month;
  return modal('Record absence', `<form id="f-lv" data-form="leave" class="form-grid">
    ${field('Employee', sel('empId', cfg.employees.map((e) => [e.id, e.name]), pre.empId || cfg.employees[0]?.id), '', 'full')}
    ${field('Type', sel('type', [['planned', 'Planned leave'], ['sick', 'Sick / emergency'], ['compoff', 'Comp-off']], pre.type || 'planned'))}
    ${field('Status', sel('status', [['approved', 'Approved — affects the roster now'], ['pending', 'Pending — preview impact first']], pre.status || 'approved'))}
    ${field('From', `<input type="date" name="from" required value="${pre.from || m.days[0].date}">`)}
    ${field('To', `<input type="date" name="to" required value="${pre.to || pre.from || m.days[0].date}">`)}
    ${field('Note', `<input type="text" name="note" placeholder="Optional">`, '', 'full')}
  </form>`, foot('f-lv', 'Save'));
}

function confirmModal({ title, body, act, id, label = 'Delete' }) {
  return modal(title, `<div>${body}</div>`, `<button class="btn" data-act="close">Cancel</button><button class="btn danger" data-act="${act}" data-id="${esc(id)}">${label}</button>`);
}

function publishModal() {
  const d = D();
  const { v } = d;
  const c = v.summary.count;
  const blocking = v.issues.filter((i) => i.severity === 'blocking').slice(0, 5);
  const body = c.blocking
    ? `<div class="banner bad">${icon('alert')}<div><b>${c.blocking} mandatory conflict${c.blocking > 1 ? 's are' : ' is'} still open.</b><div class="muted" style="font-size:13px">Publishing now would put an invalid roster in front of the team.</div></div></div>
       <ul class="items">${blocking.map((i) => `<li>${esc(i.headline)}</li>`).join('')}${c.blocking > 5 ? `<li class="faint">+${c.blocking - 5} more</li>` : ''}</ul>
       <div class="field"><label>Override reason <span class="faint">(recorded in the audit log)</span></label><textarea id="override-note" rows="3" placeholder="e.g. Client agreed reduced coverage on 12–13 Jan; backup being hired."></textarea></div>`
    : `<div class="banner ok">${icon('shield')}<div><b>All mandatory checks pass.</b><div class="muted" style="font-size:13px">${c.warning} warning${c.warning === 1 ? '' : 's'} · ${c.info} note${c.info === 1 ? '' : 's'}. Publishing locks the roster and notifies the team of any later change.</div></div></div>`;
  return modal('Publish roster', body, `<button class="btn" data-act="close">Cancel</button>${c.blocking ? `<button class="btn danger" data-act="publish" data-override="1">Publish with override</button>` : `<button class="btn primary" data-act="publish">${icon('send')} Publish</button>`}`);
}

function generateModal() {
  const plans = S().ui.plans || [];
  const cur = roster().strategy;
  const bestRes = plans.length ? plans.reduce((b, p) => (p.resilience > b.resilience ? p : b), plans[0]).strategy.id : null;
  const bestPref = plans.length ? plans.reduce((b, p) => (p.prefPct > b.prefPct ? p : b), plans[0]).strategy.id : null;
  const bestFair = plans.length ? plans.reduce((b, p) => (p.weekendSpread < b.weekendSpread ? p : b), plans[0]).strategy.id : null;
  const cards = plans
    .map((p) => `<div class="plan-card ${cur === p.strategy.id ? 'cur' : ''}"><div class="row"><b style="font-size:14.5px">${esc(p.strategy.label)}</b>${cur === p.strategy.id ? badge('Current', 'primary') : ''}</div><div class="muted" style="font-size:12.5px;min-height:54px">${esc(p.strategy.blurb)}</div>
      <div><div class="metric"><span class="muted">Blocking conflicts</span><b class="${p.blocking === 0 ? 'best' : ''}" style="${p.blocking ? 'color:var(--danger)' : ''}">${p.blocking}</b></div>
      <div class="metric"><span class="muted">Resilience</span><b class="${bestRes === p.strategy.id ? 'best' : ''}">${Math.round(p.resilience)}</b></div>
      <div class="metric"><span class="muted">Preferred days honoured</span><b class="${bestPref === p.strategy.id ? 'best' : ''}">${p.prefText}</b></div>
      <div class="metric"><span class="muted">Sunday-off spread</span><b class="${bestFair === p.strategy.id ? 'best' : ''}">${p.weekendSpread}</b></div>
      <div class="metric"><span class="muted">Backup covers used</span><b>${p.covers}</b></div></div>
      <button class="btn ${cur === p.strategy.id ? '' : 'primary'}" data-act="use-plan" data-id="${p.strategy.id}">${cur === p.strategy.id ? 'Regenerate with this' : 'Use this plan'}</button></div>`)
    .join('');
  return modal('Compare roster plans', `<div class="muted">Four strategies were generated for ${esc(S().month)} against the same rules and leaves. All meet mandatory coverage; they differ in what they optimise on top. <b>Manual pins and manual covers are kept.</b></div><div class="grid g2">${cards}</div>`, `<button class="btn" data-act="close">Close</button>`, 'lg');
}

/* ───────────────────────── entry ───────────────────────── */

export function renderOverlay() {
  const ui = S().ui;
  const dr = ui.drawer;
  const m = ui.modal;
  if (!dr && !m) return null;
  if (m) {
    let html = '';
    switch (m.type) {
      case 'employee': html = employeeModal(m.id); break;
      case 'brand': html = brandModal(m.id); break;
      case 'duty': html = dutyModal(m.id, m.brandId); break;
      case 'assignment': html = assignModal(m.id, m.dutyId); break;
      case 'pod': html = podModal(m.id); break;
      case 'holiday': html = holidayModal(); break;
      case 'leave': html = leaveModal(m.pre); break;
      case 'confirm': html = confirmModal(m); break;
      case 'publish': html = publishModal(); break;
      case 'generate': html = generateModal(); break;
      default: break;
    }
    return `<div class="scrim" data-act="close"></div>${html}`;
  }
  let html = '';
  if (dr.type === 'cell') html = cellDrawer(dr.empId, dr.date);
  if (dr.type === 'duty-day') html = dutyDayDrawer(dr.dutyId, dr.date);
  if (dr.type === 'day') html = dayDrawer(dr.date);
  return `<div class="scrim" data-act="close"></div><aside class="drawer" role="dialog" aria-modal="true">${html}</aside>`;
}
