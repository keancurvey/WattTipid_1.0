import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

// Screens register the presenter actions that belong to them (for example "Fill account" on the sign-in screen) and the panel
// shows them in its sections. The panel itself never imports a screen.
const Ctx = createContext({ register: () => () => {}, entries: {}, screenOverride: null, setScreenOverride: () => {} });

export function PresenterProvider({ children }) {
  const [entries, setEntries] = useState({});
  const [screenOverride, setScreenOverride] = useState(null);
  const register = useCallback((id, entry) => {
    setEntries((all) => ({ ...all, [id]: entry }));
    return () => setEntries((all) => {
      const next = { ...all };
      delete next[id];
      return next;
    });
  }, []);
  const value = useMemo(() => ({ register, entries, screenOverride, setScreenOverride }), [register, entries, screenOverride]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePresenter = () => useContext(Ctx);

// actions: [{ id, section, label, onSelect, disabled? }]. The latest onSelect is always the one called.
export function usePresenterActions(id, actions) {
  const { register } = useContext(Ctx);
  const latest = useRef(actions);
  latest.current = actions;
  const shape = JSON.stringify(actions.map((a) => [a.id, a.section, a.label, Boolean(a.disabled)]));
  useEffect(
    () => register(id, {
      actions: latest.current.map((a) => ({
        id: a.id, section: a.section, label: a.label, disabled: a.disabled,
        onSelect: () => latest.current.find((x) => x.id === a.id)?.onSelect(),
      })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [register, id, shape],
  );
}

// Tells the panel which screen is showing when the route does not say (the splash).
export function usePresenterScreen(name) {
  const { setScreenOverride } = useContext(Ctx);
  useEffect(() => {
    setScreenOverride(name);
    return () => setScreenOverride(null);
  }, [name, setScreenOverride]);
}
