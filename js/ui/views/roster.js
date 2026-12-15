import { S, D, roster } from '../../store.js';
import { esc, icon, badge, avatar, sevIcon } from '../util.js';
import { CALENDARS, calendarPresetOf, STATE_META } from '../../engine/model.js';
import { fmtDate, fmtRanges, monthLabel, WEEKDAYS } from '../../engine/dates.js';
import { employeeStats } from '../../engine/analytics.js';
import { emptyArt } from '../util.js';
import { dayHeaders, empRow, groupRow, dutyRow, coverIndex, legendRoster, legendCoverage, dutyName } from '../grid.js';

const TABS = [
  ['calendar', 'Calendar'],
  ['company', 'Company grid'],
  ['pod', 'Pod'],
  ['brand', 'Brand'],
  ['process', 'Process'],
  ['employee', 'Employee'],
];

const sel = (key, options, value, label) =>
  `<label class="row" style="gap:6px"><span class="muted" style="font-size:12.5px">${label}</span><select data-on="sel" data-key="${key}" style="width:auto;min-width:170px">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

export function renderRoster() {
  const ui = S().ui;
  const d = D();
  const tab = ui.rosterTab;
  const { ctx } = d.A;
  const toolbar = `<div class="toolbar">
    <div class="seg" role="tablist">${TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="roster-tab" data-tab="${k}" role="tab">${l}</button>`).join('')}</div>
    ${tabSelector(tab, ui, d)}
    ${tab !== 'employee' && tab !== 'calendar' ? `<div class="search" style="width:200px">${icon('search')}<input type="search" placeholder="Find person…" value="${esc(ui.rosterQ)}" data-on="rosterq"></div>` : ''}
    <div class="right row"><button class="btn sm" data-act="export-csv">${icon('download')} CSV</button></div>
  </div>`;
  let body;
  if (tab === 'calendar') body = calendarView(d, ui);
  else if (tab === 'company') body = companyView(d, ui);
  else if (tab === 'pod') body = podView(d, ui);
  else if (tab === 'brand') body = brandView(d, ui);
  else if (tab === 'process') body = processView(d, ui);
  else body = employeeView(d, ui);
  return `<div class="content-inner">${toolbar}${body}</div>`;
}

function tabSelector(tab, ui, d) {
  const { ctx } = d.A;
  if (tab === 'pod') return sel('pod', S().cfg.pods.map((p) => [p.id, p.name + ' pod']), ui.sel.pod || S().cfg.pods[0]?.id, 'Pod');
  if (tab === 'brand') return sel('brand', [...ctx.brandById.values()].sort((a, b) => a.name.localeCompare(b.name)).map((b) => [b.id, b.name]), ui.sel.brand || [...ctx.brandById.keys()][0], 'Brand');
  if (tab === 'process') return sel('process', S().cfg.processes.map((p) => [p.code, `${p.code} · ${p.name}`]), ui.sel.process, 'Process');
  if (tab === 'employee') return sel('emp', ctx.employees.map((e) => [e.id, e.name]), ui.sel.emp || ctx.employees[0].id, 'Employee');
  return '';
}

const gridCtx = (d, ui) => ({ D: d, covers: coverIndex(roster()), q: (ui.rosterQ || '').toLowerCase().trim(), selKey: ui.drawer?.type === 'cell' ? `${ui.drawer.empId}|${ui.drawer.date}` : null });

function wrap(d, headLabel, rows, extraFoot = '') {
  return `<div class="card"><div class="gridwrap" data-scroll="roster"><table class="rg">${dayHeaders(d.A.month, headLabel)}<tbody>${rows}${extraFoot}</tbody></table></div></div><div style="margin-top:12px">${legendRoster()}</div>`;
}

function footer(d) {
  const { month } = d.A;
  const cells = (fn, cls = '') => month.days.map((day) => `<td class="${cls}">${fn(day, d.pulse[day.i])}</td>`).join('');
  return `<tr class="summary"><td class="stick">People working</td>${cells((day, p) => p.working)}</tr>
  <tr class="summary"><td class="stick">Processes below minimum</td>${cells((day, p) => (p.gap ? `<span style="color:var(--danger)">${p.gap}</span>` : '<span class="faint">·</span>'))}</tr>`;
}


/* ───────────────── calendar (pastel day cards) ───────────────── */
function calendarView(d, ui) {
  const { ctx, month, states } = d.A;
  const today = new Date().toISOString().slice(0, 10);
  const emps = ctx.employees;
  let gapDays = 0, leaveDays = 0, opDays = 0;
  const shares = d.pulse.filter((p) => p.op).map((p) => (p.exact + p.covered) / p.op).sort((a, b) => a - b);
  const median = shares.length ? shares[Math.floor(shares.length / 2)] : 0;
  const cards = month.days.map((day) => {
    const p = d.pulse[day.i];
    let work = 0, off = 0;
    const away = [];
    for (const e of emps) {
      const s = states[e.id][day.i].s;
      if (s === 'W') work++;
      else if (s === 'LV' || s === 'CO') away.push(e);
      else off++;
    }
    leaveDays += away.length;
    if (p.op) opDays++;
    if (p.gap) gapDays++;
    const tight = p.op ? (p.exact + p.covered) / p.op : 0;
    let tone, status;
    if (!p.op) [tone, status] = ['closed', 'Closed'];
    else if (p.gap) [tone, status] = ['pink', `${p.gap} short`];
    else if (day.holiday) [tone, status] = ['yel', 'Holiday'];
    else if (day.isSun) [tone, status] = ['grey', 'Sunday'];
    else if (tight > median) [tone, status] = ['lav', 'Tight'];
    else [tone, status] = ['white', 'Covered'];
    const filled = p.op ? Math.round(((p.op - p.gap) / p.op) * 5) : 0;
    const dashes = Array.from({ length: 5 }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('');
    const avs = away.slice(0, 3).map((e) => avatar(e.name, e.id)).join('');
    const sub = day.holiday ? esc(day.holiday) : p.op ? `${work} working · ${off} off` : 'Brands closed';
    const foot = away.length ? `<span class="avs">${avs}</span><span class="dc-note">${away.length} on leave</span>` : `<span class="dc-note">${p.op ? 'Full strength' : '—'}</span>`;
    return `<button class="dc ${tone}${day.date === today ? ' today' : ''}" style="--k:${day.i}" data-act="day" data-date="${day.date}" data-tip="day">
      <div class="dc-top"><div><b>${day.dom}</b><span>${WEEKDAYS[day.wd]}</span></div><span class="dc-chip" title="${status}">${p.gap ? icon('alert') : icon('check')}</span></div>
      <div class="dc-sub">${sub}</div><div class="dashes">${dashes}</div><div class="dc-foot">${foot}</div></button>`;
  });
  const blanks = Array.from({ length: month.days[0].wd }, () => '<div class="dc out"></div>').join('');
  const stat = (n, l, cls) => `<div class="cs ${cls}"><span>${l}</span><b>${n}</b></div>`;
  return `<div class="cal-head"><div><div class="faint">Roster calendar</div><h2>${monthLabel(S().month)}</h2></div>
    <div class="cal-stats">${stat(opDays, 'Operating days', '')}${stat(gapDays, 'Days with a gap', gapDays ? 'bad' : '')}${stat(leaveDays, 'Leave person-days', '')}</div></div>
    <div class="dcal"><div class="dh">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div><div class="dgrid">${blanks}${cards.join('')}</div></div>
    <div class="legend" style="margin-top:16px"><span><i class="sw" style="background:var(--pc-pink)"></i>Gap</span><span><i class="sw" style="background:var(--pc-yel)"></i>Holiday</span><span><i class="sw" style="background:var(--pc-lav)"></i>Tighter than the month's median</span><span><i class="sw" style="background:var(--surface);border:1px solid var(--border-strong)"></i>Comfortable</span><span><i class="sw" style="background:var(--pc-grey)"></i>Sunday</span><span class="faint">dashes = share of processes meeting minimum · click a day for details</span></div>`;
}

/* ───────────────── company ───────────────── */
function companyView(d, ui) {
  const g = gridCtx(d, ui);
  const { ctx } = d.A;
  const pods = S().cfg.pods;
  let rows = '';
  const dutyPod = (dutyId) => ctx.brandById.get(ctx.dutyById.get(dutyId).brandId)?.podId;
  for (const pod of [...pods, { id: null, name: 'Unassigned' }]) {
    const emps = ctx.employees.filter((e) => (e.podId || null) === pod.id).sort((a, b) => (b.title === 'Pod Lead') - (a.title === 'Pod Lead') || a.name.localeCompare(b.name));
    if (!emps.length) continue;
    const gaps = [...d.gapByDuty].filter((k) => dutyPod(k.split('|')[0]) === pod.id).length;
    const lead = pod.leadId ? ctx.empById.get(pod.leadId) : null;
    const html = `<div class="row"><span style="font-weight:700">${esc(pod.name)}</span><span class="faint" style="font-weight:500">${emps.length} people${lead ? ' · lead ' + esc(lead.name) : ''}</span>${gaps ? badge(gaps + ' gap-day' + (gaps > 1 ? 's' : ''), 'danger') : ''}</div>`;
    rows += groupRow(d.A.month, html);
    for (const e of emps) rows += empRow(e, g, { hidePod: true, tag: e.id === pod.leadId ? badge('Lead', 'primary') : '' });
  }
  return wrap(d, 'Employee', rows, footer(d));
}

/* ───────────────── pod ───────────────── */
function podView(d, ui) {
  const { ctx } = d.A;
  const pod = ctx.podById.get(ui.sel.pod || S().cfg.pods[0]?.id);
  if (!pod) return '<div class="empty">No pods configured.</div>';
  const g = gridCtx(d, ui);
  const lead = ctx.empById.get(pod.leadId);
  const emps = ctx.employees.filter((e) => e.podId === pod.id).sort((a, b) => (b.id === pod.leadId) - (a.id === pod.leadId) || a.name.localeCompare(b.name));
  const brands = [...ctx.brandById.values()].filter((b) => b.podId === pod.id);
  const duties = ctx.activeDuties.filter((du) => brands.some((b) => b.id === du.brandId));
  const gapDays = duties.reduce((n, du) => n + d.A.cov[du.id].filter((c) => c.status === 'gap').length, 0);
  const head = `<div class="card" style="margin-bottom:14px"><div class="card-b row" style="gap:18px;flex-wrap:wrap">
    ${lead ? avatar(lead.name, lead.id, 'lg') : ''}
    <div class="grow"><div style="font-size:16px;font-weight:650">${esc(pod.name)} pod</div><div class="muted">${lead ? 'Led by <b>' + esc(lead.name) + '</b>' : 'No lead assigned'} · ${emps.length} people · ${brands.length} brands · ${duties.length} processes</div></div>
    <div class="stat"><b>${gapDays}</b><span>gap-days in pod brands</span></div>
  </div></div>`;
  let rows = groupRow(d.A.month, `<span style="font-weight:700">Coverage for the pod's brands</span>`);
  for (const du of duties.sort((a, b) => ctx.brandById.get(a.brandId).name.localeCompare(ctx.brandById.get(b.brandId).name))) rows += dutyRow(du, d, 'coverage');
  rows += groupRow(d.A.month, `<span style="font-weight:700">Team</span>`);
  for (const e of emps) rows += empRow(e, g, { hidePod: true, tag: e.id === pod.leadId ? badge('Lead', 'primary') : '' });
  return head + wrap(d, 'Pod schedule', rows, footer(d));
}

/* ───────────────── brand ───────────────── */
function brandView(d, ui) {
  const { ctx } = d.A;
  const brand = ctx.brandById.get(ui.sel.brand || [...ctx.brandById.keys()][0]);
  if (!brand) return '<div class="empty">No brands.</div>';
  const g = gridCtx(d, ui);
  g.q = '';
  const duties = ctx.activeDuties.filter((du) => du.brandId === brand.id);
  const prim = new Set();
  const back = new Set();
  duties.forEach((du) => {
    (ctx.primaryOf.get(du.id) || []).forEach((x) => prim.add(x));
    (ctx.backupOf.get(du.id) || []).forEach((x) => back.add(x));
  });
  const R = d.R.perBrand[brand.id];
  const lab = R?.label;
  const head = `<div class="card" style="margin-bottom:14px"><div class="card-b">
    <div class="row wrap" style="gap:14px">
      <span class="brand-dot" style="background:${brand.color};width:14px;height:14px"></span>
      <div class="grow"><div style="font-size:16px;font-weight:650">${esc(brand.name)}</div>
      <div class="muted">${ctx.podById.get(brand.podId)?.name ?? '—'} pod · ${prim.size} employee${prim.size === 1 ? '' : 's'}${back.size ? ` · ${back.size} backup${back.size === 1 ? '' : 's'}` : ' · no backup configured'}</div></div>
      ${R ? badge(`Resilience: ${lab}`, lab === 'Robust' ? 'ok' : lab === 'Backed' ? 'info' : lab === 'At risk' ? 'danger' : 'warn') : ''}
      <button class="btn sm" data-act="edit-brand" data-id="${brand.id}">${icon('edit')} Edit</button>
    </div>
    <div class="grid g3" style="margin-top:14px">${duties
      .map((du) => {
        const ps = (ctx.primaryOf.get(du.id) || []).map((id) => ctx.empById.get(id)?.name).join(', ') || '<span style="color:var(--danger)">nobody</span>';
        const bs = (ctx.backupOf.get(du.id) || []).map((id) => ctx.empById.get(id)?.name).join(', ');
        const cal = CALENDARS[calendarPresetOf(du)]?.short || 'Custom';
        return `<div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px"><div class="row"><b>${esc(du.process)}</b><span class="faint">${esc(du.shift?.label || '')}</span><span class="right">${badge(cal, 'primary')}</span></div><div style="font-size:12.5px;margin-top:4px">Min <b>${du.minStaff}</b>${Object.keys(du.weekdayMin || {}).length ? ' (varies by weekday)' : ''}${(du.dateOverrides || []).length ? ` · ${du.dateOverrides.length} special date${du.dateOverrides.length > 1 ? 's' : ''}` : ''}</div><div class="muted" style="font-size:12.5px">${ps}</div>${bs ? `<div class="faint" style="font-size:12px">Backup: ${esc(bs)}</div>` : ''}</div>`;
      })
      .join('')}</div></div></div>`;
  let rows = groupRow(d.A.month, `<span style="font-weight:700">Daily coverage vs requirement</span>`);
  for (const du of duties) rows += dutyRow(du, d, 'coverage', { short: true, sub: 'people working / min' });
  rows += groupRow(d.A.month, `<span style="font-weight:700">People</span>`);
  for (const id of prim) rows += empRow(ctx.empById.get(id), g, { sub: 'Primary' });
  for (const id of back) if (!prim.has(id)) rows += empRow(ctx.empById.get(id), g, { sub: 'Backup' });
  return head + wrap(d, 'Brand schedule', rows);
}

/* ───────────────── process ───────────────── */
function processView(d, ui) {
  const { ctx } = d.A;
  const code = ui.sel.process || 'CS';
  const g = gridCtx(d, ui);
  const duties = ctx.activeDuties.filter((du) => du.process === code).sort((a, b) => ctx.brandById.get(a.brandId).name.localeCompare(ctx.brandById.get(b.brandId).name));
  const proc = S().cfg.processes.find((p) => p.code === code);
  const staff = new Set();
  duties.forEach((du) => (ctx.primaryOf.get(du.id) || []).forEach((x) => staff.add(x)));
  const gaps = duties.reduce((n, du) => n + d.A.cov[du.id].filter((c) => c.status === 'gap').length, 0);
  const head = `<div class="card" style="margin-bottom:14px"><div class="card-b row wrap" style="gap:18px">
    <div class="grow"><div style="font-size:16px;font-weight:650">${esc(proc?.name || code)}</div><div class="muted">${duties.length} brand${duties.length === 1 ? '' : 's'} run this process · ${staff.size} people staff it</div></div>
    <div class="stat"><b>${duties.length}</b><span>brands</span></div><div class="stat"><b>${staff.size}</b><span>people</span></div><div class="stat"><b style="color:${gaps ? 'var(--danger)' : 'var(--ok)'}">${gaps}</b><span>gap-days</span></div>
  </div></div>`;
  let rows = '';
  for (const du of duties) {
    rows += dutyRow(du, d, 'coverage', { sub: CALENDARS[calendarPresetOf(du)]?.short || 'Custom' });
    for (const id of ctx.primaryOf.get(du.id) || []) rows += empRow(ctx.empById.get(id), g, { sub: 'Assigned ' + (S().cfg.assignments.find((a) => a.empId === id && a.dutyId === du.id)?.allocation ?? 0) + '%', hidePod: true });
  }
  return head + wrap(d, `${code} schedule`, rows || '', '');
}

/* ───────────────── employee ───────────────── */
function employeeView(d, ui) {
  const { ctx, month, states, cov } = d.A;
  const empId = ui.sel.emp || ctx.employees[0].id;
  const emp = ctx.empById.get(empId);
  if (!emp) return '<div class="empty">Select an employee.</div>';
  const st = employeeStats(d.cfg, roster(), d.A, empId);
  const pod = ctx.podById.get(emp.podId);
  const lead = ctx.empById.get(pod?.leadId);
  const assigns = S().cfg.assignments.filter((a) => a.empId === empId);
  const total = assigns.filter((a) => a.role !== 'backup').reduce((s, a) => s + (a.allocation || 0), 0);
  const covers = roster().covers.filter((c) => c.empId === empId);

  // dependency: duty-days where this person is the only thing standing between coverage and a gap
  const critical = [];
  for (const du of ctx.primaryDutiesOf.get(empId) || []) {
    const dates = [];
    cov[du.id].forEach((c, i) => c.op && c.min > 0 && c.supply === c.min && c.working.includes(empId) && c.working.length + c.covers.length === c.min && dates.push(month.days[i].date));
    if (dates.length) critical.push({ du, dates });
  }
  const issues = d.v.issues.filter((i) => i.severity !== 'info' && (i.emps.includes(empId)));

  const head = `<div class="card" style="margin-bottom:14px"><div class="card-b row wrap" style="gap:18px;align-items:flex-start">
    ${avatar(emp.name, emp.id, 'lg')}
    <div class="grow" style="min-width:260px"><div style="font-size:18px;font-weight:650">${esc(emp.name)}</div>
      <div class="muted">${esc(emp.title || 'Employee')} · ${esc(pod?.name || 'No pod')} pod${lead && lead.id !== emp.id ? ' · reports to ' + esc(lead.name) : ''}</div>
      <div class="row wrap" style="margin-top:10px;gap:6px">${assigns
        .map((a) => {
          const du = ctx.dutyById.get(a.dutyId);
          if (!du) return '';
          const b = ctx.brandById.get(du.brandId);
          return `<span class="badge ${a.role === 'backup' ? '' : 'primary'}" title="${a.role === 'backup' ? 'Designated backup' : 'Primary · ' + a.allocation + '% allocation'}"><i class="brand-dot" style="background:${b.color};width:8px;height:8px"></i>${esc(b.name)} · ${esc(du.process)}${a.role === 'backup' ? ' · backup' : ' · ' + a.allocation + '%'}</span>`;
        })
        .join('') || '<span class="faint">No assignments — acts as floater / lead.</span>'}${total > 100 ? badge(`${total}% allocated`, 'warn') : ''}</div>
      <div class="faint" style="font-size:12.5px;margin-top:8px">${emp.weeklyOffs ?? 1} weekly off${(emp.weeklyOffs ?? 1) === 1 ? '' : 's'} / week${(emp.prefOffWeekdays || []).length ? ' · prefers ' + emp.prefOffWeekdays.map((w) => WEEKDAYS[w]).join(', ') : ''}${(emp.blockedWeekdays || []).length ? ' · cannot work ' + emp.blockedWeekdays.map((w) => WEEKDAYS[w]).join(', ') : ''}</div>
    </div>
    <div class="row wrap" style="gap:8px">
      <div class="stat"><b>${st.W}</b><span>working days</span></div><div class="stat"><b>${st.WO}</b><span>weekly offs</span></div>
      <div class="stat"><b>${st.PH}</b><span>holidays off</span></div><div class="stat"><b>${st.LV + st.CO}</b><span>leave / comp-off</span></div>
      <div class="stat"><b>${st.longest}</b><span>longest streak</span></div>${st.hw ? `<div class="stat"><b>${st.hw}</b><span>holidays worked</span></div>` : ''}${st.covers ? `<div class="stat"><b>${st.covers}</b><span>covers given</span></div>` : ''}
    </div>
  </div></div>`;

  // calendar
  const first = month.days[0];
  const lead0 = first.wd;
  let cal = WEEKDAYS.map((w) => `<div class="h">${w}</div>`).join('');
  for (let i = 0; i < lead0; i++) cal += `<div class="d out"></div>`;
  for (const day of month.days) {
    const c = states[empId][day.i];
    const my = roster().covers.filter((x) => x.empId === empId && x.date === day.date);
    let note = '';
    if (c.s === 'W') note = c.duties.map((id) => ctx.dutyById.get(id)?.process).filter(Boolean).join(' · ') || 'Available';
    else if (c.s === 'LV' || c.s === 'CO') note = c.leave?.type === 'sick' ? 'Sick leave' : c.leave?.note || STATE_META[c.s].label;
    else if (c.s === 'PH') note = day.holiday;
    else if (c.s === 'CL') note = 'Brands closed';
    else note = c.pin ? 'Pinned' : '';
    if (my.length) note += `<br><span style="color:var(--primary);font-weight:600">↗ covers ${my.map((x) => ctx.brandById.get(ctx.dutyById.get(x.dutyId).brandId).name.split(' ')[0] + ' ' + ctx.dutyById.get(x.dutyId).process).join(', ')}</span>`;
    if (c.hw) note += `<br><span style="color:var(--c-ph-ink);font-weight:600">★ ${esc(day.holiday)} · comp-off</span>`;
    const label = c.s === 'W' ? 'Working' : STATE_META[c.s].label;
    cal += `<div class="d ${c.s}" data-act="cell" data-emp="${empId}" data-date="${day.date}" data-tip="cell" tabindex="0"><div class="row"><span class="n">${day.dom}</span>${day.holiday ? `<span style="margin-left:auto;font-size:10px">${icon('sparkles')}</span>` : ''}</div><div class="s">${esc(label.toUpperCase())}</div><div class="x">${note}</div></div>`;
  }

  const side = `<div class="col" style="gap:14px">
    <div class="card"><div class="card-h"><h3>What depends on ${esc(emp.name.split(' ')[0])}</h3></div><div class="card-b">${
      critical.length
        ? `<div class="col" style="gap:10px">${critical.map(({ du, dates }) => `<div><div style="font-weight:600">${dutyName(ctx, du)}</div><div class="muted" style="font-size:12.5px">Sole cover on ${dates.length} day${dates.length > 1 ? 's' : ''} — ${fmtRanges(dates)}</div></div>`).join('')}<button class="btn" data-act="simulate-emp" data-emp="${empId}">${icon('flask')} Simulate an absence</button></div>`
        : `<div class="muted">Coverage keeps a spare person on every day this person works.</div><div class="sp"></div><button class="btn" data-act="simulate-emp" data-emp="${empId}">${icon('flask')} Simulate an absence</button>`
    }</div></div>
    ${covers.length ? `<div class="card"><div class="card-h"><h3>Covering for others</h3></div><div class="card-b flush">${covers.map((c) => { const du = ctx.dutyById.get(c.dutyId); return `<div class="res-row" data-act="duty-day" data-duty="${c.dutyId}" data-date="${c.date}"><span class="brand-dot" style="background:${ctx.brandById.get(du.brandId).color}"></span><span class="grow">${dutyName(ctx, du)}</span><span class="muted">${fmtDate(c.date)}</span></div>`; }).join('')}</div></div>` : ''}
    <div class="card"><div class="card-h"><h3>Open issues</h3></div><div class="card-b flush">${issues.length ? issues.map((i) => `<div class="attn" data-act="goto-issue" data-id="${esc(i.id)}">${sevIcon(i.severity)}<div class="grow" style="font-size:13px"><b>${esc(i.headline)}</b></div></div>`).join('') : '<div class="empty" style="padding:18px">None 🎉</div>'}</div></div>
  </div>`;

  return `${head}<div class="grid g-main"><div class="card"><div class="card-h"><h3>${esc(emp.name.split(' ')[0])}'s month</h3><span class="faint">click a day to edit</span></div><div class="card-b"><div class="cal">${cal}</div></div></div>${side}</div><div style="margin-top:12px">${legendRoster()}</div>`;
}
