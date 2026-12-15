// Pieces used by several views.
import { S, D, roster, getRev } from '../../store.js';
import { previewChange } from '../../engine/changes.js';
import { esc, badge, icon } from '../util.js';
import { fmtRanges } from '../../engine/dates.js';

let cache = { rev: -1, map: new Map() };

/** What-if result for every pending leave that touches the current month (memoised per revision). */
export function pendingImpacts() {
  if (cache.rev === getRev() && cache.month === S().month) return cache.map;
  const map = new Map();
  const { month } = D().A;
  const first = month.days[0].date;
  const last = month.days[month.n - 1].date;
  for (const l of S().cfg.leaves) {
    if (l.status !== 'pending' || l.to < first || l.from > last) continue;
    map.set(l.id, previewChange({ cfg: S().cfg, roster: roster() }, { kind: 'approve', leaveId: l.id }));
  }
  cache = { rev: getRev(), month: S().month, map };
  return map;
}

export function outcomeBadge(res) {
  switch (res.outcome) {
    case 'safe':
      return badge('No impact', 'ok');
    case 'absorbed':
      return badge('Absorbed by backup', 'ok');
    case 'repairable':
      return badge(`Fixable · ${res.repair.diff.woMoves} off-day move${res.repair.diff.woMoves === 1 ? '' : 's'}`, 'info');
    default:
      return badge(`${res.newGapKeys.length || res.newOther.length} gap-day${(res.newGapKeys.length || res.newOther.length) === 1 ? '' : 's'} · needs decision`, 'danger');
  }
}

export function outcomeCopy(res) {
  const g = res.groups.map((x) => `${x.brand} · ${x.process} (${fmtRanges(x.dates)})`).join(', ');
  switch (res.outcome) {
    case 'safe':
      return { title: 'Safe to approve', body: 'Every process keeps its minimum coverage. Nothing in the roster needs to move.', icon: 'shield' };
    case 'absorbed':
      return { title: 'Absorbed by backup cover', body: `The change opens ${res.newGapKeys.length} gap-day${res.newGapKeys.length === 1 ? '' : 's'}, but designated backups are free. Nobody’s weekly off moves — ${res.repair.diff.coversAdded.length} cover${res.repair.diff.coversAdded.length === 1 ? '' : 's'} are added.`, icon: 'shield' };
    case 'repairable':
      return { title: 'Fixable with minimal changes', body: `Coverage can be restored by moving ${res.repair.diff.woMoves} weekly-off day${res.repair.diff.woMoves === 1 ? '' : 's'}${res.repair.diff.coversAdded.length ? ` and adding ${res.repair.diff.coversAdded.length} backup cover${res.repair.diff.coversAdded.length === 1 ? '' : 's'}` : ''}. Everyone else’s schedule stays exactly as published.`, icon: 'zap' };
    default:
      return { title: 'Cannot be absorbed — manager decision needed', body: `${res.newGapKeys.length} duty-day${res.newGapKeys.length === 1 ? '' : 's'} would fall below the required minimum: ${g || 'rule conflicts'}. ${res.repair && res.repair.diff.total ? `Auto-repair can still recover part of it (${res.before.summary.count.blocking === res.repair.blocking ? 'none' : 'some'}).` : ''}`.trim(), icon: 'alert' };
  }
}

export const empName = (id) => esc(S().cfg.employees.find((e) => e.id === id)?.name ?? '—');
export { icon };
