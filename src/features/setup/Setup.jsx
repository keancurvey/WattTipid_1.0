import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import Select from '../../components/ui/Select.jsx';
import Toggle from '../../components/ui/Toggle.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { NEW_ESTABLISHMENT } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { defaultHoursForm, parseSetup, validateSetup } from '../../lib/validate.js';
import { useStore } from '../../store/StoreProvider.jsx';
import AuthLayout from '../auth/AuthLayout.jsx';
import { useFocusFirstError } from '../auth/useFocusFirstError.js';
import './setup.css';

const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
// 5 Jan 2026 is a Monday: the weekday names come from Intl in the current language.
const dayName = (d, lng) => new Intl.DateTimeFormat(lng === 'fil' ? 'fil-PH' : 'en-PH', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + d));

// Establishment setup (spec D2): the first thing a new owner does after the consent. When it is saved the guard moves the owner
// on to pairing the unit (lib/permissions.js guardRedirect).
export default function Setup() {
  const { t, i18n } = useTranslation('setup');
  const { t: tp } = useTranslation('presenter');
  const lng = i18n.language;
  const store = useStore();
  const formRef = useRef(null);
  const [form, setForm] = useState(() => ({
    name: '', barangay: T.setup.barangayDefault, purok: '', businessType: '', hours: defaultHoursForm(), tariff: '', budget: '',
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useFocusFirstError(formRef, tick);

  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const onChange = (field) => (e) => set(field)(e.target.value);
  const setDay = (d, patch) => setForm((f) => ({ ...f, hours: { ...f.hours, [d]: { ...f.hours[d], ...patch } } }));

  const typeFill = useTypeFill();
  usePresenterActions('setup', [{
    id: 'fillSetup',
    section: 'fill',
    label: tp('fill.setup'),
    onSelect: () => {
      const fill = NEW_ESTABLISHMENT;
      setErrors({});
      setFormError(null);
      const hours = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { on: fill.hours.days.includes(d), open: fill.hours.open, close: fill.hours.close }]));
      typeFill([
        { value: fill.name, set: set('name') },
        { value: fill.barangay, set: set('barangay') },
        { value: fill.purok, set: set('purok'), instant: true },
        { value: fill.businessType, set: set('businessType'), instant: true },
        { value: hours, set: set('hours'), instant: true },
        { value: fill.tariff, set: set('tariff') },
        { value: fill.budget, set: set('budget') },
      ]);
    },
  }]);

  const message = (field, code) => {
    if (code === 'range') return t(field === 'tariff' ? 'errors.tariffRange' : 'errors.budgetRange', { max: T.setup.tariffMax });
    if (code === 'noDays') return t('errors.noDays');
    if (code === 'order') return t('errors.order');
    return t('errors.required');
  };
  const toMessages = (codes) => Object.fromEntries(Object.entries(codes).map(([field, code]) => [field, message(field, code)]));

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const values = parseSetup(form);
    const codes = validateSetup(values);
    setErrors(toMessages(codes));
    setFormError(null);
    if (Object.keys(codes).length) {
      setTick((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await store.actions.establishment_create(values);
    } catch (err) {
      if (err.details?.fields) {
        setErrors(toMessages(err.details.fields));
        setTick((n) => n + 1);
      } else {
        setFormError(err.code);
      }
      setBusy(false);
    }
  };

  const types = useMemo(() => T.setup.businessTypes.map((k) => ({ value: k, label: t(`types.${k}`) })), [t]);
  const puroks = useMemo(() => T.setup.puroks.map((n) => ({ value: String(n), label: t('fields.purokOption', { n }) })), [t]);

  return (
    <AuthLayout title={t('title')} intro={t('intro')} appName={t('app.name', { ns: 'common' })} wide>
      <form ref={formRef} className="auth__form setup" onSubmit={submit} noValidate>
        {formError && <Banner variant="alert">{t('errors.generic')}</Banner>}
        <Field label={t('fields.name')} name="name" autoComplete="organization" value={form.name} onChange={onChange('name')} error={errors.name} />
        <div className="setup__row">
          <Field label={t('fields.barangay')} name="barangay" value={form.barangay} onChange={onChange('barangay')} error={errors.barangay} />
          <Select
            label={t('fields.purok')} name="purok" value={form.purok} onChange={onChange('purok')} error={errors.purok}
            options={[{ value: '', label: t('fields.choose') }, ...puroks]}
          />
        </div>
        <Select
          label={t('fields.type')} name="businessType" value={form.businessType} onChange={onChange('businessType')} error={errors.businessType}
          options={[{ value: '', label: t('fields.choose') }, ...types]}
        />

        <fieldset className="setup__hours" aria-describedby="hours-intro">
          <legend className="setup__legend">{t('hours.title')}</legend>
          <p id="hours-intro" className="setup__intro">{t('hours.intro')}</p>
          {errors.hours && <p className="field__error" role="alert"><span>{errors.hours}</span></p>}
          <ul className="setup__days">
            {WEEK.map((d) => {
              const day = form.hours[d];
              return (
                <li key={d} className="setup__day">
                  <Toggle label={dayName(d, lng)} hint={day.on ? t('hours.open') : t('hours.closed')} checked={day.on} onChange={(on) => setDay(d, { on })} />
                  {day.on && (
                    <div className="setup__times">
                      <Field label={t('hours.opens')} type="time" value={day.open} onChange={(e) => setDay(d, { open: e.target.value })} error={errors[`hours${d}`]} />
                      <Field label={t('hours.closes')} type="time" value={day.close} onChange={(e) => setDay(d, { close: e.target.value })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>

        <Field
          label={t('fields.tariff')} hint={t('fields.tariffHint')} name="tariff" inputMode="decimal" autoComplete="off"
          value={form.tariff} onChange={onChange('tariff')} error={errors.tariff}
        />
        <Field
          label={t('fields.budget')} hint={t('fields.budgetHint')} name="budget" inputMode="decimal" autoComplete="off"
          value={form.budget} onChange={onChange('budget')} error={errors.budget}
        />
        <Button type="submit" fullWidth disabled={busy} aria-busy={busy || undefined}>{busy ? t('submitting') : t('submit')}</Button>
        <Button variant="ghost" fullWidth onClick={() => store.clearSession()}>{t('common:actions.signOut')}</Button>
      </form>
    </AuthLayout>
  );
}
