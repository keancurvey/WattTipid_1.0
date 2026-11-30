import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button.jsx';
import SoftArt from '../../components/ui/SoftArt.jsx';
import AuthLayout from '../auth/AuthLayout.jsx';
import { useStore } from '../../store/StoreProvider.jsx';

// TEMP: the establishment setup (spec D2) is built in Prompt 4 and replaces this page. Until then it is where a new owner lands
// after accepting the consent, and it has a sign-out so nobody is stuck here.
export default function TempSetup() {
  const { t } = useTranslation();
  const store = useStore();
  return (
    <AuthLayout logo="md" title={t('setup:temp.title')} intro={t('setup:temp.text')} appName={t('app.name')}>
      <SoftArt name="plug" className="empty__art motion-float" />
      <Button variant="ghost" fullWidth onClick={() => store.clearSession()}>{t('actions.signOut')}</Button>
    </AuthLayout>
  );
}
