import { HOUR } from './time.js';
import { monthKey } from './usage.js';

// What a notification (the bell list) opens and what its email badge says (D9). Pure, so the rules can be tested.
// A budget warning opens Usage, Bill; the monthly summary opens Usage, Reports on the month it covers.
export function noticeTarget(n) {
  if (n.kind === 'alert') return `/owner/alerts/${n.params.alertId}`;
  if (n.kind === 'budget') return '/owner/usage/bill';
  if (n.kind === 'summary') return n.params.monthStart == null ? '/owner/usage/reports' : `/owner/usage/reports?month=${monthKey(n.params.monthStart + 12 * HOUR)}`;
  return '/owner/home';
}

// 'sent' and 'held' are shown; 'limited' (the hourly cap) says no email went out; 'none' shows no badge.
export function emailBadge(n) {
  const e = n.email;
  if (!e || e.state === 'none') return null;
  if (e.state === 'held') return { variant: 'emailHeld', key: 'held', ts: e.heldUntil };
  if (e.state === 'limited') return { variant: 'emailLimited', key: 'limited', ts: null };
  return { variant: 'emailSent', key: 'sent', ts: null };
}

// Which notifications still get a banner: high-severity alerts that are unread, not resolved, made recently, and not dismissed.
export function bannerQueue({ notifications, alerts, userId, since, hidden, max = 3 }) {
  return notifications
    .filter((n) => n.userId === userId && n.kind === 'alert' && n.banner && !n.readAt && n.createdAt >= since && !hidden.has(n.id))
    .filter((n) => alerts.find((a) => a.id === n.params.alertId)?.status !== 'resolved')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, max);
}
