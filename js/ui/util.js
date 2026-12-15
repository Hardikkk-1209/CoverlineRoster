// Small UI helpers: escaping, icons, avatars, badges.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const P = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  change: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  history: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  edit: '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  umbrella: '<path d="M23 12a11.05 11.05 0 0 0-22 0zM12 12v8a2 2 0 0 0 4 0"/>',
  flask: '<path d="M10 2v7.5L4 20a1.5 1.5 0 0 0 1.3 2h13.4a1.5 1.5 0 0 0 1.3-2l-6-10.5V2M8.5 2h7M7 16h10"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-15.5-6.3L3 8M3 3v5h5M3 12a9 9 0 0 0 15.5 6.3L21 16M16 16h5v5"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  chevsLeft: '<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
};

export const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

const PALETTE = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444', '#06b6d4', '#f97316', '#84cc16', '#d946ef'];
export function hue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
export const avatar = (name, id, cls = '') => `<span class="avatar ${cls}" style="background:${hue(id || name)}">${esc(initials(name))}</span>`;

export const badge = (text, kind = '', title = '') => `<span class="badge ${kind}"${title ? ` title="${esc(title)}"` : ''}>${text}</span>`;

export const sevBadge = (s) => badge(s === 'blocking' ? 'Blocking' : s === 'warning' ? 'Warning' : 'Info', s === 'blocking' ? 'danger' : s === 'warning' ? 'warn' : 'info');
export const sevIcon = (s) => `<span class="sev ${s}">${icon(s === 'info' ? 'info' : 'alert')}</span>`;

export const pct = (n, d = 0) => `${n.toFixed(d)}%`;

export const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const WD3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function download(filename, text, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export const relTime = (t) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

/** Friendly empty-state illustration (inbox with floating accents), theme-aware via CSS variables. */
export const emptyArt = () => `<svg viewBox="0 0 200 160" fill="none" aria-hidden="true">
  <ellipse cx="100" cy="146" rx="62" ry="8" fill="var(--t-violet-bg)" opacity=".8"/>
  <circle cx="100" cy="72" r="54" fill="var(--t-violet-bg)"/>
  <circle cx="132" cy="40" r="9" fill="#f59e0b"/>
  <circle cx="44" cy="52" r="4" fill="#f59e0b"/>
  <circle cx="160" cy="112" r="3.5" fill="var(--text-3)"/>
  <path d="M164 58v10M159 63h10" stroke="var(--t-violet)" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M62 78 72 60a8 8 0 0 1 7-4h42a8 8 0 0 1 7 4l10 18v28a10 10 0 0 1-10 10H72a10 10 0 0 1-10-10z" fill="var(--surface)" stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M62 80h25a3 3 0 0 1 3 3 10 10 0 0 0 10 10 10 10 0 0 0 10-10 3 3 0 0 1 3-3h25" stroke="var(--ink)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** Signed-in planner shown in the greeting and top bar. Edit here to personalise the demo. */
export const PLANNER = { name: 'hardik patil', first: 'hardik', role: 'Roster manager' };
export const greeting = (d = new Date()) => (d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening');

/** Greeting-card illustration: a planner pinning pastel days onto a big calendar board. */
export const sceneArt = () => `<svg viewBox="0 0 420 230" fill="none" aria-hidden="true">
  <ellipse cx="236" cy="214" rx="150" ry="10" fill="var(--t-violet-bg)" opacity=".7"/>
  <rect x="150" y="26" width="226" height="168" rx="22" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="2"/>
  <rect x="150" y="26" width="226" height="40" rx="22" fill="var(--primary)"/>
  <rect x="150" y="48" width="226" height="18" fill="var(--primary)"/>
  <circle cx="190" cy="26" r="7" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>
  <circle cx="336" cy="26" r="7" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>
  <g class="sc-tiles">
    <rect x="168" y="80" width="38" height="30" rx="9" fill="var(--pc-lav)"/>
    <rect x="212" y="80" width="38" height="30" rx="9" fill="var(--pc-pink)"/>
    <rect x="256" y="80" width="38" height="30" rx="9" fill="var(--pc-yel)"/>
    <rect x="300" y="80" width="58" height="30" rx="9" fill="var(--pc-grey)"/>
    <rect x="168" y="116" width="38" height="30" rx="9" fill="var(--pc-yel)"/>
    <rect x="212" y="116" width="38" height="30" rx="9" fill="var(--pc-lav)"/>
    <rect x="256" y="116" width="38" height="30" rx="9" fill="var(--pc-lav)"/>
    <rect x="300" y="116" width="58" height="30" rx="9" fill="var(--pc-pink)"/>
    <rect x="168" y="152" width="38" height="30" rx="9" fill="var(--pc-grey)"/>
    <rect x="212" y="152" width="38" height="30" rx="9" fill="var(--pc-lav)"/>
    <rect x="256" y="152" width="102" height="30" rx="9" stroke="var(--border-strong)" stroke-width="2" stroke-dasharray="6 5"/>
  </g>
  <g class="sc-badge"><circle cx="376" cy="62" r="20" fill="#34d399"/><path d="m367 62 6 6 11-12" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>
  <!-- planner -->
  <g class="sc-person">
    <path d="M70 202c0-30 6-62 28-62s28 32 28 62z" fill="var(--primary)"/>
    <rect x="80" y="196" width="14" height="22" rx="6" fill="#2b2250"/><rect x="104" y="196" width="14" height="22" rx="6" fill="#2b2250"/>
    <circle cx="98" cy="112" r="21" fill="#f2c9a5"/>
    <path d="M77 108c-2-20 12-30 28-26 12 3 18 14 16 26-6-9-14-12-26-11-8 1-14 5-18 11z" fill="#2b2250"/>
    <path d="m118 156 38-26" stroke="var(--primary)" stroke-width="15" stroke-linecap="round"/>
    <circle cx="160" cy="127" r="8" fill="#f2c9a5"/>
    <path d="M168 120l8-8" stroke="#2b2250" stroke-width="4" stroke-linecap="round"/>
  </g>
  <circle cx="34" cy="60" r="5" fill="#f59e0b"/><circle cx="410" cy="150" r="4" fill="var(--text-3)"/>
  <path d="M30 150v12M24 156h12" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
</svg>`;

/** Status-column illustration: an umbrella = backup cover. */
export const umbrellaArt = () => `<svg viewBox="0 0 200 230" fill="none" aria-hidden="true">
  <ellipse cx="100" cy="218" rx="62" ry="7" fill="var(--t-violet-bg)" opacity=".8"/>
  <path d="M100 14C54 14 20 50 18 98c10-12 22-12 33-1 10-12 24-12 33 0 6-9 10-11 16-11s10 2 16 11c9-12 23-12 33 0 11-11 23-11 33 1-2-48-36-84-82-84z" fill="var(--pc-lav)"/>
  <path d="M100 14c-18 14-30 44-32 83 8-6 12 0 16 0 6-9 10-11 16-11z" fill="var(--primary)"/>
  <path d="M100 14c18 14 30 44 32 83-8-6-12 0-16 0-6-9-10-11-16-11z" fill="var(--primary)"/>
  <path d="M100 14c-8 18-12 44-12 72 4 0 8 0 12 0 4 0 8 0 12 0 0-28-4-54-12-72z" fill="#a89cf7" opacity=".85"/>
  <path d="M100 86v104a14 14 0 0 1-28 0" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/>
  <circle cx="100" cy="12" r="5" fill="var(--ink)"/>
  <g class="um-pots"><path d="M42 218h20l-3-20H45z" fill="var(--primary)"/><path d="M52 198c-8-10-6-20 0-28 6 8 8 18 0 28z" fill="#34d399"/><path d="M150 218h20l-3-20h-14z" fill="var(--primary)"/><path d="M160 198c8-10 6-20 0-28-6 8-8 18 0 28z" fill="#34d399"/></g>
</svg>`;

/** Dotted progress ring (48 ticks); `pct` 0–100 lights up that share. */
export const dotRing = (pct, n = 48) => {
  const on = Math.round((Math.max(0, Math.min(100, pct)) / 100) * n);
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r0 = 74, r1 = 74 + 6 + (i % 4 === 0 ? 4 : 0);
    s += `<line class="${i < on ? 'on' : ''}" style="--k:${i}" x1="${(100 + Math.cos(a) * r0).toFixed(1)}" y1="${(100 + Math.sin(a) * r0).toFixed(1)}" x2="${(100 + Math.cos(a) * r1).toFixed(1)}" y2="${(100 + Math.sin(a) * r1).toFixed(1)}"/>`;
  }
  return `<svg viewBox="0 0 200 200" class="dotring" aria-hidden="true">${s}</svg>`;
};

/** "10.29 am" — the soft-dashboard clock format. */
export const clockText = (d = new Date()) => {
  const h = d.getHours();
  return `${h % 12 || 12}.${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
