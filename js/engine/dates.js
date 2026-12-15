// Date helpers. All dates are ISO strings (YYYY-MM-DD) and all weekday indexes are
// ISO-style: Monday = 0 ... Sunday = 6. Everything is computed in UTC so the roster
// never shifts because of the viewer's timezone or DST.

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n) => String(n).padStart(2, '0');

export const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function weekdayOf(s) {
  const { y, m, d } = parseISO(s);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(s, n) {
  const { y, m, d } = parseISO(s);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return isoOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function rangeDates(from, to) {
  const out = [];
  if (!from || !to || from > to) return out;
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 800) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function monthKeyOf(s) {
  return s.slice(0, 7);
}

export function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function fmtDate(s, opts = {}) {
  const { m, d } = parseISO(s);
  const wd = WEEKDAYS[weekdayOf(s)];
  const mon = MONTHS[m - 1].slice(0, 3);
  return opts.noWeekday ? `${d} ${mon}` : `${wd} ${d} ${mon}`;
}

/** Collapse a sorted list of ISO dates into readable ranges: "12–14 Jan, 18 Jan". */
export function fmtRanges(dates) {
  if (!dates.length) return '';
  const sorted = [...new Set(dates)].sort();
  const groups = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === addDays(prev, 1)) {
      prev = sorted[i];
    } else {
      groups.push([start, prev]);
      start = prev = sorted[i];
    }
  }
  groups.push([start, prev]);
  return groups
    .map(([a, b]) => {
      if (a === b) return fmtDate(a, { noWeekday: true });
      const pa = parseISO(a);
      const pb = parseISO(b);
      if (pa.m === pb.m) return `${pa.d}–${pb.d} ${MONTHS[pa.m - 1].slice(0, 3)}`;
      return `${fmtDate(a, { noWeekday: true })} – ${fmtDate(b, { noWeekday: true })}`;
    })
    .join(', ');
}

/**
 * Build the calendar for one month.
 * Returns days (with weekday, holiday info, week index) and weeks (Mon–Sun windows
 * clipped to the month) so the engine can enforce "N weekly offs per week".
 */
export function buildMonth(key, holidays = []) {
  const [y, m] = key.split('-').map(Number);
  const n = daysInMonth(y, m);
  const holMap = new Map(holidays.map((h) => [h.date, h.name]));
  const days = [];
  const weeks = [];
  let weekIdx = -1;
  for (let i = 0; i < n; i++) {
    const date = isoOf(y, m, i + 1);
    const wd = weekdayOf(date);
    if (i === 0 || wd === 0) {
      weekIdx++;
      weeks.push({ idx: weekIdx, start: i, end: i, len: 0 });
    }
    const w = weeks[weekIdx];
    w.end = i;
    w.len = w.end - w.start + 1;
    days.push({
      i,
      date,
      dom: i + 1,
      wd,
      week: weekIdx,
      isSun: wd === 6,
      isWeekend: wd >= 5,
      holiday: holMap.get(date) || null,
    });
  }
  return { key, y, m, n, days, weeks, index: new Map(days.map((d) => [d.date, d.i])) };
}
