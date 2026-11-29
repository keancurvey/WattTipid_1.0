// D9 delivery rules: a bell entry for every notification, an email only for high-severity alerts and the monthly summary,
// one per alert event, at most 4 an hour, per-type switches respected, held during quiet hours (the in-app banner still shows).
import { HOUR, inQuietHours, quietEnd } from './time.js';
import { THRESHOLDS } from '../config/thresholds.js';

export function defaultNotificationSettings() {
  return {
    emailOn: true,
    quiet: { ...THRESHOLDS.quietHours },
    types: { afterHours: true, baseLoadDrift: true, abnormalSpike: true, inefficiencyDrift: true, lowPowerFactor: true, voltageFault: true, monthlySummary: true },
  };
}

/**
 * @param kind     'alert' or 'summary'
 * @param type     loss type key for alerts
 * @param sentLog  timestamps of emails already sent for this establishment
 * @returns { state: 'sent' | 'held' | 'limited' | 'none', sentAt?, heldUntil? }
 */
export function emailDecision({ now, settings, kind, type, severity, sentLog = [] }) {
  const n = settings ?? defaultNotificationSettings();
  if (!n.emailOn) return { state: 'none' };
  if (kind === 'alert') {
    if (severity !== 'high') return { state: 'none' };
    if (n.types[type] === false) return { state: 'none' };
  } else if (kind === 'summary') {
    if (n.types.monthlySummary === false) return { state: 'none' };
  } else return { state: 'none' };
  if (sentLog.filter((t) => now - t < HOUR).length >= THRESHOLDS.email.maxPerHour) return { state: 'limited' };
  if (inQuietHours(now, n.quiet)) return { state: 'held', heldUntil: quietEnd(now, n.quiet) };
  return { state: 'sent', sentAt: now };
}

// Held emails go out once their time has come.
export function dueHeld(notifications, now) {
  return notifications.filter((x) => x.email?.state === 'held' && x.email.heldUntil <= now);
}

let seq = 0;
export function makeNotification({ id, userId, establishmentId, kind, params = {}, now, email = { state: 'none' }, banner = false, read = false }) {
  return {
    id: id ?? `nt-${now}-${seq++}`,
    userId,
    establishmentId,
    kind, // 'alert' | 'budget' | 'summary' | 'dataCaughtUp' | 'unit'
    params,
    createdAt: now,
    readAt: read ? now : null,
    email,
    banner,
    syncState: 'synced',
  };
}
