// The Coverage Ledger — the product's signature view.
// Rows are *processes* (demand), not people. Each cell is "people working / minimum
// required", so the manager sees requirement health first and who-is-where second.

import { S, D } from '../../store.js';
import { esc, icon, badge } from '../util.js';
import { dayHeaders, dutyRow, groupRow, legendCoverage } from '../grid.js';

export function renderLedger() {
  const ui = S().ui;
  const d = D();
  const { ctx, month } = d.A;
  const q = (ui.ledgerQ || '').toLowerCase().trim();
  const mode = ui.ledgerMode;
  const pods = S().cfg.pods;
  const brands = [...ctx.brandById.values()]
    .filter((b) => (!ui.ledgerPod || b.podId === ui.ledgerPod) && (!q || b.name.toLowerCase().includes(q)))
    .sort((a, b) => (ctx.podById.get(a.podId)?.name || '').localeCompare(ctx.podById.get(b.podId)?.name || '') || a.name.localeCompare(b.name));

  let rows = '';
  const lab = (l) => (l === 'Robust' ? 'ok' : l === 'Backed' ? 'info' : l === 'At risk' ? 'danger' : 'warn');
  for (const b of brands) {
    const duties = ctx.activeDuties.filter((du) => du.brandId === b.id);
    if (!duties.length) continue;
    const R = d.R.perBrand[b.id];
    rows += groupRow(month, `<div class="row" data-act="open-brand" data-brand="${b.id}" style="cursor:pointer"><span class="brand-dot" style="background:${b.color}"></span><span style="font-weight:700">${esc(b.name)}</span><span class="faint" style="font-weight:500">${esc(ctx.podById.get(b.podId)?.name ?? '')}</span>${R ? badge(R.label, lab(R.label)) : ''}</div>`);
    for (const du of duties) {
      const people = (ctx.primaryOf.get(du.id) || []).length;
      rows += dutyRow(du, d, mode, { short: true, sub: `${people} assigned · min ${du.minStaff}` });
    }
  }
  const foot = `<tr class="summary"><td class="stick">Processes below minimum</td>${month.days.map((day) => `<td>${d.pulse[day.i].gap ? `<span style="color:var(--danger)">${d.pulse[day.i].gap}</span>` : '<span class="faint">·</span>'}</td>`).join('')}</tr>`;

  const T = d.R.totals;
  return `<div class="content-inner">
    <div class="toolbar">
      <div class="seg"><button class="${mode === 'coverage' ? 'on' : ''}" data-act="ledger-mode" data-mode="coverage">Coverage</button><button class="${mode === 'resilience' ? 'on' : ''}" data-act="ledger-mode" data-mode="resilience">Resilience</button></div>
      <label class="row" style="gap:6px"><span class="muted" style="font-size:12.5px">Pod</span><select data-on="ledger-pod" style="width:auto"><option value="">All pods</option>${pods.map((p) => `<option value="${p.id}" ${ui.ledgerPod === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <div class="search" style="width:200px">${icon('search')}<input type="search" placeholder="Find brand…" value="${esc(ui.ledgerQ)}" data-on="ledgerq"></div>
      <div class="right row muted" style="font-size:12.5px">${mode === 'resilience' ? `${badge(Math.round(T.score) + ' / 100', 'primary')} <span>${T.robust} robust · ${T.backed} backed · ${T.fragile} single-point</span>` : `<span>${d.v.summary.opDays.toLocaleString()} duty-days</span> ${d.v.summary.gapDays ? badge(d.v.summary.gapDays + ' short', 'danger') : badge('all met', 'ok')}`}</div>
    </div>
    <div class="card"><div class="gridwrap" data-scroll="ledger"><table class="rg">${dayHeaders(month, 'Process · demand vs supply')}<tbody>${rows}${foot}</tbody></table></div></div>
    <div style="margin-top:12px">${legendCoverage(mode)}</div>
    <div class="hint-box" style="margin-top:12px">${icon('info')} <b>How to read this:</b> the roster answers “where is everyone?”; the ledger answers “is every client covered?”. Click any cell to see exactly who is working, who is off and why — and what you can do about a shortfall.</div>
  </div>`;
}
