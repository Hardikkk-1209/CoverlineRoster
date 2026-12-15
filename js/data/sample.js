// Fictional but realistic sample organisation: 35 people, 4 pods, 24 brands.
//
// Staffing pattern (matches the brief):
//   • 19 of 24 brands (79%) are run by ONE dedicated employee across all their processes.
//     3 of those employees look after two single-owner brands each.
//   • 5 brands have 2–3 employees, split across processes, with overlap (shared processes).
//   • 6 single-owner brands operate 7 days a week, so their owner's weekly off needs a
//     designated backup (floaters + pod leads).
//
// Everything below is data, not code: add / edit / remove any of it in the UI.

import { CALENDARS, DEFAULT_SETTINGS } from '../engine/model.js';

const SHIFTS = {
  gen: { label: 'General', start: '09:00', end: '18:00' },
  morn: { label: 'Morning', start: '07:00', end: '16:00' },
  eve: { label: 'Evening', start: '14:00', end: '23:00' },
};

const PROCESSES = [
  { code: 'CS', name: 'Customer Support' },
  { code: 'ACC', name: 'Abandoned Cart Conversion' },
  { code: 'RET', name: 'Retention' },
  { code: 'NDR', name: 'Non-Delivery Report' },
];

export function buildSample() {
  const employees = [];
  const brands = [];
  const duties = [];
  const assignments = [];
  let aSeq = 0;

  const pods = [
    { id: 'pod-orion', name: 'Orion', leadId: 'e-aditi' },
    { id: 'pod-vega', name: 'Vega', leadId: 'e-rohan' },
    { id: 'pod-lyra', name: 'Lyra', leadId: 'e-sneha' },
    { id: 'pod-sirius', name: 'Sirius', leadId: 'e-imran' },
  ];

  const emp = (first, last, pod, o = {}) => {
    employees.push({
      id: 'e-' + first.toLowerCase(),
      name: `${first} ${last}`,
      title: o.title || 'Support Executive',
      podId: 'pod-' + pod,
      weeklyOffs: o.k ?? 1,
      prefOffWeekdays: o.pref || [],
      blockedWeekdays: o.blocked || [],
      workPattern: o.pattern || 'DAILY_EX_PH',
      active: true,
    });
    return 'e-' + first.toLowerCase();
  };

  const brandColors = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444', '#06b6d4', '#f97316', '#84cc16', '#d946ef'];
  const brand = (name, pod) => {
    const id = 'b-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    brands.push({ id, name, color: brandColors[brands.length % brandColors.length], podId: 'pod-' + pod, active: true });
    return id;
  };

  const duty = (brandId, process, cal, o = {}) => {
    const c = CALENDARS[cal];
    const id = `d-${brandId.slice(2)}-${process.toLowerCase()}`;
    duties.push({
      id,
      brandId,
      process,
      weekdays: [...c.weekdays],
      holidays: c.holidays,
      minStaff: o.min ?? 1,
      weekdayMin: o.wdMin || {},
      dateOverrides: o.dates || [],
      shift: { ...(o.shift || SHIFTS.gen) },
      active: true,
    });
    return id;
  };

  const assign = (empId, dutyId, allocation, role = 'primary') => {
    assignments.push({ id: 'a' + ++aSeq, empId, dutyId, role, allocation: role === 'backup' ? 0 : allocation });
  };

  /* ── pod leads & floaters (no primary duties; they are the safety net) ── */
  emp('Aditi', 'Sharma', 'orion', { title: 'Pod Lead', pattern: 'MON_SAT_EX_PH' });
  emp('Rohan', 'Mehta', 'vega', { title: 'Pod Lead', pattern: 'MON_SAT_EX_PH' });
  emp('Sneha', 'Kulkarni', 'lyra', { title: 'Pod Lead', pattern: 'MON_SAT_EX_PH' });
  emp('Imran', 'Qureshi', 'sirius', { title: 'Pod Lead', pattern: 'MON_SAT_EX_PH' });
  emp('Zoya', 'Khan', 'orion', { title: 'Floater', pattern: 'ALL365' });
  emp('Dev', 'Malhotra', 'vega', { title: 'Floater', pattern: 'ALL365' });

  /* ── single-owner brands (19) ── */
  // Aurora Jewels — Mon–Sat, sole owner, NO backup configured on purpose (demo of a hard gap)
  let b = brand('Aurora Jewels', 'orion');
  emp('Anika', 'Rao', 'orion', { pref: [0] });
  assign('e-anika', duty(b, 'CS', 'MON_SAT_EX_PH'), 70);
  assign('e-anika', duty(b, 'ACC', 'MON_SAT_EX_PH'), 30);

  // Nimbus Wearables — CS runs 365 days (evening), NDR Mon–Sat
  b = brand('Nimbus Wearables', 'vega');
  emp('Karthik', 'Nair', 'vega', { pref: [6] });
  let d = duty(b, 'CS', 'ALL365', { shift: SHIFTS.eve });
  assign('e-karthik', d, 70);
  assign('e-zoya', d, 0, 'backup');
  assign('e-dev', d, 0, 'backup');
  d = duty(b, 'NDR', 'MON_SAT_EX_PH', { shift: SHIFTS.eve });
  assign('e-karthik', d, 30);
  assign('e-zoya', d, 0, 'backup');
  assign('e-dev', d, 0, 'backup');

  b = brand('Verdant Teas', 'orion');
  emp('Tanvi', 'Joshi', 'orion');
  d = duty(b, 'CS', 'MON_SAT_EX_PH');
  assign('e-tanvi', d, 65);
  assign('e-aditi', d, 0, 'backup');
  d = duty(b, 'RET', 'MON_SAT_EX_PH');
  assign('e-tanvi', d, 35);
  assign('e-aditi', d, 0, 'backup');

  // Pixel Pods — CS daily (morning), ACC Mon–Sat
  b = brand('Pixel Pods', 'vega');
  emp('Nikhil', 'Bhatt', 'vega', { pref: [2] });
  d = duty(b, 'CS', 'DAILY_EX_PH', { shift: SHIFTS.morn });
  assign('e-nikhil', d, 70);
  assign('e-dev', d, 0, 'backup');
  assign('e-rohan', d, 0, 'backup');
  d = duty(b, 'ACC', 'MON_SAT_EX_PH', { shift: SHIFTS.morn });
  assign('e-nikhil', d, 30);
  assign('e-dev', d, 0, 'backup');
  assign('e-rohan', d, 0, 'backup');

  // Saffron Home — three processes, one owner (note: allocation deliberately totals 110%)
  b = brand('Saffron Home', 'orion');
  emp('Priya', 'Menon', 'orion');
  for (const [proc, alloc] of [['CS', 50], ['ACC', 30], ['NDR', 30]]) {
    d = duty(b, proc, 'MON_SAT_EX_PH');
    assign('e-priya', d, alloc);
    assign('e-aditi', d, 0, 'backup');
  }

  // Arjun — owns TWO brands (Mosaic Kids + Helix Fitness)
  emp('Arjun', 'Desai', 'orion');
  b = brand('Mosaic Kids', 'orion');
  assign('e-arjun', duty(b, 'CS', 'MON_SAT_EX_PH'), 50);
  b = brand('Helix Fitness', 'orion');
  assign('e-arjun', duty(b, 'CS', 'MON_SAT_EX_PH'), 50);

  // Drift Luggage — CS runs 365
  b = brand('Drift Luggage', 'vega');
  emp('Fatima', 'Sheikh', 'vega', { pref: [6, 5] });
  d = duty(b, 'CS', 'ALL365');
  assign('e-fatima', d, 70);
  assign('e-zoya', d, 0, 'backup');
  assign('e-dev', d, 0, 'backup');
  d = duty(b, 'ACC', 'MON_SAT_EX_PH');
  assign('e-fatima', d, 30);
  assign('e-zoya', d, 0, 'backup');
  assign('e-dev', d, 0, 'backup');

  b = brand('Ember Candles', 'vega');
  emp('Vikram', 'Singh', 'vega');
  for (const [proc, alloc] of [['CS', 60], ['RET', 40]]) {
    d = duty(b, proc, 'MON_SAT_EX_PH');
    assign('e-vikram', d, alloc);
    assign('e-rohan', d, 0, 'backup');
  }

  // Leela — owns TWO brands (Orchid Organics + Tundra Apparel)
  emp('Leela', 'Pillai', 'lyra');
  b = brand('Orchid Organics', 'lyra');
  assign('e-leela', duty(b, 'CS', 'MON_SAT_EX_PH'), 35);
  assign('e-leela', duty(b, 'NDR', 'MON_SAT_EX_PH'), 25);
  b = brand('Tundra Apparel', 'lyra');
  assign('e-leela', duty(b, 'CS', 'MON_SAT_EX_PH'), 40);

  // Quill Stationery — daily ex-PH
  b = brand('Quill Stationery', 'lyra');
  emp('Harsh', 'Vora', 'lyra', { pref: [0] });
  d = duty(b, 'CS', 'DAILY_EX_PH');
  assign('e-harsh', d, 100);
  assign('e-zoya', d, 0, 'backup');
  assign('e-sneha', d, 0, 'backup');

  b = brand('Bloom Baby', 'lyra');
  emp('Ishaan', 'Kapoor', 'lyra');
  for (const [proc, alloc] of [['CS', 65], ['ACC', 35]]) {
    d = duty(b, proc, 'MON_SAT_EX_PH');
    assign('e-ishaan', d, alloc);
    assign('e-sneha', d, 0, 'backup');
  }

  // Atlas Outdoors — CS 365 (morning)
  b = brand('Atlas Outdoors', 'lyra');
  emp('Diya', 'Chawla', 'lyra', { pref: [6] });
  d = duty(b, 'CS', 'ALL365', { shift: SHIFTS.morn });
  assign('e-diya', d, 75);
  assign('e-dev', d, 0, 'backup');
  assign('e-sneha', d, 0, 'backup');
  d = duty(b, 'NDR', 'MON_SAT_EX_PH', { shift: SHIFTS.morn });
  assign('e-diya', d, 25);
  assign('e-dev', d, 0, 'backup');
  assign('e-sneha', d, 0, 'backup');

  b = brand('Velvet Beauty', 'sirius');
  emp('Rahul', 'Pawar', 'sirius');
  for (const [proc, alloc] of [['CS', 50], ['ACC', 30], ['RET', 20]]) {
    d = duty(b, proc, 'MON_SAT_EX_PH');
    assign('e-rahul', d, alloc);
    assign('e-imran', d, 0, 'backup');
  }

  // Sana — owns TWO brands (Cedar Furniture + Maple Snacks)
  emp('Sana', 'Ahmed', 'sirius');
  b = brand('Cedar Furniture', 'sirius');
  assign('e-sana', duty(b, 'CS', 'MON_SAT_EX_PH'), 40);
  assign('e-sana', duty(b, 'NDR', 'MON_SAT_EX_PH'), 20);
  b = brand('Maple Snacks', 'sirius');
  assign('e-sana', duty(b, 'CS', 'MON_SAT_EX_PH'), 40);

  // Nova Gadgets — daily ex-PH, evening
  b = brand('Nova Gadgets', 'sirius');
  emp('Yash', 'Trivedi', 'sirius', { pref: [4] });
  d = duty(b, 'CS', 'DAILY_EX_PH', { shift: SHIFTS.eve });
  assign('e-yash', d, 70);
  assign('e-zoya', d, 0, 'backup');
  assign('e-imran', d, 0, 'backup');
  d = duty(b, 'ACC', 'MON_SAT_EX_PH', { shift: SHIFTS.eve });
  assign('e-yash', d, 30);
  assign('e-zoya', d, 0, 'backup');
  assign('e-imran', d, 0, 'backup');

  b = brand('Sora Eyewear', 'sirius');
  emp('Mira', 'Banerjee', 'sirius');
  for (const [proc, alloc] of [['CS', 60], ['RET', 40]]) {
    d = duty(b, proc, 'MON_SAT_EX_PH');
    assign('e-mira', d, alloc);
    assign('e-imran', d, 0, 'backup');
  }

  /* ── multi-employee brands (5) ── */
  // Lumen Skincare — 3 people, three processes, every person on two of them (overlap)
  b = brand('Lumen Skincare', 'orion');
  emp('Isha', 'Verma', 'orion', { pref: [6] });
  emp('Kabir', 'Anand', 'orion', { pref: [5] });
  emp('Meera', 'Iyer', 'orion', { pref: [2] });
  const lumenCS = duty(b, 'CS', 'ALL365', {
    dates: [15, 16, 17].map((n) => ({ date: `2027-01-${n}`, min: 2, note: 'Winter Sale weekend' })),
  });
  const lumenACC = duty(b, 'ACC', 'DAILY_EX_PH');
  const lumenNDR = duty(b, 'NDR', 'MON_SAT_EX_PH');
  assign('e-isha', lumenCS, 60);
  assign('e-isha', lumenACC, 40);
  assign('e-kabir', lumenCS, 70);
  assign('e-kabir', lumenNDR, 30);
  assign('e-meera', lumenACC, 60);
  assign('e-meera', lumenNDR, 40);

  // Barrel & Oak — CS needs 2 on weekdays, 1 on weekends; three people share it
  b = brand('Barrel & Oak', 'vega');
  emp('Rohit', 'Saxena', 'vega', { k: 2, pref: [5, 6] });
  emp('Neha', 'Gupta', 'vega', { pref: [6] });
  emp('Omar', 'Farooq', 'vega', { pref: [1] });
  const boCS = duty(b, 'CS', 'DAILY_EX_PH', { min: 2, wdMin: { 5: 1, 6: 1 } });
  const boACC = duty(b, 'ACC', 'MON_SAT_EX_PH');
  assign('e-rohit', boCS, 100);
  assign('e-neha', boCS, 60);
  assign('e-neha', boACC, 40);
  assign('e-omar', boCS, 60);
  assign('e-omar', boACC, 40);

  // Zesty Pantry — CS 365 shared by two, NDR owned by one of them
  b = brand('Zesty Pantry', 'lyra');
  emp('Kavya', 'Reddy', 'lyra', { pref: [6] });
  emp('Siddharth', 'Rao', 'lyra', { pref: [2] });
  const zCS = duty(b, 'CS', 'ALL365');
  const zNDR = duty(b, 'NDR', 'MON_SAT_EX_PH');
  assign('e-kavya', zCS, 60);
  assign('e-kavya', zNDR, 40);
  assign('e-siddharth', zCS, 100);

  // Fable Footwear — CS daily shared, RET owned by one
  b = brand('Fable Footwear', 'sirius');
  emp('Jaya', 'Krishnan', 'sirius', { pref: [6] });
  emp('Manav', 'Chopra', 'sirius', { pref: [3] });
  const fCS = duty(b, 'CS', 'DAILY_EX_PH');
  const fRET = duty(b, 'RET', 'MON_SAT_EX_PH');
  assign('e-jaya', fCS, 40);
  assign('e-jaya', fRET, 60);
  assign('e-manav', fCS, 100);

  // Kindred Pets — 3 people, CS 365 shared; Tara cannot work Sundays (availability rule)
  b = brand('Kindred Pets', 'sirius');
  emp('Pranav', 'Kulkarni', 'sirius', { pref: [6] });
  emp('Tara', 'Nambiar', 'sirius', { blocked: [6] });
  emp('Ujjwal', 'Rathi', 'sirius');
  const kCS = duty(b, 'CS', 'ALL365');
  const kACC = duty(b, 'ACC', 'MON_SAT_EX_PH');
  const kNDR = duty(b, 'NDR', 'MON_SAT_EX_PH');
  assign('e-pranav', kCS, 60);
  assign('e-pranav', kACC, 40);
  assign('e-tara', kCS, 60);
  assign('e-tara', kNDR, 40);
  assign('e-ujjwal', kACC, 50);
  assign('e-ujjwal', kNDR, 50);

  const holidays = [
    { date: '2026-12-25', name: 'Christmas Day' },
    { date: '2027-01-01', name: "New Year's Day" },
    { date: '2027-01-14', name: 'Makar Sankranti' },
    { date: '2027-01-26', name: 'Republic Day' },
    { date: '2027-03-22', name: 'Holi' },
    { date: '2027-08-15', name: 'Independence Day' },
    { date: '2027-10-02', name: 'Gandhi Jayanti' },
    { date: '2027-12-25', name: 'Christmas Day' },
  ];

  let lSeq = 0;
  const leave = (empId, from, to, type, status, note) => ({ id: 'l' + ++lSeq, empId, from, to, type, status, note, requestedAt: '2026-12-10' });
  const leaves = [
    // approved — already baked into the generated roster
    leave('e-isha', '2027-01-18', '2027-01-19', 'planned', 'approved', 'Family function'),
    leave('e-fatima', '2027-01-08', '2027-01-08', 'sick', 'approved', 'Medical appointment'),
    leave('e-karthik', '2027-01-20', '2027-01-21', 'planned', 'approved', 'Travel'),
    leave('e-rohit', '2027-01-04', '2027-01-04', 'compoff', 'approved', 'Comp-off for 25 Dec'),
    leave('e-meera', '2027-01-11', '2027-01-11', 'planned', 'approved', 'Bank work'),
    // pending — the change-handling demo
    leave('e-anika', '2027-01-12', '2027-01-14', 'planned', 'pending', 'Cousin’s wedding'),
    leave('e-arjun', '2027-01-27', '2027-01-28', 'planned', 'pending', 'Visa appointment'),
    leave('e-kavya', '2027-01-20', '2027-01-22', 'planned', 'pending', 'Out of town'),
    leave('e-kabir', '2027-01-05', '2027-01-06', 'planned', 'pending', 'Personal'),
  ];

  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    processes: PROCESSES,
    pods,
    employees,
    brands,
    duties,
    assignments,
    holidays,
    leaves,
  };
}

export const SAMPLE_MONTH = '2027-01';
