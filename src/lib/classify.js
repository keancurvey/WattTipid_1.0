// A5 loss classification. Loss type names follow spec Section 5.1 exactly.
export const LOSS_TYPES = ['afterHours', 'baseLoadDrift', 'abnormalSpike', 'inefficiencyDrift', 'lowPowerFactor', 'voltageFault'];

export const LOSS_TYPE_NAMES = {
  afterHours: 'After-hours load',
  baseLoadDrift: 'Base load drift',
  abnormalSpike: 'Abnormal spike or overload',
  inefficiencyDrift: 'Equipment inefficiency drift',
  lowPowerFactor: 'Low power factor',
  voltageFault: 'Voltage fault',
};

// Decision rules over the signals of one flagged event:
// voltage out of range -> voltage fault; over-current, an anomalous peak or a load above the limit -> abnormal spike or overload;
// low power factor -> low power factor; above the baseline while closed -> after-hours load (open hours: only a large excess counts);
// drift signals come from the daily checks.
export function classify(s) {
  if (s.voltage) return 'voltageFault';
  if (s.overCurrent || s.anomalous || s.loadLimit) return 'abnormalSpike';
  if (s.lowPf) return 'lowPowerFactor';
  if (s.baseLoadRise) return 'baseLoadDrift';
  if (s.inefficiency) return 'inefficiencyDrift';
  if (s.aboveBaseline) {
    if (s.closed) return 'afterHours';
    if (s.excessRatio >= 0.5) return 'abnormalSpike';
  }
  return null;
}
