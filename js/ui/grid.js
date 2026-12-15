// Shared grid renderers for roster cells, coverage cells and day headers.

import { STATE_META } from '../engine/model.js';
import { esc, avatar, badge } from './util.js';
import { WEEKDAYS } from '../engine/dates.js';

const DAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function dayHeaders(month, firstLabel = 'Employee') {
  const today = new Date().toISOString().slice(0, 10);
  return `<thead><tr><th class="stick">${esc(firstLabel)}</th>${month.days
    .map((d) => {
      const cls = ['day', d.isSun ? 'sun' : '', d.holiday ? 'ph' : '', d.date === today ? 'today-col' : ''].filter(Boolean).join(' ');
      return `<th class="${cls}" data-act="day" data-date="${d.date}" data-tip="day" title="${d.holiday ? esc(d.holiday) : ''}" style="cursor:pointer"><span class="dom">${d.dom}</span>${DAY_LETTER[d.wd]}</th>`;
    })
    .join('')}</tr></thead>`;
}

/** Index covers by employee|date so a render pass is O(cells). */
export function coverIndex(roster) {
  const m = new Map();
  for (const c of roster.covers) {
    const k = `${c.empId}|${c.date}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}

export function cellHTML(emp, day, cell, ctx) {
  const key = `${emp.id}|${day.date}`;
  let cls = `cell ${cell.s}`;
  if (day.isSun) cls += ' sunday';
  if (ctx.D.causeCells.has(key)) cls += ' cause';
  if (ctx.selKey === key) cls += ' sel';
  const covers = ctx.covers.get(key);
  let inner = STATE_META[cell.s].short;
  if (cell.s === 'W') {
    if (cell.hw) inner += '<i class="tag hw"></i>';
  }
  if (cell.pin) inner += '<i class="tag pin"></i>';
  if (covers && cell.s === 'W') inner += '<i class="tag cov">↗</i>';
  return `<td class="${cls}" tabindex="0" data-act="cell" data-emp="${emp.id}" data-date="${day.date}" data-tip="cell">${inner}</td>`;
}

export function empRow(emp, ctx, opts = {}) {
  const { D } = ctx;
  const row = D.A.states[emp.id];
  const pod = D.A.ctx.podById.get(emp.podId);
  const sub = opts.sub ?? (emp.title || '');
  const q = ctx.q;
  if (q && !emp.name.toLowerCase().includes(q)) return '';
  return `<tr><td class="stick"><div class="emp-cell" data-act="open-emp" data-emp="${emp.id}" style="cursor:pointer">${avatar(emp.name, emp.id)}<div style="min-width:0"><div class="nm">${esc(emp.name)}</div><div class="sub">${esc(sub)}${pod && !opts.hidePod ? ' · ' + esc(pod.name) : ''}${opts.tag ? ' ' + opts.tag : ''}</div></div></div></td>${D.A.month.days.map((d) => cellHTML(emp, d, row[d.i], ctx)).join('')}</tr>`;
}

export function groupRow(month, html, cls = '') {
  return `<tr class="grp ${cls}"><td class="stick">${html}</td><td class="fill" colspan="${month.n}"></td></tr>`;
}

/** Coverage cell for a duty/day, in either "coverage" or "resilience" colouring. */
export function covCell(duty, day, c, D, mode) {
  if (!c.op || c.min === 0) return `<td class="cell cv closed" data-tip="cov" data-duty="${duty.id}" data-date="${day.date}"></td>`;
  let cls;
  if (mode === 'resilience') {
    const g = D.R.grade[duty.id][day.i];
    cls = g === 'gap' ? 'gap' : g ? 'g-' + g : 'exact';
  } else cls = c.status;
  const mark = c.covers.length ? '↗' : '';
  return `<td class="cell cv ${cls}${day.isSun ? ' sunday' : ''}" tabindex="0" data-act="duty-day" data-duty="${duty.id}" data-date="${day.date}" data-tip="cov">${c.supply}/${c.min}${mark ? `<i class="tag cov" style="color:inherit">${mark}</i>` : ''}</td>`;
}

export function dutyName(ctx, duty) {
  return `${esc(ctx.brandById.get(duty.brandId)?.name ?? '')} · ${esc(duty.process)}`;
}

export function dutyRow(duty, D, mode, opts = {}) {
  const ctx = D.A.ctx;
  const brand = ctx.brandById.get(duty.brandId);
  const row = D.A.cov[duty.id];
  const tally = D.R.perDuty[duty.id];
  return `<tr><td class="stick"><div class="emp-cell" data-act="open-duty" data-duty="${duty.id}" style="cursor:pointer"><span class="brand-dot" style="background:${brand.color}"></span><div style="min-width:0"><div class="nm">${opts.short ? esc(duty.process) : dutyName(ctx, duty)}</div><div class="sub">${opts.sub ?? ''}</div></div>${tally && tally.gap ? `<span class="right">${badge(tally.gap + ' gap' + (tally.gap > 1 ? 's' : ''), 'danger')}</span>` : ''}</div></td>${D.A.month.days.map((d) => covCell(duty, d, row[d.i], D, mode)).join('')}</tr>`;
}

export function legendRoster() {
  const sw = (bg, label, ink = '') => `<span><i class="sw" style="background:${bg};${ink ? 'color:' + ink : ''}"></i>${label}</span>`;
  return `<div class="legend">
    ${sw('var(--c-work)', 'Working')}${sw('var(--c-wo)', 'Weekly off')}${sw('var(--c-ph)', 'Public holiday')}${sw('var(--c-lv)', 'Leave')}${sw('var(--c-co)', 'Comp-off')}${sw('var(--c-ua)', 'Unavailable')}
    <span><i class="sw" style="background:repeating-linear-gradient(135deg,var(--c-closed),var(--c-closed) 3px,var(--border) 3px,var(--border) 4px)"></i>Brand closed</span>
    <span><b style="color:var(--primary)">↗</b> covering another process</span>
    <span><i class="sw" style="background:var(--c-work);outline:2px solid var(--h-gap);outline-offset:-2px"></i>causing a gap</span>
    <span><i class="sw" style="background:var(--c-work);position:relative"><i style="position:absolute;top:3px;right:3px;width:5px;height:5px;border-radius:50%;background:var(--c-ph-ink)"></i></i>worked a holiday</span>
  </div>`;
}

export function legendCoverage(mode) {
  const sw = (bg, label) => `<span><i class="sw" style="background:${bg}"></i>${label}</span>`;
  if (mode === 'resilience')
    return `<div class="legend">${sw('var(--h-robust)', 'Robust · a spare person is working')}${sw('var(--h-backed)', 'Backed · exactly enough, backup available')}${sw('var(--h-fragile)', 'Single point · one absence breaks it')}${sw('var(--h-gap)', 'Gap')}<span class="faint">cell = people working / minimum required</span></div>`;
  return `<div class="legend">${sw('var(--h-gap)', 'Gap · below minimum')}${sw('var(--h-covered)', 'Met only via backup cover ↗')}${sw('var(--h-exact)', 'Exactly met')}${sw('var(--h-surplus)', 'Spare capacity')}<span><i class="sw" style="background:repeating-linear-gradient(135deg,var(--c-closed),var(--c-closed) 3px,var(--border) 3px,var(--border) 4px)"></i>Closed</span><span class="faint">cell = people working / minimum required</span></div>`;
}

export const WD_LABEL = WEEKDAYS;
