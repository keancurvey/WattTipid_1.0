import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import SoftArt from '../../components/ui/SoftArt.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { UNIT_FILLS } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from '../auth/AuthLayout.jsx';
import { useFocusFirstError } from '../auth/useFocusFirstError.js';
import './setup.css';

const WIFI = { good: 'normal', weak: 'attention', lost: 'alert' };
const SD = { ok: 'normal', missing: 'alert', full: 'attention' };

// Unit pairing wizard (spec D3): enter the device ID and key, check the unit, confirm. It can be skipped and reopened any time
// (Prompt 7 adds the Settings entry). A unit paired to another account and a wrong key get the same message.
export default function Pairing() {
  const { t } = useTranslation('setup');
  const { t: tp } = useTranslation('presenter');
  const store = useStore();
  const est = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId) ?? null);
  const formRef = useRef(null);
  const [step, setStep] = useState('enter'); // enter | check | done
  const [values, setValues] = useState({ deviceId: '', key: '' });
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [unit, setUnit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useFocusFirstError(formRef, tick);

  const set = (field) => (value) => setValues((v) => ({ ...v, [field]: value }));
  const typeFill = useTypeFill();
  const fill = (what) => () => {
    setStep('enter');
    setProblem(null);
    setErrors({});
    typeFill([{ value: UNIT_FILLS[what].id, set: set('deviceId') }, { value: UNIT_FILLS[what].key, set: set('key') }]);
  };
  usePresenterActions('pairing', [
    { id: 'freeUnit', section: 'fill', label: tp('fill.freeUnit'), onSelect: fill('free') },
    { id: 'usedUnit', section: 'fill', label: tp('fill.usedUnit'), onSelect: fill('used') },
    { id: 'wrongKey', section: 'fill', label: tp('fill.wrongKey'), onSelect: fill('wrongKey') },
  ]);

  const explain = (err) => {
    setProblem(err.code === 'unit_not_recognised' ? 'notRecognised' : err.code === 'offline' ? 'offline' : 'generic');
    setBusy(false);
  };
  const check = async (e) => {
    e.preventDefault();
    if (busy) return;
    const codes = {};
    if (!values.deviceId.trim()) codes.deviceId = t('pairing.errors.required');
    if (!values.key.trim()) codes.key = t('pairing.errors.required');
    setErrors(codes);
    setProblem(null);
    if (Object.keys(codes).length) {
      setTick((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      setUnit(await store.actions.devices_check(values));
      setStep('check');
      setBusy(false);
    } catch (err) {
      explain(err);
    }
  };
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await store.actions.devices_pair(values);
      setValues((v) => ({ ...v, key: '' })); // the key is not kept after pairing
      setStep('done');
      setBusy(false);
    } catch (err) {
      explain(err);
      setStep('enter');
    }
  };

  const appName = t('app.name', { ns: 'common' });
  if (step === 'done') {
    return (
      <AuthLayout title={t('pairing.doneTitle', { id: unit.deviceId })} appName={appName}>
        <div className="pairing__done">
          <SoftArt name="plug" className="pairing__art motion-float" />
          <p>{t('pairing.doneText', { min: T.warmup.minDays })}</p>
          <Button as={Link} to="/owner/home" fullWidth>{t('pairing.toHome')}</Button>
        </div>
      </AuthLayout>
    );
  }
  if (step === 'check') {
    return (
      <AuthLayout title={t('pairing.found')} intro={t('pairing.foundText', { name: est?.name ?? '' })} appName={appName}>
        <div className="auth__form">
          {problem && <Banner variant="alert">{t(`pairing.errors.${problem}`)}</Banner>}
          <dl className="pairing__facts">
            <div><dt>{t('pairing.deviceId')}</dt><dd>{unit.deviceId}</dd></div>
            <div><dt>{t('pairing.firmware')}</dt><dd>{unit.firmware}</dd></div>
            <div><dt>{t('pairing.wifi')}</dt><dd><Badge variant={WIFI[unit.wifi]}>{t(`common:flags.wifi.${unit.wifi}`)}</Badge></dd></div>
            <div><dt>{t('pairing.sd')}</dt><dd><Badge variant={SD[unit.sd]}>{t(`common:flags.sd.${unit.sd}`)}</Badge></dd></div>
          </dl>
          <Button fullWidth onClick={confirm} disabled={busy} aria-busy={busy || undefined}>{busy ? t('pairing.pairing') : t('pairing.confirm')}</Button>
          <Button variant="ghost" fullWidth onClick={() => setStep('enter')} disabled={busy}>{t('pairing.back')}</Button>
        </div>
      </AuthLayout>
    );
  }
  if (est?.deviceId) {
    return (
      <AuthLayout title={t('pairing.alreadyTitle')} intro={t('pairing.alreadyText', { id: est.deviceId, name: est.name })} appName={appName}>
        <Button as={Link} to="/owner/home" fullWidth>{t('pairing.toHome')}</Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title={t('pairing.title')} intro={t('pairing.intro')} appName={appName}>
      <form ref={formRef} className="auth__form" onSubmit={check} noValidate>
        {problem && <Banner variant="alert">{t(`pairing.errors.${problem}`)}</Banner>}
        <Field
          label={t('pairing.deviceId')} hint={t('pairing.deviceIdHint')} name="deviceId" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={values.deviceId} onChange={(e) => set('deviceId')(e.target.value)} error={errors.deviceId}
        />
        <Field
          label={t('pairing.key')} hint={t('pairing.keyHint')} name="key" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={values.key} onChange={(e) => set('key')(e.target.value)} error={errors.key}
        />
        <Button type="submit" fullWidth disabled={busy} aria-busy={busy || undefined}>{busy ? t('pairing.checking') : t('pairing.check')}</Button>
        <Button as={Link} to="/owner/home" variant="ghost" fullWidth>{t('pairing.skip')}</Button>
      </form>
    </AuthLayout>
  );
}
