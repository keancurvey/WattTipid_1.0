// A small pure reducer. Tables are arrays of records with an `id`; keyed objects (settings, baselines, ...) use setIn.
// Anything that changes what the load model would return bumps meta.dataVersion, which invalidates the memoised models.
const DATA_TABLES = new Set(['injections', 'specialDays', 'establishments', 'profiles']);

function touchesData(action) {
  if (action.type === 'replace') return true;
  if (action.type === 'batch') return action.actions.some(touchesData);
  return ['upsert', 'upsertMany', 'remove'].includes(action.type) ? DATA_TABLES.has(action.table) : action.type === 'setIn' && action.key === 'profiles';
}

function apply(state, action) {
  switch (action.type) {
    case 'replace':
      return action.state;
    case 'set':
      return { ...state, [action.key]: action.value };
    case 'merge':
      return { ...state, [action.key]: { ...state[action.key], ...action.value } };
    case 'setIn':
      return { ...state, [action.key]: { ...state[action.key], [action.sub]: action.value } };
    case 'upsert': {
      const list = state[action.table];
      const i = list.findIndex((r) => r.id === action.record.id);
      return { ...state, [action.table]: i < 0 ? [...list, action.record] : list.map((r, k) => (k === i ? action.record : r)) };
    }
    case 'upsertMany': {
      let next = state;
      for (const record of action.records) next = apply(next, { type: 'upsert', table: action.table, record });
      return next;
    }
    case 'remove':
      return { ...state, [action.table]: state[action.table].filter((r) => r.id !== action.id) };
    case 'batch':
      return action.actions.reduce(apply, state);
    default:
      throw new Error(`unknown action ${action.type}`);
  }
}

export function reducer(state, action) {
  const next = apply(state, action);
  if (next !== state && touchesData(action) && action.type !== 'replace') {
    return { ...next, meta: { ...next.meta, dataVersion: next.meta.dataVersion + 1 } };
  }
  return next;
}
