import { S, D, roster, changesSincePublish } from '../../store.js';
import { esc, icon, badge, relTime } from '../util.js';
import { fmtDate } from '../../engine/dates.js';
import { STATE_META } from '../../engine/model.js';

const IC = { notify: 'bell', publish: 'send', change: 'change', generate: 'sparkles', edit: 'edit' };
const LABEL = { notify: 'Notification', publish: 'Publishing', change: 'Change', generate: 'Generation', edit: 'Edit' };
const CODE = { w: 'W', o: 'WO', p: 'PH', l: 'LV', c: 'CO', x: 'CL', u: 'UA' };

export function renderActivity() {
  const r = roster();
  const log = [...S().log].reverse();
  const ch = changesSincePublish();
  const { ctx, month } = D().A;
  const publishedCard =
    r.status === 'published'
      ? `<div class="card"><div class="card-h"><h3>Published roster</h3>${badge('Published', 'ok')}<span class="faint" style="font-size:12.5px">${relTime(new Date(r.publishedAt).getTime())} by ${esc(r.publishedBy || '')}</span>${r.overrideNote ? badge('Override', 'warn') : ''}</div>
      <div class="card-b">${
        ch.length
          ? `<div class="banner warn" style="margin-bottom:12px">${icon('bell')}<div class="grow"><b>${ch.length} cell${ch.length > 1 ? 's' : ''} differ from what was published.</b><div class="muted" style="font-size:13px">Affected people and pod leads were notified automatically (see the log). Re-publish to make the current roster the new baseline.</div></div><button class="btn primary" data-act="republish">Re-publish</button></div>
          <div class="row wrap" style="gap:6px">${ch.slice(0, 30).map((c) => `<span class="diff-chip"><b>${esc(ctx.empById.get(c.empId)?.name.split(' ')[0])}</b> ${month.days[c.day].dom} ${esc(MONTH3(month))}: <span class="a">${STATE_META[CODE[c.from]].short || 'Work'}</span> ${STATE_META[CODE[c.to]].short || 'Work'}</span>`).join('')}${ch.length > 30 ? `<span class="faint">+${ch.length - 30} more</span>` : ''}</div>`
          : `<div class="muted">The live roster matches what was published. Any later change will notify the people affected.</div>`
      }</div></div>`
      : '';
  return `<div class="content-inner col" style="gap:16px">${publishedCard}
  <div class="card"><div class="card-h"><h3>Audit log & notifications</h3><span class="faint" style="font-size:12.5px">Every generation, edit, change and publish decision</span></div><div class="card-b flush"><div class="timeline">${log
    .map((l) => `<div class="tl-item"><span class="tl-ic" style="${l.type === 'notify' ? 'background:var(--warn-soft);color:var(--warn)' : ''}">${icon(IC[l.type] || 'edit')}</span><div class="grow"><div style="font-size:13.5px">${esc(l.text)}</div><div class="faint" style="font-size:12px">${LABEL[l.type] || ''} · ${relTime(l.t)}</div></div></div>`)
    .join('')}</div></div></div></div>`;
}

const MONTH3 = (m) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m.m - 1];
