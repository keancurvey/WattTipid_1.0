import { useTranslation } from 'react-i18next';
import Page from '../../components/layout/Page.jsx';
import { AccountCard, LanguageCard, PasswordCard, SignOutButton } from '../settings/AccountCards.jsx';
import '../settings/settings.css';

// Admin → Settings (D13): account details, language, password change and sign out.
export default function AdminSettings() {
  const { t } = useTranslation();
  return (
    <Page title={t('nav.admin.settings')}>
      <div className="settings">
        <div className="settings__col"><AccountCard /><LanguageCard /></div>
        <div className="settings__col"><PasswordCard /><SignOutButton /></div>
      </div>
    </Page>
  );
}
