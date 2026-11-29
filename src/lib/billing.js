// D6 bill estimation and A10 month-end projection (PLAN.md assumption 11). All figures are estimates.
import { THRESHOLDS } from '../config/thresholds.js';

export const costOf = (kwh, tariff) => Math.round(kwh * tariff * 100) / 100;

// Month-end projection = month-to-date kWh plus the baseline's expected kWh for the remaining hours,
// scaled by the month-to-date ratio of actual to expected (clamped to 0.8 to 1.25).
export function projectMonthEnd({ mtdKwh, mtdExpectedKwh, remainingExpectedKwh }) {
  const raw = mtdExpectedKwh > 0 ? mtdKwh / mtdExpectedKwh : 1;
  const ratio = Math.min(THRESHOLDS.projection.ratioMax, Math.max(THRESHOLDS.projection.ratioMin, raw));
  return { ratio, projectedKwh: mtdKwh + remainingExpectedKwh * ratio };
}

// Budget state: null when the owner set no budget (no bar, no warning).
export function budgetState(projectedPhp, budget) {
  if (!budget || budget <= 0) return null;
  const ratio = projectedPhp / budget;
  return { ratio, over: projectedPhp > budget };
}
