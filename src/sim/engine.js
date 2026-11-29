// The scenario engine: runs a timeline of steps, shows "Running: ...", and finishes at once when interrupted.
// A run is plain data (steps with a delay, an operation name and its arguments), so it survives a reload:
// on the next load every step that has not happened yet is applied immediately (PLAN.md Section 6).
export function createEngine({ store, execute, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timers = [];

  const clearTimers = () => {
    timers.forEach(clearTimer);
    timers = [];
  };
  const runStep = (index) => {
    const run = store.getState().run;
    if (!run || run.steps[index].done) return;
    execute(store, run, run.steps[index]);
    const current = store.getState().run;
    if (!current) return;
    const steps = current.steps.map((s, i) => (i === index ? { ...s, done: true } : s));
    store.dispatch({ type: 'set', key: 'run', value: steps.every((s) => s.done) ? null : { ...current, steps } });
  };

  const engine = {
    isRunning: () => store.getState().run != null,
    // Starting a new run while one is running finishes the first at once.
    start(run) {
      if (engine.isRunning()) engine.finishNow();
      store.dispatch({ type: 'set', key: 'run', value: { ...run, steps: run.steps.map((s) => ({ ...s, done: false })) } });
      const t0 = store.now();
      run.steps.forEach((step, i) => {
        if (step.at <= 0) runStep(i);
        else timers.push(setTimer(() => runStep(i), Math.max(0, t0 + step.at - store.now())));
      });
    },
    // Apply every step that is still waiting, in order, and clear the run.
    finishNow() {
      clearTimers();
      const run = store.getState().run;
      if (!run) return;
      run.steps.forEach((step, i) => { if (store.getState().run && !store.getState().run.steps[i].done) runStep(i); });
      if (store.getState().run) store.dispatch({ type: 'set', key: 'run', value: null });
    },
    // Reset data stops everything without applying it.
    stop() {
      clearTimers();
      if (store.getState()?.run) store.dispatch({ type: 'set', key: 'run', value: null });
    },
    // After a reload: whatever was running is finished at once.
    resume() {
      if (engine.isRunning()) engine.finishNow();
    },
  };
  return engine;
}
