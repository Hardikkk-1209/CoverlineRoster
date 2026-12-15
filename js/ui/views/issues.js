import { S, D, roster, getRev } from '../../store.js';
import { esc, icon, badge, sevIcon, sevBadge } from '../util.js';
import { suggestForGap } from '../../engine/changes.js';
import { fmtDate, fmtRanges } from '../../engine/dates.js';
import { empName } from './shared.js';

let sCache = { key: '', map: new Map() };

/** Suggestions are computed on demand (each one is a real simulation) and memoised per revision. */
export function suggestionsFor(issue, env) {
  const key = `${env.id}|${getRev()}`;
  if (sCache.key !== key) sCache = { key, map: new Map() };
  if (!sCache.map.has(issue.id)) sCache.map.set(issue.id, suggestForGap(env.state, env.v, issue));
  return sCache.map.get(issue.id);
}
export const findSuggestion = (issueId, sid, envId) => {
  const list = sCache.map.get(issueId);
  return list?.find((s) => s.id === sid);
};

export const liveEnv = () => ({ id: 'live', state: { cfg: S().cfg, roster: roster() }, v: D().v, act: 'apply-sugg' });

const KIND_ICON = { backup: 'shield', cross: 'users', move: 'change', work: 'zap', relax: 'info', structural: 'plus' };
const KIND_LABEL = { backup: 'Backup', cross: 'Cross-cover', move: 'Swap off-day', work: 'Ask to work', relax: 'Negotiate', structural: 'Structural fix' };

export function issueCard(i, env, ui) {
  const open = !!ui.expanded[env.id + i.id];
  const dates = i.dates.length ? `<span class="faint">${fmtRanges(i.dates)}</span>` : '';
  let body = '';
  if (open) {
    body += `<div class="why"><b>Why this matters.</b> ${esc(i.why)}</div>`;
    if (i.items) body += `<ul class="items">${i.items.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>`;
    if (i.code === 'COVERAGE_GAP') {
      const sugg = suggestionsFor(i, env);
      body += `<div><div style="font-weight:650;margin-bottom:8px">${icon('zap')} Ways to resolve <span class="faint" style="font-weight:500">— each option was simulated against the full rule set</span></div>
      <div class="col">${
        sugg.length
          ? sugg
              .map(
                (s) => `<div class="sugg ${s.tone}"><span class="tl-ic" style="background:var(--surface)">${icon(KIND_ICON[s.kind])}</span><div class="grow"><div class="t">${esc(s.title)} ${badge(KIND_LABEL[s.kind], '')}</div><div class="d">${esc(s.detail)}</div><div class="eff">
              ${s.effect.resolved ? badge(`Closes ${s.effect.resolved} of ${s.effect.total} gap-day${s.effect.total > 1 ? 's' : ''}`, s.effect.resolved === s.effect.total ? 'ok' : 'warn') : badge('Does not close the gap', 'danger')}
              ${s.effect.newBlocking ? badge(`Creates ${s.effect.newBlocking} new conflict${s.effect.newBlocking > 1 ? 's' : ''}`, 'danger') : badge('No new conflicts', 'ok')}
              ${s.effect.newWarnings ? badge(`+${s.effect.newWarnings} warning${s.effect.newWarnings > 1 ? 's' : ''}`, 'warn') : ''}</div></div>
              <button class="btn sm ${s.tone === 'clean' ? 'primary' : ''}" data-act="${env.act}" data-issue="${esc(i.id)}" data-sid="${s.id}" ${s.patches.length === 0 && !s.action ? 'disabled' : ''}>${s.action ? 'Configure' : 'Apply'}</button></div>`
              )
              .join('')
          : '<div class="muted">No resolution found automatically — adjust the requirement or add capacity.</div>'
      }</div></div>`;
    }
    if (i.code === 'COVER_INVALID') body += `<div><button class="btn sm" data-act="remove-cover" data-id="${esc(i.id.split(':')[1])}">Remove this cover</button></div>`;
    if (['MAX_CONSECUTIVE', 'WEEKLY_OFF_MISSING', 'SHIFT_CONFLICT', 'OVER_ALLOCATION'].includes(i.code) && i.emps[0])
      body += `<div class="row"><button class="btn sm" data-act="open-emp" data-emp="${i.emps[0]}">Open ${empName(i.emps[0])}'s schedule</button>${i.code === 'OVER_ALLOCATION' ? `<button class="btn sm" data-act="goto-setup" data-tab="brands">Edit allocations</button>` : ''}${i.code !== 'OVER_ALLOCATION' ? `<button class="btn sm" data-act="auto-repair">${icon('zap')} Auto-repair</button>` : ''}</div>`;
    if (i.code === 'WEEKEND_FAIRNESS') body += `<div><button class="btn sm" data-act="open-generate">Compare plans…</button></div>`;
  }
  const chips = [];
  if (i.brandId) chips.push(`<span class="badge"><i class="brand-dot" style="background:${esc(S().cfg.brands.find((b) => b.id === i.brandId)?.color || '#999')};width:8px;height:8px"></i>${esc(S().cfg.brands.find((b) => b.id === i.brandId)?.name || '')}</span>`);
  if (i.kind === 'preference') chips.push(badge('Preference', 'info'));
  else if (i.kind === 'mandatory') chips.push(badge('Mandatory', i.severity === 'blocking' ? 'danger' : 'warn'));
  return `<div class="issue ${i.severity}"><div class="issue-h" data-act="toggle-issue" data-key="${esc(env.id + i.id)}" data-id="${esc(i.id)}">${sevIcon(i.severity)}<div class="grow"><div class="issue-title">${esc(i.headline)}</div><div class="muted" style="font-size:13px;margin-top:2px">${esc(i.detail)}</div><div class="row wrap" style="margin-top:8px;gap:6px">${chips.join('')}${dates}</div></div><span class="faint" style="transform:rotate(${open ? 180 : 0}deg);transition:transform .15s">${icon('down')}</span></div>${open ? `<div class="issue-b">${body}</div>` : ''}</div>`;
}

export function renderIssues() {
  const ui = S().ui;
  const d = D();
  const r = roster();
  const { summary } = d.v;
  const f = ui.issueFilter;
  const list = d.v.issues.filter((i) => f === 'all' || i.severity === f);
  const env = liveEnv();
  const c = summary.count;
  const filt = (k, label, n) => `<button class="${f === k ? 'on' : ''}" data-act="issue-filter" data-f="${k}">${label} <span class="faint">${n}</span></button>`;
  const gate = summary.publishable
    ? `<div class="banner ok">${icon('shield')}<div class="grow"><b>No blocking conflicts.</b> ${r.status === 'published' ? 'This roster is published.' : 'The roster can be published.'}</div>${r.status === 'published' ? '' : `<button class="btn primary" data-act="open-publish">${icon('send')} Publish</button>`}</div>`
    : `<div class="banner bad">${icon('alert')}<div class="grow"><b>${c.blocking} blocking conflict${c.blocking > 1 ? 's' : ''} must be resolved before publishing.</b><div class="muted" style="font-size:13px">Mandatory client or labour rules are not met. Resolve them below, or publish with a documented override.</div></div><button class="btn" data-act="auto-repair">${icon('zap')} Auto-repair</button><button class="btn" data-act="open-publish">Override…</button></div>`;
  return `<div class="content-inner col" style="gap:16px">
    ${gate}
    <div class="toolbar" style="margin:0">
      <div class="seg">${filt('all', 'All', d.v.issues.length)}${filt('blocking', 'Blocking', c.blocking)}${filt('warning', 'Warnings', c.warning)}${filt('info', 'Notes & preferences', c.info)}</div>
      <div class="right row"><button class="btn sm" data-act="expand-all">Expand all</button><button class="btn sm" data-act="revalidate">${icon('refresh')} Re-validate</button></div>
    </div>
    <div class="col" style="gap:10px">${list.length ? list.map((i) => issueCard(i, env, ui)).join('') : `<div class="card"><div class="empty">${icon('shield')}<div>Nothing here.</div></div></div>`}</div>
    <div class="hint-box">${icon('info')} <b>Mandatory vs preference.</b> Mandatory items (coverage minimums, rest rules, shift limits) block publishing. Preferences (preferred off-days, fairness) are tracked but always yield to client coverage.</div>
  </div>`;
}
