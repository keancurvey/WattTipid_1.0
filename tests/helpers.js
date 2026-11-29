// Shared test setup: a store with a fake clock, the simulated unit, and a scenario engine with fake timers.
import { createStore } from '../src/store/store.js';
import { createMemoryPersist } from '../src/store/persist.js';
import { setUnitLink } from '../src/lib/unitLink.js';
import { createUnitSim } from '../src/sim/unitSim.js';
import { createEngine } from '../src/sim/engine.js';
import { execute } from '../src/sim/scenarios.js';

// Saturday 28 Nov 2026, 8:08 PM in Manila (the shops are closed or closing).
export const NOW = Date.UTC(2026, 10, 28, 12, 8, 13);
export const MINUTE = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

export async function makeApp({ now = NOW, persist = createMemoryPersist() } = {}) {
  let t = now;
  const store = createStore({ now: () => t, persist, latencyMs: () => 0, sleep: async () => {}, saveDelayMs: null });
  await store.init();
  setUnitLink(createUnitSim(store));
  const timers = [];
  const engine = createEngine({
    store, execute,
    setTimer: (fn, ms) => { const h = { fn, at: t + ms, done: false, cancelled: false }; timers.push(h); return h; },
    clearTimer: (h) => { if (h) h.cancelled = true; },
  });
  // Move the clock forward, firing timers on the way.
  const advance = (ms) => {
    const end = t + ms;
    for (;;) {
      const due = timers.filter((x) => !x.done && !x.cancelled && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      t = Math.max(t, due.at);
      due.done = true;
      due.fn();
    }
    t = end;
  };
  return { store, engine, advance, now: () => t, setNow: (x) => { t = x; }, persist };
}

export const alertsOf = (store, estId, since = 0) => store.getState().alerts.filter((a) => a.establishmentId === estId && a.createdAt >= since);
