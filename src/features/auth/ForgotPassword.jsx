import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { ACCOUNT_PASSWORD } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { GEAR_ACCOUNTS } from '../../lib/permissions.js';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { isCode, isEmail, validateNewPassword } from '../../lib/validate.js';
import { pendingResetCode } from '../../store/selectors.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';
import { fieldErrors, formErrorKey } from './errorText.js';
import { useFocusFirstError } from './useFocusFirstError.js';

// Forgot password: email, then the code, then a new password (owner and admin accounts alike).
// The code is checked together with the new password in the last step, as one action of the store.
export default function ForgotPassword() {
  const { t } = useTranslation('auth');
  const { t: tp } = useTranslation('presenter');
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const users = useSelector((s) => s.users);
  const formRef = useRef(null);
  const [step, setStep] = useState('email'); // email | code | password
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useFocusFirstError(formRef, tick);

  const typeFill = useTypeFill();
  const fillEmail = users?.find((u) => u.id === GEAR_ACCOUNTS[0].userId)?.email ?? '';
  const fills = {
    email: { label: tp('fill.email'), run: () => typeFill([{ value: fillEmail, set: setEmail }]) },
    code: { label: tp('fill.code'), run: () => typeFill([{ value: pendingResetCode(store.getState(), email) ?? '', set: setCode }]) },
    password: { label: tp('fill.newPassword'), run: () => typeFill([{ value: ACCOUNT_PASSWORD, set: setPassword }]) },
  };
  usePresenterActions('forgot', [{ id: `fill-${step}`, section: 'fill', label: fills[step].label, onSelect: () => { setErrors({}); setFormError(null); fills[step].run(); } }]);

  const fail = (codes) => {
    setErrors(fieldErrors(t, codes));
    setTick((n) => n + 1);
  };

  const sendCode = async () => {
    setBusy(true);
    try {
      await store.actions.password_reset_request({ email });
      return true;
    } catch (err) {
      if (err.details?.fields) fail(err.details.fields);
      else setFormError(formErrorKey(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErrors({});
    setFormError(null);
    if (step === 'email') {
      if (!isEmail(email)) return fail({ email: email.trim() ? 'format' : 'required' });
      if (await sendCode()) setStep('code');
    } else if (step === 'code') {
      if (!isCode(code)) return fail({ code: 'format' });
      setStep('password');
    } else {
      const codes = validateNewPassword(password);
      if (Object.keys(codes).length) return fail(codes);
      setBusy(true);
      try {
        await store.actions.password_reset_confirm({ email, code, password });
        toast.show(t('forgot.done'), 'normal');
        navigate('/signin', { replace: true });
      } catch (err) {
        if (err.code === 'invalid_code') {
          setStep('code');
          setCode('');
        }
        setFormError(formErrorKey(err));
        setBusy(false);
      }
    }
    return undefined;
  };

  const resend = async () => {
    setErrors({});
    setFormError(null);
    if (await sendCode()) toast.show(t('forgot.resent'), 'info');
  };

  const intro = { email: t('forgot.emailIntro'), code: null, password: t('forgot.passwordIntro') }[step];
  const label = { email: t('forgot.sendCode'), code: t('forgot.continue'), password: t('forgot.save') }[step];
  const working = { email: t('forgot.sending'), code: label, password: t('forgot.saving') }[step];

  return (
    <AuthLayout title={t('forgot.title')} intro={intro} appName={t('app.name', { ns: 'common' })}>
      <form ref={formRef} className="auth__form" onSubmit={submit} noValidate>
        {formError && <Banner variant="alert">{t(`errors.${formError}`)}</Banner>}
        {step === 'email' && (
          <Field
            label={t('fields.email')} type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false}
            value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email}
          />
        )}
        {step === 'code' && (
          <>
            <p className="auth__sent">{t('forgot.codeIntro', { email: email.trim(), digits: T.password.codeDigits, minutes: T.password.codeValidMin })}</p>
            <Field
              label={t('forgot.code')} name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={T.password.codeDigits}
              value={code} onChange={(e) => setCode(e.target.value)} error={errors.code}
            />
          </>
        )}
        {step === 'password' && (
          <PasswordField
            label={t('forgot.newPassword')} name="new-password" autoComplete="new-password" rules
            value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
          />
        )}
        <Button type="submit" fullWidth disabled={busy} aria-busy={busy || undefined}>{busy ? working : label}</Button>
      </form>
      <div className="auth__links">
        {step === 'code' && (
          <div className="auth__step-links">
            <Button variant="ghost" onClick={resend} disabled={busy}>{t('forgot.resend')}</Button>
            <Button variant="ghost" onClick={() => { setStep('email'); setErrors({}); setFormError(null); }}>{t('forgot.otherEmail')}</Button>
          </div>
        )}
        <Link className="auth__link" to="/signin">{t('forgot.back')}</Link>
      </div>
    </AuthLayout>
  );
}
