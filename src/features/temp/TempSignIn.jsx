import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Logo from '../../components/ui/Logo.jsx';
import LanguageToggle from '../../components/layout/LanguageToggle.jsx';
import './temp.css';

// TEMP: replaced by the real sign-in in Prompt 3. No sign-in logic yet; the strings move to the `auth` namespace then.
export default function TempSignIn() {
  const { t } = useTranslation();
  return (
    <div className="signin">
      <div className="signin__lang"><LanguageToggle /></div>
      <Card padding="lg" className="signin__card">
        <Logo size="lg" alt={t('app.name')} />
        <h1 className="signin__title">{t('signin.title')}</h1>
        <p className="signin__intro">{t('signin.intro')}</p>
        <form className="signin__form" onSubmit={(e) => e.preventDefault()} noValidate>
          <Field label={t('signin.email')} type="email" name="email" autoComplete="email" inputMode="email" />
          <Field label={t('signin.password')} type="password" name="password" autoComplete="current-password" />
          <Button type="submit" fullWidth>{t('signin.submit')}</Button>
        </form>
      </Card>
    </div>
  );
}
