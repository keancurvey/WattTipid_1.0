// CSV export (spec D11): readings and alerts, generated in the browser. Times are Asia/Manila (through Intl, never by hand);
// numbers use a dot and no thousands separator so a spreadsheet reads them as numbers. The file starts with a byte order mark
// so Excel opens it as UTF-8.
const STAMP = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// 'YYYY-MM-DD HH:mm' in Manila time.
export function stamp(ts) {
  const parts = Object.fromEntries(STAMP.formatToParts(ts).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

const fixed = (n, digits) => (n == null || Number.isNaN(n) ? '' : Number(n).toFixed(digits));

export function cell(value) {
  if (value == null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// columns: [{ header, value: (row) => any }]
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => cell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const statusOf = (r) => (r.missing ? 'missing' : r.coverage < 1 ? 'partial' : 'received');

export const READINGS_COLUMNS = [
  { header: 'time_manila', value: (r) => stamp(r.ts) },
  { header: 'p_mean_w', value: (r) => fixed(r.p_mean, 1) },
  { header: 'p_min_w', value: (r) => fixed(r.p_min, 1) },
  { header: 'p_max_w', value: (r) => fixed(r.p_max, 1) },
  { header: 'v_mean_v', value: (r) => fixed(r.v_mean, 1) },
  { header: 'i_mean_a', value: (r) => fixed(r.i_mean, 3) },
  { header: 'pf_mean', value: (r) => fixed(r.pf_mean, 2) },
  { header: 'kwh', value: (r) => fixed(r.kwh, 4) },
  { header: 'status', value: statusOf },
];
export const readingsCsv = (rows) => toCsv(READINGS_COLUMNS, rows);

// describe(alert) gives the loss type name and the explanation sentence; the pesos are estimates at the rate then.
const alertColumns = (describe) => [
  { header: 'alert_id', value: (a) => a.id },
  { header: 'loss_type', value: (a) => describe(a).type },
  { header: 'severity', value: (a) => a.severity },
  { header: 'status', value: (a) => a.status },
  { header: 'start_manila', value: (a) => stamp(a.startTs) },
  { header: 'end_manila', value: (a) => (a.ongoing ? '' : stamp(a.endTs)) },
  { header: 'expected_power_w', value: (a) => fixed(a.expectedW, 0) },
  { header: 'actual_power_w', value: (a) => fixed(a.actualW, 0) },
  { header: 'loss_kwh', value: (a) => fixed(a.lossKwh, 3) },
  { header: 'loss_php_estimate', value: (a) => fixed(a.lossPhp, 2) },
  { header: 'feedback', value: (a) => a.feedback ?? '' },
  { header: 'explanation', value: (a) => describe(a).explanation },
];
export const alertsCsv = (alerts, describe) => toCsv(alertColumns(describe), alerts);

export const exportFileName = (kind, fromKey, toKey) => `watttipid-${kind}-${fromKey}_${toKey}.csv`;

// ---------- the admin's dataset export (spec D12): readings (1-minute) with the establishment, alerts, feedback, labels, model runs ----------
export const datasetReadingsCsv = (rows) => toCsv([{ header: 'establishment_id', value: (r) => r.establishmentId }, ...READINGS_COLUMNS], rows);
export const feedbackCsv = (rows) => toCsv([
  { header: 'alert_id', value: (f) => f.alertId },
  { header: 'establishment_id', value: (f) => f.establishmentId },
  { header: 'label', value: (f) => f.label },
  { header: 'note', value: (f) => f.note ?? '' },
  { header: 'time_manila', value: (f) => stamp(f.ts) },
], rows);
export const labelsCsv = (rows) => toCsv([
  { header: 'alert_id', value: (l) => l.alertId },
  { header: 'establishment_id', value: (l) => l.establishmentId },
  { header: 'label', value: (l) => l.label },
  { header: 'loss_type', value: (l) => l.lossType },
  { header: 'known_load_w', value: (l) => fixed(l.knownLoadW, 0) },
  { header: 'note', value: (l) => l.note ?? '' },
  { header: 'time_manila', value: (l) => stamp(l.ts) },
], rows);
export const modelRunsCsv = (rows, currentVersion) => toCsv([
  { header: 'version', value: (r) => r.version },
  { header: 'trained_manila', value: (r) => stamp(r.trainedAt) },
  { header: 'precision', value: (r) => fixed(r.precision, 2) },
  { header: 'recall', value: (r) => fixed(r.recall, 2) },
  { header: 'f1', value: (r) => fixed(r.f1, 2) },
  { header: 'windows_required', value: (r) => r.params?.windows ?? '' },
  { header: 'deviation_limit', value: (r) => r.params?.deviationLimit ?? '' },
  { header: 'contamination', value: (r) => r.params?.contamination ?? '' },
  { header: 'labels_used', value: (r) => r.labelsUsed ?? '' },
  { header: 'current', value: (r) => (r.version === currentVersion ? 'yes' : 'no') },
], rows);
export const datasetAlertsCsv = (alerts, describe) => toCsv([{ header: 'establishment_id', value: (a) => a.establishmentId }, ...alertColumns(describe)], alerts);
