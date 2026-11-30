import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { NEW_OWNER } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { validateSignUp } from '../../lib/validate.js';
import { useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import PasswordField from './PasswordField.jsx';
import { fieldErrors, formErrorKey } from './errorText.js';
import { useFocusFirstError } from './useFocusFirstError.js';

// Owners sign up themselves (PLAN.md assumption 3). The language chosen here applies at once and is kept on the account.
export default function SignUp() {
  const { t, i18n } = useTranslation('auth');
  const { t: tp } = useTranslation('presenter');
  const store = useStore();
  const formRef = useRef(null);
  const [values, setValues] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useFocusFirstError(formRef, tick);

  const setter = (field) => (value) => setValues((v) => ({ ...v, [field]: value }));
  const onChange = (field) => (e) => setter(field)(e.target.value);

  const typeFill = useTypeFill();
  usePresenterActions('signup', [{
    id: 'newOwner',
    section: 'fill',
    label: tp('fill.newOwner'),
    onSelect: () => {
      setErrors({});
      setFormError(null);
      typeFill(['name', 'email', 'phone', 'password'].map((field) => ({ value: NEW_OWNER[field], set: setter(field) })));
    },
  }]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const input = { ...values, language: i18n.language };
    const codes = validateSignUp(input);
    setErrors(fieldErrors(t, codes));
    setFormError(null);
    if (Object.keys(codes).length) {
      setTick((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await store.actions.sign_up(input);
    } catch (err) {
      if (err.details?.fields) {
        setErrors(fieldErrors(t, err.details.fields));
        setTick((n) => n + 1);
      } else {
        setFormError(formErrorKey(err));
      }
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t('signup.title')} intro={t('signup.intro')} appName={t('app.name', { ns: 'common' })} hideLanguage>
      <form ref={formRef} className="auth__form" onSubmit={submit} noValidate>
        {formError && <Banner variant="alert">{t(`errors.${formError}`)}</Banner>}
        <Field label={t('signup.name')} name="name" autoComplete="name" value={values.name} onChange={onChange('name')} error={errors.name} />
        <Field
          label={t('fields.email')} type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
          value={values.email} onChange={onChange('email')} error={errors.email}
        />
        <Field
          label={t('signup.phone')} hint={t('signup.phoneHint')} type="tel" name="phone" autoComplete="tel" inputMode="tel"
          value={values.phone} onChange={onChange('phone')} error={errors.phone}
        />
        <PasswordField label={t('fields.password')} name="password" autoComplete="new-password" rules value={values.password} onChange={onChange('password')} error={errors.password} />
        <div className="segmented-field">
          <span className="segmented-field__label">{t('signup.language')}</span>
          <Segmented
            label={t('signup.language')} value={i18n.language} onChange={(lng) => i18n.changeLanguage(lng)}
            options={[{ value: 'en', label: t('lang.en', { ns: 'common' }) }, { value: 'fil', label: t('lang.fil', { ns: 'common' }) }]}
          />
        </div>
        <Button type="submit" fullWidth disabled={busy} aria-busy={busy || undefined}>{busy ? t('signup.submitting') : t('signup.submit')}</Button>
      </form>
      <div className="auth__links">
        <p>{t('signup.haveAccount')}</p>
        <Link className="auth__link" to="/signin">{t('signup.signIn')}</Link>
      </div>
    </AuthLayout>
  );
}
