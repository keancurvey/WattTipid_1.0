// The load model: power, voltage, current, power factor, frequency and the running kWh counter for any minute,
// as a pure function of the profile, the open and closed schedule, the owner's special days and the stored injections
// (events added by scenarios and by the seed). The past is never stored (PLAN.md Section 5.6).
import { MIN, HOUR, DAY, MANILA_OFFSET, weekday } from '../lib/time.js';
import { hash32, signed, unit } from './prng.js';

const shapeCache = new Map();

// Smoothly interpolated hourly shape, evaluated at hour-of-day h (0 to 24).
function shapeAt(shape, h) {
  const a = Math.floor(h) % 24;
  const b = (a + 1) % 24;
  const f = h - Math.floor(h);
  return shape[a] * (1 - f) + shape[b] * f;
}

// Open-hours entries are { open: minutes, close: minutes } or null per weekday (0 = Sunday).
function normalisation(profile, hours) {
  const key = `${profile.id}|${JSON.stringify(hours)}`;
  if (shapeCache.has(key)) return shapeCache.get(key);
  let sum = 0;
  let count = 0;
  for (let wd = 0; wd < 7; wd++) {
    const day = hours[wd];
    if (!day) continue;
    for (let m = day.open; m < day.close; m += 5) {
      sum += shapeAt(profile.shape, m / 60);
      count++;
    }
  }
  const norm = count ? sum / count : 1;
  shapeCache.set(key, norm);
  return norm;
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * @param {object} cfg { profile, hours, specialDays: [{date,kind}], injections: [{id,kind,start,end,params}], dataStart }
 */
export function createModel({ profile, hours, specialDays = [], injections = [], dataStart }) {
  const seed = profile.seed;
  const norm = normalisation(profile, hours);
  const special = new Map();
  for (const s of specialDays) {
    const [y, m, d] = s.date.split('-').map(Number);
    special.set(Math.round(Date.UTC(y, m - 1, d) / DAY), s.kind);
  }
  const list = injections.map((x) => ({ ...x, end: x.end ?? Infinity })).sort((a, b) => a.start - b.start);
  const standby = profile.closedBase - profile.cooling.meanW;
  const coolers = [];
  const n = profile.cooling.cyclers;
  const baseDuty = 0.5;
  if (profile.cooling.meanW > 0) {
    for (let k = 0; k < n; k++) {
      coolers.push({
        period: 9 + k * 3.7 + 6 * unit(seed, 100 + k),
        phase: 200 * unit(seed, 200 + k),
        duty: baseDuty + 0.08 * signed(seed, 300 + k),
        load: profile.cooling.meanW / n / baseDuty,
      });
    }
  }
  const startMin = Math.ceil(dataStart / MIN);
  const counterBase = 100 + 400 * unit(seed, 7);
  const scale = profile.usageScale ?? 1;
  const earlyW = profile.earlyWasteW ?? 0;
  const earlyUntil = dataStart + 14 * DAY;

  const dayIdx = (t) => Math.floor((t + MANILA_OFFSET) / DAY);
  const dayStartOf = (d) => d * DAY - MANILA_OFFSET;
  const minuteOfDayAt = (t) => Math.floor(((t + MANILA_OFFSET) % DAY) / MIN);

  function openSpan(t) {
    const d = dayIdx(t);
    if (special.get(d) === 'closed') return null;
    return hours[weekday(t)];
  }
  function isOpen(t) {
    const span = openSpan(t);
    if (!span) return false;
    const md = minuteOfDayAt(t);
    return md >= span.open && md < span.close;
  }

  function activeInjections(t) {
    const out = [];
    for (const x of list) {
      if (x.start > t) break;
      if (t < x.end) out.push(x);
    }
    return out;
  }

  function minute(m) {
    const t = m * MIN;
    const dIdx = dayIdx(t);
    const wd = weekday(t);
    const open = isOpen(t);
    const active = activeInjections(t);

    // Cooling and pump cycling (duty grows with an inefficiency injection).
    let dutyGrow = 1;
    for (const x of active) {
      if (x.kind === 'inefficiency') dutyGrow += (x.params.pct / 100) * clamp((t - x.start) / x.params.rampMs, 0, 1);
    }
    let cooling = 0;
    for (const c of coolers) {
      const duty = Math.min(0.95, c.duty * dutyGrow);
      if (((m + c.phase) % c.period) / c.period < duty) cooling += c.load;
    }
    let p = standby + cooling;
    const noise = 1 + 0.03 * signed(seed, m * 3 + 1);
    if (open) {
      const h = (m * MIN + MANILA_OFFSET) % DAY / HOUR;
      const dayFactor = 1 + 0.07 * signed(seed, 5000 + dIdx);
      const wk = wd === 0 || wd === 6 ? profile.weekendFactor : 1;
      const extra = (profile.openMean - profile.closedBase) * (shapeAt(profile.shape, h) / norm) * dayFactor * wk;
      p += extra;
      if (unit(seed, m * 7 + 2) < profile.surgeRate) {
        p += Math.max(0, profile.peak - p) * (0.5 + 0.5 * unit(seed, m * 7 + 5));
      }
    }
    p = p * scale * noise;
    if (t < earlyUntil) p += earlyW;

    let pf = profile.pf + 0.004 + 0.012 * unit(seed, m * 11 + 4);
    let v = profile.vBase + 1.2 * Math.sin(2 * Math.PI * (((t + MANILA_OFFSET) % DAY) / DAY - 0.3)) + 0.5 * signed(seed, m * 5 + 3) - (p / profile.peak);
    v = clamp(v, 227.5, 232.5);

    for (const x of active) {
      const pr = x.params;
      if (x.kind === 'afterHours') p += pr.extraW;
      else if (x.kind === 'baseDrift') p += pr.riseW * clamp((t - x.start) / pr.rampMs, 0, 1);
      else if (x.kind === 'spike') {
        p = Math.max(p, pr.factor * profile.peak) * (0.95 + 0.1 * unit(seed, m * 13 + 6));
        pf = 0.7;
      } else if (x.kind === 'lowPf') pf = pr.pf + 0.01 * signed(seed, m * 17 + 8);
      else if (x.kind === 'voltage') v = pr.v + 0.6 * signed(seed, m * 19 + 9);
      else if (x.kind === 'heavyDay' && open) p += pr.extraW;
    }
    p = Math.max(0, p);
    const f = 60 + 0.05 * signed(seed, m * 23 + 10);
    const i = p / (v * pf);
    return { t, p, v, i, pf, f };
  }

  // Energy counter: kWh at the start of minute m, from the first minute of data (summed day by day and cached).
  const cum = new Map();
  function energyBeforeDay(d) {
    const first = dayIdx(startMin * MIN);
    if (d <= first) return 0;
    if (cum.has(d)) return cum.get(d);
    let from = first;
    let acc = 0;
    for (let k = d - 1; k >= first; k--) {
      if (cum.has(k)) {
        from = k;
        acc = cum.get(k);
        break;
      }
    }
    for (let k = from; k < d; k++) {
      const ds = Math.max(dayStartOf(k), startMin * MIN);
      const de = dayStartOf(k + 1);
      let e = 0;
      for (let m = Math.ceil(ds / MIN); m < de / MIN; m++) e += minute(m).p / 60000;
      acc += e;
      cum.set(k + 1, acc);
    }
    return cum.get(d);
  }
  function kwhAtMinute(m) {
    if (m <= startMin) return counterBase;
    const d = dayIdx(m * MIN);
    let e = energyBeforeDay(d);
    for (let k = Math.max(Math.ceil(dayStartOf(d) / MIN), startMin); k < m; k++) e += minute(k).p / 60000;
    return counterBase + e;
  }

  // Sequential 5-second records (what the unit reports), with the counter carried along cheaply.
  function records(fromTs, toTs, stepMs = 5000) {
    const out = [];
    let t = Math.ceil(fromTs / stepMs) * stepMs;
    if (t > toTs) return out;
    let m = Math.floor(t / MIN);
    let kwh = kwhAtMinute(m);
    let row = minute(m);
    for (; t <= toTs; t += stepMs) {
      const mm = Math.floor(t / MIN);
      while (m < mm) {
        kwh += row.p / 60000;
        m++;
        row = minute(m);
      }
      const j = hash32(seed, Math.floor(t / 5000) + 77);
      const jit = (j / 4294967296 - 0.5) * 0.02;
      const p = row.p * (1 + jit);
      const v = row.v + jit * 6;
      out.push({
        ts: new Date(t).toISOString().replace('.000Z', 'Z'),
        seq: Math.floor(t / 5000),
        v: +v.toFixed(1),
        i: +(p / (v * row.pf)).toFixed(3),
        p: +p.toFixed(1),
        pf: +row.pf.toFixed(2),
        f: +row.f.toFixed(1),
        kwh: +(kwh + (row.p * ((t - m * MIN) / 3600000)) / 1000).toFixed(3),
      });
    }
    return out;
  }

  return {
    profile,
    minute,
    minutes(fromTs, toTs) {
      const out = [];
      for (let m = Math.ceil(fromTs / MIN); m * MIN < toTs; m++) out.push(minute(m));
      return out;
    },
    records,
    isOpen,
    kwhAt: (t) => {
      const m = Math.floor(t / MIN);
      return kwhAtMinute(m) + (minute(m).p * (t - m * MIN)) / 3600000 / 1000;
    },
    energyKwh: (t0, t1) => {
      const a = Math.floor(t0 / MIN);
      const b = Math.floor(t1 / MIN);
      let e = 0;
      for (let m = a; m < b; m++) e += minute(m).p / 60000;
      return e;
    },
    openSpan,
    dataStart,
  };
}
