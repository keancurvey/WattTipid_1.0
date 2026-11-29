// A3 rule-based checks: work from day one, with no baseline needed.
import { THRESHOLDS } from '../config/thresholds.js';

export function defaultLimits() {
  return {
    voltageLow: THRESHOLDS.voltage.low,
    voltageHigh: THRESHOLDS.voltage.high,
    ratedAmps: THRESHOLDS.current.ratedAmpsDefault,
    loadLimitW: THRESHOLDS.load.limitWDefault,
    pfLimit: THRESHOLDS.powerFactor.limit,
  };
}

// Flags of one window (see lib/windows.js). The sustained time of each rule is applied later, over consecutive windows.
export function ruleFlags(w, limits = defaultLimits()) {
  if (w.gap) return { voltage: null, overCurrent: false, loadLimit: false, lowPf: false };
  return {
    voltage: w.vMin < limits.voltageLow ? 'low' : w.vMax > limits.voltageHigh ? 'high' : null,
    overCurrent: w.iMax > limits.ratedAmps * THRESHOLDS.current.overFraction,
    loadLimit: w.pMean > limits.loadLimitW,
    lowPf: w.pfMean < limits.pfLimit,
  };
}

// Voltage deviation from nominal in whole percent (196 V is 15 percent below 230 V once rounded).
export function voltageDeviationPct(v, nominal = THRESHOLDS.voltage.nominal) {
  return Math.round((Math.abs(v - nominal) / nominal) * 100);
}
