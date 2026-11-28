import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// Bottom sheet under 1024 px, centred dialog from 1024 px. Built on <dialog>, so focus is trapped,
// Esc closes it, the page behind is inert and focus returns to the control that opened it.
export default function Sheet({ open, onClose, title, children }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet__panel">
        <div className="sheet__header">
          <h2 className="sheet__title" id={titleId}>{title}</h2>
          <button type="button" className="sheet__close" onClick={onClose} aria-label={t('actions.close')}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="sheet__body">{open && children}</div>
      </div>
    </dialog>
  );
}
