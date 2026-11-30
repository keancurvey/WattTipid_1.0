// Persistence (CLAUDE.md Section 6): IndexedDB `watttipid.v1` with a version check and an in-memory fallback, plus two small
// localStorage keys (`watttipid.session`, and `watttipid.lang` which lives in i18n/index.js). Everything is wrapped in try/catch.
export const DB_NAME = 'watttipid.v1';
const STORE = 'kv';
const KEY = 'state';
export const SESSION_KEY = 'watttipid.session';

function openDb(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}
const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export function createPersist({ idb = globalThis.indexedDB, ls = globalThis.localStorage, schemaVersion }) {
  let memory = null;
  let dbPromise = null;
  let useMemory = !idb;

  const db = () => {
    if (!dbPromise) dbPromise = openDb(idb).catch(() => { useMemory = true; return null; });
    return dbPromise;
  };

  return {
    get mode() { return useMemory ? 'memory' : 'indexeddb'; },
    async load() {
      try {
        if (!useMemory) {
          const handle = await db();
          if (handle) {
            const value = await wrap(handle.transaction(STORE).objectStore(STORE).get(KEY));
            return value && value.meta?.schemaVersion === schemaVersion ? value : null;
          }
        }
      } catch {
        useMemory = true;
      }
      return memory && memory.meta?.schemaVersion === schemaVersion ? memory : null;
    },
    async save(state) {
      memory = state;
      try {
        if (!useMemory) {
          const handle = await db();
          if (handle) await wrap(handle.transaction(STORE, 'readwrite').objectStore(STORE).put(state, KEY));
        }
      } catch {
        useMemory = true;
      }
    },
    async clear() {
      memory = null;
      try {
        if (!useMemory) {
          const handle = await db();
          if (handle) await wrap(handle.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY));
        }
      } catch {
        useMemory = true;
      }
    },
    readSession() {
      try {
        const raw = ls?.getItem(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    writeSession(session) {
      try {
        if (session) ls?.setItem(SESSION_KEY, JSON.stringify({ userId: session.userId, role: session.role }));
        else ls?.removeItem(SESSION_KEY);
      } catch {
        // Storage can be blocked; the session then lasts until the page closes.
      }
    },
  };
}

// For tests and for environments without storage.
export function createMemoryPersist() {
  let saved = null;
  let session = null;
  return {
    mode: 'memory',
    async load() { return saved; },
    async save(state) { saved = state; },
    async clear() { saved = null; },
    readSession: () => session,
    writeSession: (s) => { session = s ? { userId: s.userId, role: s.role } : null; },
  };
}
