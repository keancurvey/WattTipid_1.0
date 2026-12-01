// "5 s ago", "3 min ago", "2 h ago": which unit and how many. The words come from the `common:ago` keys.
export function agoParts(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return { unit: 'seconds', n: s };
  if (s < 3600) return { unit: 'minutes', n: Math.round(s / 60) };
  if (s < 86400) return { unit: 'hours', n: Math.round(s / 3600) };
  return { unit: 'days', n: Math.round(s / 86400) };
}
export const agoText = (t, ms) => { const { unit, n } = agoParts(ms); return t(`common:ago.${unit}`, { n }); };
