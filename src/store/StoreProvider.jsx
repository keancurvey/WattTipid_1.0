import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createApp } from './app.js';

const AppContext = createContext(null);

export function StoreProvider({ children }) {
  const appRef = useRef(null);
  if (!appRef.current) appRef.current = createApp();
  const app = appRef.current;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    app.start().then(() => alive && setReady(true));
    const save = () => app.store.flush();
    window.addEventListener('pagehide', save);
    return () => {
      alive = false;
      window.removeEventListener('pagehide', save);
      app.stop();
    };
  }, [app]);

  return <AppContext.Provider value={{ app, ready }}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext).app;
export const useStore = () => useContext(AppContext).app.store;
export const useStoreReady = () => useContext(AppContext).ready;

// Read a slice of state. The selector must return a value that only changes when the slice changes (state.run, state.prefs, ...).
export function useSelector(selector) {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, () => {
    const state = store.getState();
    return state ? selector(state) : null;
  });
}
