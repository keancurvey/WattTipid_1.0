// Establishment status on Home (PLAN.md Section 4, Status styling). Alert: any open high alert. Needs attention: any open low or
// medium alert, or power above its expected band for the required number of windows. Otherwise Normal. "Open" means new or acknowledged.
export function establishmentStatus({ openAlerts, aboveBand }) {
  if (openAlerts.some((a) => a.severity === 'high')) return 'alert';
  if (openAlerts.length > 0 || aboveBand) return 'attention';
  return 'normal';
}

// The "data caught up" notice stays on Home for a short while after the backlog arrived (config home.caughtUpNoticeMin).
export function caughtUpNotice(notifications, userId, now, minutes) {
  return notifications
    .filter((n) => n.userId === userId && n.kind === 'dataCaughtUp' && now - n.createdAt < minutes * 60000 && n.createdAt <= now)
    .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

// A unit counts as offline after this long without an upload (PLAN.md 5.5). The same rule on the server side (selectors.unitStatus)
// and on screen, where the clock ticks every second.
export const unitOnline = (lastSeen, now, offlineAfterMin) => now - lastSeen < offlineAfterMin * 60000;
