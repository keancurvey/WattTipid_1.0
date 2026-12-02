// Every rule value, limit, schedule and default (PLAN.md Section 5.11). Components never hard-code these.
const MIN = 60 * 1000;

export const THRESHOLDS = {
  // Voltage limits: 230 V nominal, +/-10 percent (to be confirmed against the Philippine Distribution Code).
  voltage: { nominal: 230, tolerancePct: 10, low: 207, high: 253, faultPct: 15 },
  // Power factor limit 0.85, sustained 15 minutes.
  powerFactor: { limit: 0.85, sustainedMin: 15 },
  // Over-current: above 90 percent of the owner's rated current.
  current: { ratedAmpsDefault: 30, overFraction: 0.9 },
  // Load limit: owner's limit, sustained 10 minutes.
  load: { limitWDefault: 3000, sustainedMin: 10 },
  // 1-minute aggregates, 5-minute windows, AI cycle every 15 minutes.
  windows: { aggregateMin: 1, windowMin: 5, cycleMin: 15, ruleScanMin: 1, lookbackMin: 24 * 60 },
  // Warm-up: under 7 days only the rule checks run; 14 days recommended.
  warmup: { minDays: 7, recommendedDays: 14 },
  // Baseline: median and MAD by hour of week and day type; flag above 3 deviations; update weekly.
  baseline: { deviationLimit: 3, updateDays: 7, minExcessW: 100, spreadFloorW: 15, madScale: 1.4826 },
  // A flag must last this many consecutive windows (rules have their own entries below).
  persistence: {
    windows: 3,
    voltageWindows: 1,
    overCurrentWindows: 1,
    loadLimitWindows: 2,
    powerFactorWindows: 3,
    anomalyWindows: 1,
  },
  // A deterministic stand-in for the anomaly score; the threshold is configuration.
  anomaly: { threshold: 0.85, scaleRatio: 0.6, burstRatio: 1.8 },
  // Gaps: up to 5 minutes are filled, longer ones are flagged and skipped.
  gaps: { fillMaxMin: 5 },
  // Drift checks (base load drift and equipment inefficiency drift) work on daily values.
  drift: { baseLoadRiseW: 30, inefficiencyPct: 10, floorShare: 0.6, referenceFromDays: 14, referenceToDays: 28, recentDays: 3 },
  // Loss quantification: loss kWh = (actual - expected) x duration; loss pesos = loss kWh x tariff.
  // Severity (A7): the two drift types use the pesos rule only, because "lasts 30 minutes" has no meaning for a drift over days.
  severity: {
    mediumMin: 30,
    mediumPhp: 20,
    highMin: 120,
    highPhp: 100,
    voltageDeviationPct: 15,
    mergeGapMin: 15,
  },
  // Email: one per alert event, high severity and the monthly summary, at most 4 an hour.
  email: { maxPerHour: 4 },
  quietHours: { from: '22:00', to: '06:00' },
  snoozeOptions: ['1h', '4h', 'until6am'],
  // Banner (D9): a banner is shown for alerts raised in the last few minutes and goes away by itself.
  banner: { autoDismissSec: 8, recentMin: 2 },
  // Alert detail (D7): how much of the load shows around an alert; events longer than a day are drawn per hour.
  alertChart: { padMin: 60, hourlyAboveMin: 360, hourlyPadDays: 2 },
  retention: { rawDays: 30 },
  // Live update: a record every 5 s, an upload every 10 s, at most 100 records per batch.
  live: { recordSec: 5, uploadSec: 10, maxBatch: 100, ringSize: 120, offlineAfterMin: 3 },
  // Ingest range checks (field ranges of the unit's batch JSON, spec Section 6).
  ranges: { v: [0, 300], i: [0, 100], p: [0, 25000], pf: [0, 1], f: [45, 65], kwh: [0, 1e7] },
  tariffDefault: 12.8,
  password: { minLength: 8, lockoutAfter: 5, lockoutSec: 30, codeDigits: 6, codeValidMin: 10 },
  // Version of the Terms and consent text. Raising it asks every owner to accept again.
  consent: { version: '1.0' },
  // Savings (assumption 10) and projection (assumption 11).
  savings: { baselineDays: 14, currentDays: 30 },
  projection: { ratioMin: 0.8, ratioMax: 1.25 },
  // Data quality bands (admin).
  dataQuality: { goodPct: 95, fairPct: 85 },
  latencyMs: { min: 250, max: 700 },
  // Establishment setup (D2): the choices and defaults of the form. Purok stops the address (CLAUDE.md Section 5, rule 9).
  setup: {
    barangayDefault: 'Tinga Labac',
    puroks: [1, 2, 3, 4, 5],
    businessTypes: ['eatery', 'bakery', 'sariSari', 'waterRefilling', 'coldStorage', 'computerShop', 'barbershop', 'hardware', 'laundry', 'other'],
    defaultHours: { days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '17:00' },
    tariffMax: 100,
    budgetMax: 1000000,
  },
  // Home (D4): the live chart ranges in minutes, how long the "data caught up" notice stays, and the persistence of the status.
  home: { chartMinutes: [15, 30, 60], chartMinutesDefault: 30, caughtUpNoticeMin: 10, aboveBandWindows: 2 },
  // Usage (D5, D6, D11): the longest period a chart or an export may cover, how much of a bucket must be received before it
  // counts as complete, how often a period that includes today is refreshed, and how many alert rows the printed summary lists.
  usage: {
    trendsMaxDays: 92,
    partialCoverage: 0.98,
    refreshSec: 60,
    defaultPreset: 'week',
    export: { readings1min: 31, readingsHour: 92, alerts: 92, defaultDays: 7 },
    report: { maxAlertRows: 8 },
  },
  // Settings (D13): the range each limit field accepts, the kinds of special day (spec Section 11: the owner marks special days)
  // and how far from today a special day may be.
  settings: {
    limits: { loadLimitW: [500, 20000], ratedAmps: [10, 100], pfLimit: [0.5, 0.95], voltageLow: [180, 229], voltageHigh: [231, 270] },
    specialKinds: ['closed', 'special'],
    specialPastDays: 60,
    specialFutureDays: 365,
    noteMaxChars: 280,
  },
  // Admin (D12): the longest range of a dataset export (the 1-minute readings of the chosen establishments are limited more,
  // because there are 1,440 rows a day for each), the kinds of event label and the largest known load of a staged event.
  admin: {
    exportMaxDays: 92,
    readingsMaxDays: 7,
    labelKinds: ['true_loss', 'false_alarm', 'staged_event'],
    knownLoadMaxW: 25000,
    retrainMs: 3000,
  },
};

// Timing of scenario runs (PLAN.md Section 6). Quick places an event in the past and plays it as a time-lapse.
export const SCENARIO_TIMING = {
  quick: {
    alertDelayMs: 40 * 1000,
    ruleAlertDelayMs: 10 * 1000,
    escalateDelayMs: 70 * 1000,
    escalateCycleDelayMs: 80 * 1000,
    wifiDropOfflineMs: 10 * 1000,
    lateUploadReturnMs: 15 * 1000,
  },
  realistic: {
    escalateMs: 20 * MIN,
  },
  retrainMs: 10 * 1000,
  afterHours: { extraW: 480, leadMin: 45, escalateLeadMin: 130, realisticSpanMin: 150 },
  baseDrift: { riseW: 100, rampDays: 5, firstLeadDays: 3 },
  spike: { factor: 3, durationMin: 2, leadMin: 3 },
  inefficiency: { pct: 25, rampDays: 14 },
  lowPf: { pf: 0.72, leadMin: 35, tailMin: 10, realisticSpanMin: 40 },
  voltage: { v: 196, durationMin: 6 },
  wifiDrop: { rewindMin: 4 },
  lateUpload: { gapMin: 90, lossStartMin: 75, lossEndMin: 15 },
  heavyDay: { extraKwh: 30, overshootPct: 3 },
};
