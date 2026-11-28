import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Logo from '../ui/Logo.jsx';
import LanguageToggle from './LanguageToggle.jsx';

// The bell is for owners only (PLAN.md assumption 15). The admin top bar has the language toggle only.
export default function TopBar({ role, establishmentName, unreadCount = 0 }) {
  const { t } = useTranslation();
  return (
    <header className="topbar">
      <div className="topbar__row">
        <div className="topbar__brand">
          <Logo size="sm" />
          <div className="topbar__text">
            <span className="topbar__name">{t('app.name')}</span>
            {establishmentName && <span className="topbar__establishment">{establishmentName}</span>}
          </div>
        </div>
        <div className="topbar__actions">
          <LanguageToggle />
          {role === 'owner' && (
            <button type="button" className="icon-btn" aria-label={t('topbar.notifications')}>
              <Bell aria-hidden="true" />
              {unreadCount > 0 && (
                <>
                  <span className="icon-btn__count" aria-hidden="true">{unreadCount}</span>
                  <span className="visually-hidden">{t('topbar.unread', { count: unreadCount })}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
