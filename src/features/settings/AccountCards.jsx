import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, LogOut } from 'lucide-react';
import Avatar from '../../components/ui/Avatar.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import LanguageToggle from '../../components/layout/LanguageToggle.jsx';
import { currentUser } from '../../store/selectors.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useSave } from './useSave.js';
import './settings.css';

// Shared by the owner's and the admin's Settings: who is signed in, the language, the password change and sign out.
export function AccountCard() {
  const { t } = useTranslation('settings');
  const user = useSelector(currentUser);
  if (!user) return null;
  return (
    <Card className="settings__card settings__account" aria-labelledby="set-account">
      <Avatar name={user.name} size="lg" />
      <div className="settings__account-text">
        <h2 id="set-account" className="settings__title">{user.name}</h2>
        <p>{user.email}</p>
        {user.phone && <p>{user.phone}</p>}
        <p className="settings__muted">{t(`account.role.${user.role}`)}</p>
      </div>
    </Card>
  );
}

export function LanguageCard() {
  const { t } = useTranslation('settings');
  return (
    <Card className="settings__card" aria-labelledby="set-language">
      <h2 id="set-language" className="settings__title">{t('language.title')}</h2>
      <LanguageToggle />
      <p className="settings__muted">{t('language.hint')}</p>
    </Card>
  );
}

export function PasswordCard() {
  const { t } = useTranslation('settings');
  const store = useStore();
  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const message = (field, code) => {
    if (code === 'wrong') return t('errors.wrong');
    if (code === 'same') return t('errors.same');
    if (code === 'mismatch') return t('errors.mismatch');
    return t(field === 'password' ? 'errors.passwordRules' : 'errors.required');
  };
  const save = useSave(message);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) { save.fail({ confirm: 'mismatch' }); return; }
    const ok = await save.run(() => store.actions.password_change({ current: form.current, password: form.password }), { done: 'password.changed' });
    if (ok) setForm({ current: '', password: '', confirm: '' });
  };
  return (
    <Card className="settings__card" aria-labelledby="set-password">
      <h2 id="set-password" className="settings__title"><KeyRound aria-hidden="true" />{t('password.title')}</h2>
      <form className="settings__form" onSubmit={submit} noValidate>
        {save.formError && <Banner variant="alert">{t(`errors.${save.formError}`)}</Banner>}
        <Field label={t('password.current')} type="password" autoComplete="current-password" value={form.current} onChange={set('current')} error={save.errors.current} />
        <Field label={t('password.new')} type="password" autoComplete="new-password" hint={t('password.hint')} value={form.password} onChange={set('password')} error={save.errors.password} />
        <Field label={t('password.confirm')} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={save.errors.confirm} />
        <Button type="submit" disabled={save.busy} aria-busy={save.busy || undefined}>{save.busy ? t('saving') : t('password.change')}</Button>
      </form>
    </Card>
  );
}

export function SignOutButton() {
  const { t: tc } = useTranslation();
  const store = useStore();
  return (
    <div className="settings__signout">
      <Button variant="ghost" icon={LogOut} onClick={() => store.clearSession()}>{tc('actions.signOut')}</Button>
    </div>
  );
}
