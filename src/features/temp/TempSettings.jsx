import { useTranslation } from 'react-i18next';
import Page from '../../components/layout/Page.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import { currentUser } from '../../store/selectors.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import './temp.css';

// TEMP: Settings (owner) is built in Prompt 7 and the admin's Settings in Prompt 9. Until then this page shows who is signed in
// and offers sign out, so the session can be ended from the normal UI.
export default function TempSettings({ labelKey }) {
  const { t } = useTranslation();
  const store = useStore();
  const user = useSelector(currentUser);
  return (
    <Page title={t(labelKey)}>
      {user && (
        <Card className="account">
          <Avatar name={user.name} size="lg" />
          <div className="account__text">
            <p className="account__label">{t('settings:temp.signedInAs')}</p>
            <p className="account__name">{user.name}</p>
            <p className="account__line">{user.email}</p>
            <p className="account__line">{t(`settings:temp.role.${user.role}`)}</p>
          </div>
        </Card>
      )}
      <div className="account__actions">
        <Button variant="ghost" onClick={() => store.clearSession()}>{t('actions.signOut')}</Button>
      </div>
    </Page>
  );
}
