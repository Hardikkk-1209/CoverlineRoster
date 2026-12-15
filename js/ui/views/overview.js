import { S, D, roster } from '../../store.js';
import { esc, icon, badge, sevBadge, avatar, sevIcon, relTime, emptyArt, PLANNER, greeting, sceneArt, umbrellaArt, dotRing, clockText } from '../util.js';
import { fmtRanges, rangeDates, monthLabel, fmtDate } from '../../engine/dates.js';
import { pendingImpacts, outcomeBadge } from './shared.js';

export function renderOverview() {
  const d = D();
  const { v, R, pulse, A } = d;
  const { summary } = v;
  const r = roster();
  const { ctx } = A;
  const blocking = summary.count.blocking;
  const covPct = summary.coveragePct;
  const covDec = covPct === 100 ? 0 : 1;
  const resScore = Math.round(R.totals.score);
  const mLabel = monthLabel(S().month);
  const stateLbl = r.status === 'published' ? 'Published' : blocking ? 'Needs attention' : 'Draft';
  const lead = blocking ? `Next up: resolve ${blocking} blocking conflict${blocking > 1 ? 's' : ''} before publishing ${mLabel}.` : r.status === 'published' ? `${mLabel} is published and live.` : `${mLabel} is clear to publish.`;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  /* ── greeting + snapshot ── */
  const pendN = pendingImpacts().size;
  const chip = (ic, t, attrs) => `<button class="qchip" ${attrs}>${icon(ic)}${t}</button>`;
  const greet = `<div class="soft greet">
    <div class="greet-l">
      <h2>${greeting()}, ${esc(PLANNER.first)}</h2>
      <p>${lead}</p>
      <div class="greet-row"><div class="clock" data-clock>${clockText()}</div></div>
      <div class="greet-act">
        ${r.status === 'published' ? '' : `<button class="btn cta sm" data-act="open-publish">${blocking ? 'Review & publish' : 'Publish roster'} ${icon('send')}</button>`}
        ${chip('sparkles', 'Regenerate', 'data-act="open-generate"')}${chip('flask', 'Simulate', 'data-act="goto" data-view="changes"')}${chip('umbrella', 'Add leave', 'data-act="add-leave"')}
      </div>
    </div>
    <div class="greet-art">${sceneArt()}</div>
  </div>`;
  const snap = `<div class="soft snap">
    <div class="snap-top"><span class="tile sm">${icon('target')}</span><span class="pill ${r.status === 'published' ? 'ok' : blocking ? 'danger' : 'warn'}"><i class="live"></i>${stateLbl}</span></div>
    <div class="snap-v"><span data-count="${covPct.toFixed(covDec)}" data-dec="${covDec}">${covPct.toFixed(covDec)}</span><small>%</small></div>
    <b>Coverage health</b>
    <div class="faint">${mLabel} · ${today}</div>
  </div>`;

  /* ── needs attention ── */
  const attn = v.issues.filter((i) => i.severity !== 'info').slice(0, 2);
  const rows = attn.map((i, k) => `<div class="ic${k === 0 ? ' sel' : ''}" data-act="goto-issue" data-id="${esc(i.id)}">
      ${sevIcon(i.severity)}<div class="grow"><div class="t">${esc(i.headline)}</div><div class="d">${esc(i.detail)}</div></div>${sevBadge(i.severity)}</div>`);
  if (!attn.length) rows.push(`<div class="ic"><span class="sev info">${icon('check')}</span><div class="grow"><div class="t">All clear</div><div class="d">No blocking issues or warnings</div></div></div>`);
  if (pendN) rows.push(`<button class="ic" data-act="goto" data-view="changes"><span class="tile sm">${icon('umbrella')}</span><div class="grow"><div class="t">${pendN} leave request${pendN === 1 ? '' : 's'} pending</div><div class="d">Decide in the Change centre</div></div>${icon('right')}</button>`);
  const weak = [...ctx.brandById.values()].map((b) => ({ b, t: R.perBrand[b.id] })).filter((x) => x.t).sort((a, c) => a.t.score - c.t.score)[0];
  if (weak) rows.push(`<div class="ic" data-act="open-brand" data-brand="${weak.b.id}"><span class="tile sm" style="color:${weak.b.color}">${icon('layers')}</span><div class="grow"><div class="t">Weakest brand: ${esc(weak.b.name)}</div><div class="d">${esc(weak.t.label)} · see the resilience map</div></div>${icon('right')}</div>`);
  const top = [...R.critical.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) { const e = ctx.empById.get(top[0]); rows.push(`<div class="ic" data-act="open-emp" data-emp="${top[0]}">${avatar(e.name, e.id)}<div class="grow"><div class="t">${esc(e.name)} is the key person</div><div class="d">Sole cover on ${top[1]} duty-days</div></div>${icon('right')}</div>`); }
  const icards = rows.slice(0, 4).map((h, k) => h.replace('<div class="ic', `<div style="--k:${k}" class="ic`).replace('<button class="ic', `<button style="--k:${k}" class="ic`)).join('');
  const colAttn = `<div class="dcol"><div class="sec-row"><h2 class="sec-h">Needs attention</h2><button class="link" data-act="goto" data-view="issues">All issues ${icon('right')}</button></div><div class="stackc">${icards}</div></div>`;

  /* ── readiness ── */
  const by = (code) => v.issues.filter((i) => i.code === code).length;
  const ruleBreaks = by('MAX_CONSECUTIVE') + by('WEEKLY_OFF_MISSING');
  const checks = [
    { ok: summary.gapDays === 0 && !by('NO_PRIMARY') && !by('COVER_INVALID'), text: 'Every process meets its minimum', sub: summary.gapDays ? `${summary.gapDays} duty-day${summary.gapDays > 1 ? 's' : ''} short` : '' },
    { ok: ruleBreaks === 0, text: 'Weekly-off and streak rules respected', sub: ruleBreaks ? `${ruleBreaks} breach${ruleBreaks > 1 ? 'es' : ''}` : '' },
    { ok: by('SHIFT_CONFLICT') === 0, text: 'No incompatible shifts', sub: '' },
    { ok: summary.count.warning === 0, warn: true, text: 'No unreviewed warnings', sub: summary.count.warning ? `${summary.count.warning} to review` : '' },
  ];
  const passed = checks.filter((c) => c.ok).length;
  const crow = (c) => `<div class="ready-row"><span class="tick ${c.ok ? 'ok' : c.warn ? 'warn' : 'bad'}">${icon(c.ok ? 'check' : 'x')}</span><div><div>${c.text}</div>${c.sub ? `<div class="faint" style="font-size:12px">${c.sub}</div>` : ''}</div></div>`;
  const colReady = `<div class="dcol"><div class="sec-row"><h2 class="sec-h">Publish readiness</h2></div><div class="soft rd">
    <div class="rd-row"><span class="rd-ic blue">${icon('shield')}</span><div><b>${passed} of ${checks.length} checks passed</b><div class="faint" style="font-size:12px">${ctx.brandById.size} brands · ${ctx.activeDuties.length} processes · ${ctx.employees.length} people</div></div></div>
    <div class="readiness">${checks.map(crow).join('')}</div>
    <div class="rd-foot"><button class="qchip" data-act="export-csv">${icon('download')}CSV</button>${r.status === 'published' ? `<button class="qchip" data-act="unpublish">Move to draft</button>` : ''}</div>
  </div></div>`;

  /* ── status ── */
  const colStatus = `<div class="dcol"><div class="sec-row"><h2 class="sec-h">Status</h2></div><div class="soft stat-card">
    <div class="ringwrap">${dotRing(covPct)}<div class="rc"><span data-count="${blocking}">${blocking}</span><small>${blocking === 1 ? 'conflict' : 'conflicts'} open</small></div></div>
    <div class="sm-l">Resilience ${resScore} / 100</div>
    <div class="faint" style="font-size:12px">${R.totals.fragile ? `${((R.totals.fragile / R.totals.total) * 100).toFixed(0)}% of duty-days break if one person drops out` : 'Every duty-day survives one absence'}</div>
  </div></div>`;

  return `<div class="content-inner ov">
    <div class="grid g-greet">${greet}${snap}</div>
    <div class="grid g3 dcols">${colAttn}${colReady}${colStatus}</div>
  </div>`;
}
