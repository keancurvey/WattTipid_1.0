import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { ACCOUNT_PASSWORD } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { GEAR_ACCOUNTS } from '../../lib/permissions.js';
import { validateSignIn } from '../../lib/validate.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';
import { fieldErrors, formErrorKey } from './errorText.js';
import { useCountdown } from './useCountdown.js';
import { useFocusFirstError } from './useFocusFirstError.js';

// Sign in for both roles (spec D1). Where the person lands afterwards is decided by the route guards (lib/permissions.js).
export default function SignIn() {
  const { t } = useTranslation('auth');
  const { t: tp } = useTranslation('presenter');
  const store = useStore();
  const users = useSelector((s) => s.users);
  const formRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [lockedUntil, setLockedUntil] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const seconds = useCountdown(lockedUntil);
  useFocusFirstError(formRef, tick);

  useEffect(() => {
    if (lockedUntil && seconds <= 0) {
      setLockedUntil(null);
      setFormError(null);
    }
  }, [lockedUntil, seconds]);

  const typeFill = useTypeFill();
  usePresenterActions('signin', GEAR_ACCOUNTS.map(({ userId, key }) => ({
    id: key,
    section: 'fill',
    label: tp('fill.account', { who: tp(`account.${key}`) }),
    onSelect: () => {
      const user = users?.find((u) => u.id === userId);
      if (!user) return;
      setErrors({});
      setFormError(null);
      typeFill([{ value: user.email, set: setEmail }, { value: ACCOUNT_PASSWORD, set: setPassword }]);
    },
  })));

  const submit = async (e) => {
    e.preventDefault();
    if (busy || seconds > 0) return;
    const codes = validateSignIn({ email, password });
    setErrors(fieldErrors(t, codes));
    setFormError(null);
    if (Object.keys(codes).length) {
      setTick((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await store.actions.sign_in({ email, password });
    } catch (err) {
      if (err.code === 'locked') setLockedUntil(err.details.retryAt);
      setFormError(formErrorKey(err));
      setBusy(false);
    }
  };

  const locked = seconds > 0;
  return (
    <AuthLayout logo="lg" title={t('signin.title')} intro={t('signin.intro')} appName={t('app.name', { ns: 'common' })}>
      <form ref={formRef} className="auth__form" onSubmit={submit} noValidate>
        {formError && <Banner variant={formError === 'locked' ? 'attention' : 'alert'}>{t(`errors.${formError}`)}</Banner>}
        <Field
          label={t('fields.email')} type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email}
        />
        <PasswordField
          label={t('fields.password')} name="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
        />
        <Button type="submit" fullWidth disabled={busy || locked} aria-busy={busy || undefined}>
          {locked ? t('signin.retryIn', { seconds }) : busy ? t('signin.submitting') : t('signin.submit')}
        </Button>
      </form>
      <div className="auth__links">
        <Link className="auth__link" to="/forgot">{t('signin.forgot')}</Link>
        <p>{t('signin.noAccount')}</p>
        <Link className="auth__link" to="/signup">{t('signin.createAccount')}</Link>
      </div>
    </AuthLayout>
  );
}
