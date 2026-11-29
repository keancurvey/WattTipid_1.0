// The explanation sentence and suggested action of an alert (PLAN.md Section 5.12), in the current language.
// `t` is an i18next translate function; alerts store raw numbers and times, so the text follows the language.
import { dateTime, timeOfDay, watts } from './format.js';

function duration(t, minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return t('alerts:duration.minutes', { minutes: m });
  return t('alerts:duration.hoursMinutes', { hours: h, minutes: m });
}

export function alertText(t, alert, lng = 'en') {
  const p = alert.params;
  const time = (ts) => timeOfDay(ts, lng);
  let explanation;
  switch (alert.type) {
    case 'afterHours':
      explanation = t('alerts:explain.afterHours', { x: watts(p.x, lng), start: time(p.start), end: time(p.end) });
      break;
    case 'baseLoadDrift':
      explanation = t('alerts:explain.baseLoadDrift', { x: watts(p.x, lng), n: p.n });
      break;
    case 'abnormalSpike':
      explanation = t('alerts:explain.abnormalSpike', { peak: watts(p.peak, lng), time: dateTime(p.time, lng), x: watts(p.x, lng) });
      break;
    case 'inefficiencyDrift':
      explanation = t('alerts:explain.inefficiencyDrift', { x: p.x, n: p.n });
      break;
    case 'lowPowerFactor':
      explanation = t('alerts:explain.lowPowerFactor', { pf: p.pf.toFixed(2), duration: duration(t, p.durationMin), limit: p.limit.toFixed(2) });
      break;
    case 'voltageFault':
      explanation = t(p.direction === 'low' ? 'alerts:explain.voltageDropped' : 'alerts:explain.voltageRose', {
        v: Math.round(p.v), time: dateTime(p.time, lng), low: p.low, high: p.high,
      });
      break;
    default:
      explanation = '';
  }
  return { explanation, action: t(`alerts:action.${alert.type}`), typeName: t(`alerts:type.${alert.type}`) };
}
