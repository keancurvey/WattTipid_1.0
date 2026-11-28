import { Info, CircleCheck, TriangleAlert, OctagonAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ICONS = { info: Info, normal: CircleCheck, attention: TriangleAlert, alert: OctagonAlert };

// variant: info | normal | attention | alert. Alerts are announced at once; the others politely.
export default function Banner({ variant = 'info', title, children, action, onDismiss, className = '' }) {
  const { t } = useTranslation();
  const Icon = ICONS[variant];
  return (
    <div className={['banner', `banner--${variant}`, className].filter(Boolean).join(' ')} role={variant === 'alert' ? 'alert' : 'status'}>
      <Icon className="banner__icon" aria-hidden="true" />
      <div className="banner__body">
        {title && <p className="banner__title">{title}</p>}
        {children && <p className="banner__text">{children}</p>}
        {action && <div className="banner__action">{action}</div>}
      </div>
      {onDismiss && (
        <button type="button" className="banner__close" onClick={onDismiss} aria-label={t('actions.dismiss')}>
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
