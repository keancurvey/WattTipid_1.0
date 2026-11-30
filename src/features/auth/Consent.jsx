import { CircleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import { CONSENT_SECTIONS } from './consentDoc.js';

// Terms of Service and data privacy consent, shown to owners after their first sign-in. Access stays blocked until it is
// accepted; the store records the document version and the time.
export default function Consent() {
  const { t } = useTranslation('consent');
  const { t: tp } = useTranslation('presenter');
  const store = useStore();
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState(null); // mustAccept | error
  const [busy, setBusy] = useState(false);
  const boxRef = useRef(null);

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await store.actions.consent_accept();
    } catch {
      setError('error');
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!accepted) {
      setError('mustAccept');
      boxRef.current?.focus();
      return;
    }
    accept();
  };

  usePresenterActions('consent', [{ id: 'accept', section: 'fill', label: tp('fill.accept'), onSelect: () => { setAccepted(true); accept(); } }]);

  return (
    <AuthLayout wide title={t('title')} intro={t('intro')} appName={t('app.name', { ns: 'common' })}>
      <p className="consent__meta">{t('version', { version: T.consent.version })}</p>
      <div className="consent__doc">
        {CONSENT_SECTIONS.map(({ id, list, intro, parts }) => (
          <section key={id} className="consent__section" aria-labelledby={`consent-${id}`}>
            <h2 className="consent__heading" id={`consent-${id}`}>{t(`sections.${id}.title`)}</h2>
            {intro && <p>{t(`sections.${id}.${intro}`)}</p>}
            {list ? (
              <ul>{parts.map((p) => <li key={p}>{t(`sections.${id}.${p}`)}</li>)}</ul>
            ) : (
              parts.map((p) => <p key={p}>{t(`sections.${id}.${p}`)}</p>)
            )}
          </section>
        ))}
        <p className="consent__agreement">{t('agreement')}</p>
      </div>
      <form className="auth__form" onSubmit={submit} noValidate>
        {error === 'error' && <Banner variant="alert">{t('error')}</Banner>}
        <label className="check">
          <input
            ref={boxRef} type="checkbox" className="check__box" checked={accepted}
            onChange={(e) => { setAccepted(e.target.checked); setError(null); }}
            aria-invalid={error === 'mustAccept' || undefined} aria-describedby={error === 'mustAccept' ? 'consent-error' : undefined}
          />
          <span>{t('accept')}</span>
        </label>
        {error === 'mustAccept' && <p className="field__error" id="consent-error" role="alert"><CircleAlert aria-hidden="true" /><span>{t('mustAccept')}</span></p>}
        <div className="consent__actions">
          <Button type="submit" fullWidth disabled={busy} aria-busy={busy || undefined}>{busy ? t('submitting') : t('submit')}</Button>
          <Button variant="ghost" fullWidth onClick={() => store.clearSession()}>{t('signOut')}</Button>
        </div>
      </form>
    </AuthLayout>
  );
}
