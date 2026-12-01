// What the live chart on Home draws (spec D4, PLAN.md Section 4 charts): the actual power per minute, the expected power and its
// band from the baseline, the periods an alert flagged, and the periods with no readings (a gap is never drawn as zero load).
// rows come from the `readings` action with the expected band; gaps from the unit's open gaps; alerts from the `alerts` action.
export function buildLoadChart({ rows, alerts = [], gaps = [], from, to }) {
  const points = rows.map((r) => (r.missing
    ? { ts: r.ts, p: null, expected: null, band: null, missing: true }
    : { ts: r.ts, p: Math.round(r.p_mean), expected: r.expected ?? null, band: r.lo != null ? [r.lo, r.hi] : null, missing: false }));
  const clip = (a, b) => (Math.min(b, to) > Math.max(a, from) ? { from: Math.max(a, from), to: Math.min(b, to) } : null);
  const lossPeriods = alerts.map((a) => clip(a.startTs, a.ongoing ? to : a.endTs)).filter(Boolean);
  const gapPeriods = gaps.map((g) => clip(g.from, g.to ?? to)).filter(Boolean);
  const values = points.filter((p) => !p.missing).map((p) => p.p);
  const latest = [...points].reverse().find((p) => !p.missing);
  return {
    points, lossPeriods, gapPeriods, from, to,
    hasBand: points.some((p) => p.band),
    minW: values.length ? Math.min(...values) : null,
    maxW: values.length ? Math.max(...values) : null,
    latestW: latest ? latest.p : null,
  };
}
