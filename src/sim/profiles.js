// Load profiles of the eight pilot establishments (PLAN.md Section 5.4). Watts unless stated.
// closedBase = mean power while closed, openMean = mean power while open, peak = usual peak, pf = typical power factor.
// cooling.meanW is the part of closedBase drawn by cycling cooling or pump equipment; cooling.cyclers are independent units.
// usageScale and earlyWasteW are calibrated by the seed so budgets and the hero's savings look right (sim/seed.js).
// shape: relative open-hours load by hour of day (smoothed and normalised in loadModel.js).
export const PROFILES = {
  'est-1': {
    id: 'est-1', seed: 1101, closedBase: 180, openMean: 850, peak: 1900, pf: 0.92, vBase: 230, weekendFactor: 1.1,
    cooling: { meanW: 140, cyclers: 2 }, surgeRate: 0.012,
    shape: [0, 0, 0, 0, 0, 0.6, 0.8, 0.9, 0.9, 1, 1.2, 1.7, 1.8, 1.5, 1, 0.9, 1, 1.3, 1.3, 0.5, 0, 0, 0, 0],
  },
  'est-2': {
    id: 'est-2', seed: 1102, closedBase: 120, openMean: 2400, peak: 5200, pf: 0.88, vBase: 229, weekendFactor: 1,
    cooling: { meanW: 90, cyclers: 2 }, surgeRate: 0.01,
    shape: [0, 0, 0, 0, 1.5, 1.7, 1.6, 1.4, 1.1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.3, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  'est-3': {
    id: 'est-3', seed: 1103, closedBase: 140, openMean: 260, peak: 520, pf: 0.9, vBase: 231, weekendFactor: 1.15,
    cooling: { meanW: 110, cyclers: 2 }, surgeRate: 0.01,
    shape: [0, 0, 0, 0, 0, 0, 0.9, 1, 1, 0.9, 0.9, 1, 1.1, 1, 0.9, 0.9, 1, 1.2, 1.3, 1.2, 1.1, 1, 0, 0],
  },
  'est-4': {
    id: 'est-4', seed: 1104, closedBase: 60, openMean: 1100, peak: 2300, pf: 0.85, vBase: 228.5, weekendFactor: 1.05,
    cooling: { meanW: 30, cyclers: 2 }, surgeRate: 0.012,
    shape: [0, 0, 0, 0, 0, 0, 0, 0.8, 1.2, 1.3, 1.1, 0.8, 0.7, 0.9, 1.1, 1.2, 1.1, 0.9, 0.8, 0, 0, 0, 0, 0],
  },
  'est-5': {
    id: 'est-5', seed: 1105, closedBase: 1900, openMean: 2600, peak: 4800, pf: 0.86, vBase: 230.5, weekendFactor: 1,
    cooling: { meanW: 1750, cyclers: 14 }, surgeRate: 0.008,
    shape: [0, 0, 0, 0, 0, 0.9, 1, 1.1, 1.1, 1, 1, 1, 1.1, 1, 1, 0.9, 0.9, 0.9, 0, 0, 0, 0, 0, 0],
  },
  'est-6': {
    id: 'est-6', seed: 1106, closedBase: 90, openMean: 1500, peak: 2600, pf: 0.95, vBase: 230, weekendFactor: 1.05,
    cooling: { meanW: 0, cyclers: 1 }, surgeRate: 0.006,
    shape: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0.9, 1, 1, 0.9, 1, 1.1, 1.2, 1.2, 1.1, 1, 0.9, 0, 0, 0],
  },
  'est-7': {
    id: 'est-7', seed: 1107, closedBase: 70, openMean: 650, peak: 1500, pf: 0.93, vBase: 229.5, weekendFactor: 1.15,
    cooling: { meanW: 10, cyclers: 1 }, surgeRate: 0.012,
    shape: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 1, 1.1, 1, 0.9, 1, 1.2, 1.3, 1.2, 1, 0, 0, 0, 0, 0],
  },
  'est-8': {
    id: 'est-8', seed: 1108, closedBase: 100, openMean: 480, peak: 1200, pf: 0.94, vBase: 231.5, weekendFactor: 1.05,
    cooling: { meanW: 30, cyclers: 1 }, surgeRate: 0.014,
    shape: [0, 0, 0, 0, 0, 0, 0, 0.9, 1.2, 1.2, 1, 0.8, 0.8, 1, 1.1, 1, 0.9, 0.9, 0, 0, 0, 0, 0, 0],
  },
};
