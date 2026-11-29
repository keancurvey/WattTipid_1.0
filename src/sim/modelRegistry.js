// One load model per establishment, rebuilt only when the data it depends on changes (state.meta.dataVersion).
import { createModel } from './loadModel.js';

const cache = new Map();

export function getModel(state, estId) {
  const hit = cache.get(estId);
  if (hit && hit.version === state.meta.dataVersion && hit.seededAt === state.meta.seededAt) return hit.model;
  const est = state.establishments.find((e) => e.id === estId);
  if (!est) throw new Error(`unknown establishment ${estId}`);
  const model = createModel({
    profile: state.profiles[estId],
    hours: est.hours,
    specialDays: state.specialDays.filter((s) => s.establishmentId === estId),
    injections: state.injections.filter((x) => x.establishmentId === estId),
    dataStart: est.dataStart,
  });
  cache.set(estId, { version: state.meta.dataVersion, seededAt: state.meta.seededAt, model });
  return model;
}
export const clearModelCache = () => cache.clear();
