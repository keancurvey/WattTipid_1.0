// Wires the store, the simulated unit, the scenario engine and the background runtime together (browser entry).
import { setUnitLink } from '../lib/unitLink.js';
import { SCHEMA_VERSION } from '../sim/seed.js';
import { createUnitSim } from '../sim/unitSim.js';
import { createEngine } from '../sim/engine.js';
import { execute } from '../sim/scenarios.js';
import { startRuntime } from '../sim/runtime.js';
import { createStore } from './store.js';
import { createPersist } from './persist.js';

export function createApp({ persist = createPersist({ schemaVersion: SCHEMA_VERSION }) } = {}) {
  const store = createStore({ persist });
  setUnitLink(createUnitSim(store));
  const engine = createEngine({ store, execute });
  let ready = null;
  let stopRuntime = null;
  return {
    store,
    engine,
    // Safe to call twice (React StrictMode): the state loads once and the runtime runs once.
    start() {
      ready ??= store.init().then(() => engine.resume());
      ready.then(() => { stopRuntime ??= startRuntime(store); });
      return ready;
    },
    stop() {
      stopRuntime?.();
      stopRuntime = null;
    },
    // Reset data: stop what is running without applying it, restore the seed and sign out.
    async reset() {
      engine.stop();
      await store.reset();
    },
  };
}
