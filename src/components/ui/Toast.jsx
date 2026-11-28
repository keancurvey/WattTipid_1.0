import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CircleCheck, Info, OctagonAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const TOAST_MS = 5000;
const ICONS = { info: Info, normal: CircleCheck, alert: OctagonAlert };
const ToastContext = createContext(null);
let nextId = 1;

export function ToastProvider({ children }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((all) => all.filter((x) => x.id !== id)), []);
  // variant: info | normal | alert
  const show = useCallback(
    (message, variant = 'info') => {
      const id = nextId++;
      setToasts((all) => [...all, { id, message, variant }]);
      setTimeout(() => dismiss(id), TOAST_MS);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(({ id, message, variant }) => {
          const Icon = ICONS[variant];
          return (
            <div key={id} className={`toast toast--${variant}`}>
              <Icon className="toast__icon" aria-hidden="true" />
              <span className="toast__text">{message}</span>
              <button type="button" className="toast__close" onClick={() => dismiss(id)} aria-label={t('actions.dismiss')}>
                <X aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
