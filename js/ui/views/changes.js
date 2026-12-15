// Change Centre: answer "what happens if…?" before committing, then resolve with the
// least disruption.

import { S, D, roster } from '../../store.js';
import { esc, icon, badge, avatar, WD3 } from '../util.js';
import { fmtDate, fmtRanges, rangeDates } from '../../engine/dates.js';
import { STATE_META } from '../../engine/model.js';
import { pendingImpacts, outcomeBadge, outcomeCopy } from './shared.js';
import { issueCard } from './issues.js';

const KINDS = [
  ['absence', 'Employee absence'],
  ['requirement', 'Brand requirement'],
  ['availability', 'Availability'],
];

export function quickScenarios(month) {
  const ym = month.key;
  const d = (n) => `${ym}-${String(n).padStart(2, '0')}`;
  const has = (id) => S().cfg.employees.some((e) => e.id === id);
  const out = [];
  if (has('e-anika')) out.push({ label: 'Sole owner falls ill', sub: 'Anika Rao · Aurora Jewels', change: { kind: 'absence', empId: 'e-anika', from: d(19), to: d(20), leaveType: 'sick', note: 'Called in sick' } });
  if (has('e-arjun')) out.push({ label: 'Owner of two brands is out', sub: 'Arjun Desai · Mosaic + Helix', change: { kind: 'absence', empId: 'e-arjun', from: d(5), to: d(6), leaveType: 'planned', note: '' } });
  if (has('e-isha')) out.push({ label: 'Teammate on leave', sub: 'Isha Verma · Lumen Skincare', change: { kind: 'absence', empId: 'e-isha', from: d(6), to: d(8), leaveType: 'planned', note: '' } });
  if (S().cfg.duties.some((x) => x.id === 'd-kindred-pets-cs')) out.push({ label: 'Client raises minimum', sub: 'Kindred Pets CS → 3 people', change: { kind: 'requirement', dutyId: 'd-kindred-pets-cs', from: d(20), to: d(20), min: 3, note: 'Flash sale' } });
  return out;
}

export function renderChanges() {
  const ui = S().ui;
  const d = D();
  const { ctx, month } = d.A;
  const ch = ui.change;
  const prev = ui.preview;
  const impacts = pendingImpacts();
  const empOpts = ctx.employees.map((e) => `<option value="${e.id}" ${ch.empId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
  const dutyOpts = ctx.activeDuties.map((du) => `<option value="${du.id}" ${ch.dutyId === du.id ? 'selected' : ''}>${esc(ctx.brandById.get(du.brandId).name)} · ${esc(du.process)}</option>`).join('');
  const first = month.days[0].date;
  const last = month.days[month.n - 1].date;

  const form = `<div class="card"><div class="card-h"><h3>What changed?</h3><span class="faint" style="font-size:12.5px">Nothing is committed until you apply</span></div><div class="card-b col" style="gap:14px">
    <div class="seg" style="align-self:flex-start">${KINDS.map(([k, l]) => `<button class="${ch.kind === k ? 'on' : ''}" data-act="change-kind" data-kind="${k}">${l}</button>`).join('')}</div>
    ${
      ch.kind === 'absence'
        ? `<div class="form-grid"><div class="field full"><label>Employee</label><select data-on="chg" data-key="empId"><option value="">Select…</option>${empOpts}</select></div>
        <div class="field"><label>From</label><input type="date" value="${ch.from}" min="${first}" max="${last}" data-on="chg" data-key="from"></div><div class="field"><label>To</label><input type="date" value="${ch.to}" min="${first}" max="${last}" data-on="chg" data-key="to"></div>
        <div class="field full"><label>Type</label><select data-on="chg" data-key="leaveType"><option value="planned" ${ch.leaveType === 'planned' ? 'selected' : ''}>Planned leave</option><option value="sick" ${ch.leaveType === 'sick' ? 'selected' : ''}>Sick / emergency</option><option value="compoff" ${ch.leaveType === 'compoff' ? 'selected' : ''}>Comp-off</option></select></div></div>`
        : ch.kind === 'requirement'
        ? `<div class="form-grid"><div class="field full"><label>Brand · process</label><select data-on="chg" data-key="dutyId"><option value="">Select…</option>${dutyOpts}</select></div>
        <div class="field"><label>From</label><input type="date" value="${ch.from}" min="${first}" max="${last}" data-on="chg" data-key="from"></div><div class="field"><label>To</label><input type="date" value="${ch.to}" min="${first}" max="${last}" data-on="chg" data-key="to"></div>
        <div class="field full"><label>New minimum people working</label><input type="number" min="0" max="10" value="${ch.min}" data-on="chg" data-key="min"><span class="hint">0 = process closed on those dates</span></div></div>`
        : `<div class="form-grid"><div class="field full"><label>Employee</label><select data-on="chg" data-key="empId"><option value="">Select…</option>${empOpts}</select></div>
        <div class="field full"><label>Can no longer work on</label><select data-on="chg" data-key="weekday">${WD3.map((w, i) => `<option value="${i}" ${+ch.weekday === i ? 'selected' : ''}>Every ${w}</option>`).join('')}</select><span class="hint">A permanent availability change, e.g. a new commitment.</span></div></div>`
    }
    <div class="row"><button class="btn primary" data-act="preview-change">${icon('flask')} Preview impact</button>${prev ? `<button class="btn ghost" data-act="clear-preview">Clear</button>` : ''}</div>
  </div></div>`;

  const quick = `<div class="card"><div class="card-h"><h3>Try a scenario</h3></div><div class="card-b flush">${quickScenarios(month)
    .map((s, i) => `<div class="attn" data-act="scenario" data-i="${i}"><span class="sev info">${icon('flask')}</span><div class="grow"><div style="font-weight:600">${esc(s.label)}</div><div class="muted" style="font-size:12.5px">${esc(s.sub)}</div></div>${icon('right')}</div>`)
    .join('')}</div></div>`;

  const pend = [...impacts.entries()];
  const inbox = `<div class="card"><div class="card-h"><h3>Leave requests</h3>${pend.length ? badge(pend.length + ' pending', 'primary') : ''}</div><div class="card-b flush">${
    pend.length
      ? pend
          .map(([id, res]) => {
            const l = S().cfg.leaves.find((x) => x.id === id);
            const e = ctx.empById.get(l.empId);
            return `<div class="attn" style="align-items:center" data-act="open-leave" data-id="${id}">${avatar(e.name, e.id)}<div class="grow"><div style="font-weight:600">${esc(e.name)} <span class="faint" style="font-weight:500">· ${esc(l.type)}</span></div><div class="muted" style="font-size:12.5px">${fmtRanges(rangeDates(l.from, l.to))}${l.note ? ' · ' + esc(l.note) : ''}</div></div>${outcomeBadge(res)}</div>`;
          })
          .join('')
      : '<div class="empty">No pending requests.</div>'
  }</div></div>`;

  return `<div class="content-inner"><div class="grid" style="grid-template-columns:minmax(320px,400px) minmax(0,1fr);align-items:start">
    <div class="col" style="gap:16px">${form}${quick}${inbox}</div>
    <div class="col" style="gap:16px">${prev ? renderPreview(prev) : introCard()}</div>
  </div></div>`;
}

function introCard() {
  return `<div class="card"><div class="card-b" style="padding:34px 30px">
    <div class="row" style="gap:14px"><span class="sev info" style="width:44px;height:44px;border-radius:12px">${icon('flask', '')}</span><div><h3 style="font-size:18px">Roster planning never stops</h3><div class="muted">Leaves change, clients add requirements, people become unavailable.</div></div></div>
    <div class="steps" style="margin-top:22px"><div class="step"><b>1 · Describe</b>Pick what changed on the left, or review a pending leave request.</div><div class="step"><b>2 · Preview</b>See exactly which processes break, across which brands — before committing anything.</div><div class="step"><b>3 · Resolve</b>Apply the minimal-disturbance fix, or choose from simulated options.</div></div>
    <div class="hint-box" style="margin-top:18px">${icon('info')} <b>Why “minimal disturbance”?</b> A published roster is a promise to people. Instead of regenerating everything, the repair tries three levels — re-match backups only, then move colleagues’ off-days, then everyone — and stops at the gentlest level that works.</div>
  </div></div>`;
}

function describe(ch) {
  const ctx = D().A.ctx;
  if (ch.kind === 'absence') return `${ctx.empById.get(ch.empId)?.name} · ${ch.leaveType === 'sick' ? 'sick' : ch.leaveType === 'compoff' ? 'comp-off' : 'leave'} · ${fmtRanges(rangeDates(ch.from, ch.to))}`;
  if (ch.kind === 'approve') {
    const l = S().cfg.leaves.find((x) => x.id === ch.leaveId);
    return `Request from ${ctx.empById.get(l?.empId)?.name} · ${l ? fmtRanges(rangeDates(l.from, l.to)) : ''}`;
  }
  if (ch.kind === 'requirement') {
    const du = ctx.dutyById.get(ch.dutyId);
    return `${ctx.brandById.get(du?.brandId)?.name} · ${du?.process} needs ${ch.min} on ${fmtRanges(rangeDates(ch.from, ch.to))}`;
  }
  return `${ctx.empById.get(ch.empId)?.name} can no longer work ${WD3[ch.weekday]}s`;
}

export function renderPreview(prev) {
  const { res, change } = prev;
  const d = D();
  const { ctx } = d.A;
  const copy = outcomeCopy(res);
  const b = res.before.summary;
  const a = res.after.summary;
  const rep = res.repair;
  const afterRepair = rep ? rep.v.summary : a;

  const metric = (label, before, after, bad = (x, y) => y > x) => `<div class="metric"><span class="muted">${label}</span><span><span class="faint">${before}</span> → <b style="${bad(+before, +after) ? 'color:var(--danger)' : ''}">${after}</b></span></div>`;

  const newGapIssues = res.after.issues.filter((i) => i.code === 'COVERAGE_GAP' && i.dates.some((dt) => res.newGapKeys.includes(`${i.dutyId}|${dt}`)));
  const env = { id: 'preview', state: res.state, v: res.after, act: 'apply-preview-sugg' };

  const affected = res.groups.length
    ? `<div class="card"><div class="card-h"><h3>What breaks</h3>${res.brandCount > 1 ? badge(`Ripples across ${res.brandCount} brands`, 'danger') : ''}</div><div class="card-b flush">${res.groups
        .map((g) => `<div class="res-row" style="cursor:default"><span class="brand-dot" style="background:${esc(ctx.brandById.get(g.brandId).color)}"></span><span class="grow"><b>${esc(g.brand)}</b> · ${esc(g.process)}</span><span class="muted">${fmtRanges(g.dates)}</span>${badge(`${g.dates.length} day${g.dates.length > 1 ? 's' : ''}`, 'danger')}</div>`)
        .join('')}</div></div>`
    : '';

  let repairCard = '';
  if (rep && rep.diff.total) {
    const cells = rep.diff.cells.slice(0, 14);
    repairCard = `<div class="card"><div class="card-h"><h3>${icon('zap')} Minimal-disturbance repair</h3>${badge(rep.level === 0 ? 'Level 0 · backups only' : rep.level === 1 ? 'Level 1 · colleagues’ off-days' : 'Level 2 · whole team', 'primary')}<span class="right faint" style="font-size:12.5px">${rep.diff.total} change${rep.diff.total > 1 ? 's' : ''}</span></div><div class="card-b col">
      <div class="muted" style="font-size:13px">Tried ${rep.tried.map((t) => `level ${t.level} → ${t.blocking} blocking (${t.changes} changes)`).join(' · ')}. Kept the gentlest level that reaches the best result.</div>
      <div class="row wrap" style="gap:6px">${cells.map((c) => `<span class="diff-chip"><b>${esc(ctx.empById.get(c.empId)?.name.split(' ')[0])}</b> ${fmtDate(c.date, { noWeekday: true })} <span class="a">${STATE_META[c.from].short || 'Work'}</span> ${STATE_META[c.to].short || 'Work'}</span>`).join('')}${rep.diff.cells.length > cells.length ? `<span class="faint">+${rep.diff.cells.length - cells.length} more</span>` : ''}${rep.diff.coversAdded.map((c) => `<span class="diff-chip" style="background:var(--primary-soft);color:var(--primary)">↗ ${esc(ctx.empById.get(c.empId)?.name.split(' ')[0])} covers ${esc(ctx.dutyById.get(c.dutyId)?.process)} · ${fmtDate(c.date, { noWeekday: true })}</span>`).join('')}</div>
      <div class="row">${rep.blocking <= b.count.blocking ? badge('Restores full coverage', 'ok') : badge(`${rep.blocking - b.count.blocking} gap${rep.blocking - b.count.blocking > 1 ? 's' : ''} remain`, 'warn')}<span class="faint" style="font-size:12.5px">Everyone not listed keeps their published schedule.</span></div>
    </div></div>`;
  }

  const actions = `<div class="card"><div class="card-b row wrap" style="gap:10px">
      <div class="grow"><div style="font-weight:650">${esc(describe(change))}</div><div class="muted" style="font-size:12.5px">Preview only — nothing has been changed yet.</div></div>
      ${change.kind === 'approve' ? `<button class="btn" data-act="decline-preview">Decline request</button>` : ''}
      <button class="btn" data-act="apply-change" ${res.outcome === 'safe' ? 'data-primary="1"' : ''}>${change.kind === 'approve' ? 'Approve' : 'Apply'} only</button>
      ${rep && rep.diff.total ? `<button class="btn primary" data-act="apply-change-repair">${icon('zap')} ${change.kind === 'approve' ? 'Approve' : 'Apply'} + repair</button>` : ''}
    </div></div>`;

  return `
  <div class="outcome ${res.outcome}"><span class="sev ${res.outcome === 'unresolved' ? 'blocking' : 'info'}" style="width:40px;height:40px;border-radius:12px">${icon(copy.icon)}</span><div><h4>${esc(copy.title)}</h4><div class="muted" style="margin-top:2px">${esc(copy.body)}</div></div></div>
  ${actions}
  <div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h"><h3>Impact</h3></div><div class="card-b">
      ${metric('Blocking conflicts', b.count.blocking, a.count.blocking)}
      ${metric('Duty-days below minimum', b.gapDays, a.gapDays)}
      ${metric('Coverage', b.coveragePct.toFixed(1) + '%', a.coveragePct.toFixed(1) + '%', (x, y) => y < x)}
      ${rep && rep.diff.total ? metric('After repair · blocking', a.count.blocking, rep.blocking, (x, y) => y > b.count.blocking) : ''}
    </div></div>
    ${affected || `<div class="card"><div class="card-h"><h3>What breaks</h3></div><div class="card-b"><div class="muted">${icon('check')} Nothing — every process keeps its minimum.</div></div></div>`}
  </div>
  ${repairCard}
  ${newGapIssues.length ? `<div><div style="font-weight:650;margin:4px 0 10px">Resolve manually <span class="faint" style="font-weight:500">— each option below was simulated on the post-change roster</span></div><div class="col" style="gap:10px">${newGapIssues.map((i) => issueCard(i, env, S().ui)).join('')}</div></div>` : ''}`;
}
