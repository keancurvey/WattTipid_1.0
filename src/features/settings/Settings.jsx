import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, CalendarDays, Gauge, HardDrive, Plug, ShieldCheck, Store, Trash2, Wifi } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Select from '../../components/ui/Select.jsx';
import Sheet from '../../components/ui/Sheet.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import Toggle from '../../components/ui/Toggle.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { BILL_RATE, SPECIAL_DAY_FILL } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { CONSENT_SECTIONS } from '../auth/consentDoc.js';
import { dateOnly, dateTime } from '../../lib/format.js';
import { defaultLimits } from '../../lib/lossRules.js';
import { LOSS_TYPES } from '../../lib/classify.js';
import { dateKey } from '../../lib/time.js';
import { hoursFromForm, hoursToForm, parseAmount } from '../../lib/validate.js';
import { consentOf } from '../../store/selectors.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad } from '../usage/useLoad.js';
import HoursEditor from './HoursEditor.jsx';
import { AccountCard, LanguageCard, PasswordCard, SignOutButton } from './AccountCards.jsx';
import { useSave } from './useSave.js';
import './settings.css';

const WIFI = { good: 'normal', weak: 'attention', lost: 'alert' };
const SD = { ok: 'normal', missing: 'alert', full: 'attention' };
const TYPE_KEYS = [...LOSS_TYPES, 'monthlySummary'];
const LIMIT_KEYS = ['loadLimitW', 'ratedAmps', 'pfLimit', 'voltageLow', 'voltageHigh'];

// The owner's Settings tab (D13, and the settings side of D2, D3 and D9): establishment, special days, unit, limits, notifications,
// language, password, privacy and data, sign out. Every change goes through the store, applies at once and waits to sync offline.
export default function Settings() {
  const { t } = useTranslation('settings');
  const store = useStore();
  const est = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId) ?? null);
  const trigger = useSelector((s) => {
    const e = s.establishments.find((x) => x.ownerId === s.session?.userId);
    return JSON.stringify([e, s.settings[e?.id], s.specialDays.filter((d) => d.establishmentId === e?.id), s.deletionRequests, s.devices.find((d) => d.establishmentId === e?.id)?.wifi, s.prefs.connection]);
  });
  const { data, error, retry } = useLoad(async () => {
    const [settings, devices] = await Promise.all([store.actions.settings_get(est.id), store.actions.devices_list()]);
    return { settings, unit: devices.find((d) => d.establishmentId === est.id) ?? null };
  }, { scope: est?.id, trigger });
  if (!est) return null;

  return (
    <Page title={t('common:nav.owner.settings')}>
      {error && !data ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>
      ) : !data ? (
        <div className="settings" aria-busy="true"><Card><Skeleton lines={4} /></Card><Card><Skeleton lines={4} /></Card></div>
      ) : (
        <div className="settings">
          <div className="settings__col">
            <AccountCard />
            <EstablishmentCard key={`e${JSON.stringify([data.settings.name, data.settings.barangay, data.settings.purok, data.settings.businessType, data.settings.hours, data.settings.tariff, data.settings.budget])}`} s={data.settings} />
            <SpecialDaysCard s={data.settings} />
            <LimitsCard key={`l${JSON.stringify(data.settings.limits)}`} s={data.settings} />
            <UnitCard est={est} unit={data.unit} />
          </div>
          <div className="settings__col">
            <NotificationsCard key={`n${JSON.stringify(data.settings.notif)}`} s={data.settings} />
            <LanguageCard />
            <PasswordCard />
            <PrivacyCard s={data.settings} />
            <SignOutButton />
          </div>
        </div>
      )}
    </Page>
  );
}

// Field error codes from the store and the form checks, as text.
function useMessage() {
  const { t } = useTranslation('settings');
  return (field, code) => {
    if (code === 'range') {
      if (field === 'tariff') return t('errors.tariffRange', { max: T.setup.tariffMax });
      if (field === 'budget') return t('errors.budgetRange');
      const [min, max] = T.settings.limits[field] ?? [0, 0];
      return t('errors.limitRange', { min, max });
    }
    if (code === 'order') return t(field.startsWith('quiet') ? 'errors.quietOrder' : 'errors.order');
    if (code === 'past') return t('errors.past', { days: T.settings.specialPastDays });
    return t(`errors.${code}`, { defaultValue: t('errors.required') });
  };
}

function EstablishmentCard({ s }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const message = useMessage();
  const save = useSave(message);
  const [form, setForm] = useState({
    name: s.name, barangay: s.barangay, purok: String(s.purok), businessType: s.businessType, hours: hoursToForm(s.hours),
    tariff: String(s.tariff), budget: s.budget == null ? '' : String(s.budget),
  });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const typeFill = useTypeFill();
  usePresenterActions('settings-rate', [{ id: 'billRate', section: 'fill', label: t('presenter:fill.billRate'), onSelect: () => typeFill([{ value: BILL_RATE, set: (v) => setForm((f) => ({ ...f, tariff: v })) }]) }]);

  const submit = async (e) => {
    e.preventDefault();
    const hours = hoursFromForm(form.hours);
    const patch = {
      name: form.name, barangay: form.barangay, purok: Number(form.purok), businessType: form.businessType, hours,
      tariff: parseAmount(form.tariff), budget: parseAmount(form.budget),
    };
    await save.run(() => store.actions.settings_put(s.establishmentId, patch));
  };
  const hourErrors = Object.fromEntries(Object.entries(save.errors).filter(([k]) => k.startsWith('hours')));
  return (
    <Card className="settings__card" aria-labelledby="set-est">
      <h2 id="set-est" className="settings__title"><Store aria-hidden="true" />{t('establishment.title')}</h2>
      <form className="settings__form" onSubmit={submit} noValidate>
        {save.formError && <Banner variant="alert">{t(`errors.${save.formError}`)}</Banner>}
        <Field label={t('establishment.name')} value={form.name} onChange={set('name')} error={save.errors.name} />
        <div className="settings__row">
          <Field label={t('establishment.barangay')} value={form.barangay} onChange={set('barangay')} error={save.errors.barangay} />
          <Select
            label={t('establishment.purok')} value={form.purok} onChange={set('purok')} error={save.errors.purok}
            options={T.setup.puroks.map((n) => ({ value: String(n), label: t('setup:fields.purokOption', { n }) }))}
          />
        </div>
        <Select
          label={t('establishment.type')} value={form.businessType} onChange={set('businessType')} error={save.errors.businessType}
          options={T.setup.businessTypes.map((k) => ({ value: k, label: t(`setup:types.${k}`) }))}
        />
        <HoursEditor value={form.hours} onChange={(hours) => setForm((f) => ({ ...f, hours }))} errors={hourErrors} />
        <Field label={t('establishment.tariff')} hint={t('establishment.tariffHint')} inputMode="decimal" autoComplete="off" value={form.tariff} onChange={set('tariff')} error={save.errors.tariff} />
        <Field label={t('establishment.budget')} hint={t('establishment.budgetHint')} inputMode="decimal" autoComplete="off" value={form.budget} onChange={set('budget')} error={save.errors.budget} />
        <div className="settings__actions">
          <Button type="submit" disabled={save.busy} aria-busy={save.busy || undefined}>{save.busy ? t('saving') : t('save')}</Button>
          {s.syncState === 'queued' && <Badge variant="queued">{t('common:offline.queuedBadge')}</Badge>}
        </div>
      </form>
    </Card>
  );
}

function SpecialDaysCard({ s }) {
  const { t, i18n } = useTranslation('settings');
  const lng = i18n.language;
  const store = useStore();
  const message = useMessage();
  const save = useSave(message);
  const [form, setForm] = useState({ date: '', kind: 'closed' });
  const typeFill = useTypeFill();
  usePresenterActions('settings-special', [{
    id: 'specialDay', section: 'fill', label: t('presenter:fill.specialDay'),
    onSelect: () => typeFill([{ value: dateKey(store.dataNow()), set: (v) => setForm((f) => ({ ...f, date: v })), instant: true }, { value: SPECIAL_DAY_FILL.kind, set: (v) => setForm((f) => ({ ...f, kind: v })), instant: true }]),
  }]);
  const days = useMemo(() => [...s.specialDays].sort((a, b) => (a.date < b.date ? 1 : -1)), [s.specialDays]);
  const at = (date) => dateOnly(Date.parse(`${date}T04:00:00Z`), lng);
  const add = async (e) => {
    e.preventDefault();
    const ok = await save.run(() => store.actions.special_day_put(s.establishmentId, form), { done: 'specialDays.added' });
    if (ok) setForm((f) => ({ ...f, date: '' }));
  };
  const remove = (date) => save.run(() => store.actions.special_day_remove(s.establishmentId, date), { done: 'specialDays.removed' });
  return (
    <Card className="settings__card" aria-labelledby="set-special">
      <h2 id="set-special" className="settings__title"><CalendarDays aria-hidden="true" />{t('specialDays.title')}</h2>
      <p className="settings__muted">{t('specialDays.intro')}</p>
      <form className="settings__form" onSubmit={add} noValidate>
        {save.formError && <Banner variant="alert">{t(`errors.${save.formError}`)}</Banner>}
        <div className="settings__row">
          <Field label={t('specialDays.date')} type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} error={save.errors.date} />
          <Select
            label={t('specialDays.kind')} value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))} error={save.errors.kind}
            options={T.settings.specialKinds.map((k) => ({ value: k, label: t(`specialDays.kinds.${k}`) }))}
          />
        </div>
        <div><Button type="submit" variant="secondary" disabled={save.busy}>{t('specialDays.add')}</Button></div>
      </form>
      <h3 className="settings__subtitle">{t('specialDays.list')}</h3>
      {days.length === 0 ? <p>{t('specialDays.none')}</p> : (
        <ul className="settings__list">
          {days.map((d) => (
            <li key={d.id} className="settings__item">
              <span>{at(d.date)} · {t(`specialDays.kinds.${d.kind}`)}</span>
              {d.syncState === 'queued' && <Badge variant="queued">{t('common:offline.queuedBadge')}</Badge>}
              <Button variant="ghost" icon={Trash2} aria-label={t('specialDays.removeLabel', { date: at(d.date) })} onClick={() => remove(d.date)} disabled={save.busy}>{t('specialDays.remove')}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LimitsCard({ s }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const message = useMessage();
  const save = useSave(message);
  const start = { ...defaultLimits(), ...s.limits };
  const [form, setForm] = useState(() => Object.fromEntries(LIMIT_KEYS.map((k) => [k, String(start[k])])));
  const submit = async (e) => {
    e.preventDefault();
    const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, parseAmount(form[k])]));
    await save.run(() => store.actions.settings_put(s.establishmentId, { limits }));
  };
  return (
    <Card className="settings__card" aria-labelledby="set-limits">
      <h2 id="set-limits" className="settings__title"><Gauge aria-hidden="true" />{t('limits.title')}</h2>
      <p className="settings__muted">{t('limits.intro')}</p>
      <form className="settings__form" onSubmit={submit} noValidate>
        {save.formError && <Banner variant="alert">{t(`errors.${save.formError}`)}</Banner>}
        {LIMIT_KEYS.map((k) => (
          <Field
            key={k} label={t(`limits.${k}`)} hint={t('limits.range', { min: T.settings.limits[k][0], max: T.settings.limits[k][1] })}
            inputMode="decimal" autoComplete="off" value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} error={save.errors[k]}
          />
        ))}
        <div><Button type="submit" disabled={save.busy} aria-busy={save.busy || undefined}>{save.busy ? t('saving') : t('save')}</Button></div>
      </form>
    </Card>
  );
}

function NotificationsCard({ s }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const message = useMessage();
  const save = useSave(message);
  const [form, setForm] = useState(() => ({ emailOn: s.notif.emailOn, from: s.notif.quiet.from, to: s.notif.quiet.to, types: { ...s.notif.types } }));
  const submit = async (e) => {
    e.preventDefault();
    await save.run(() => store.actions.settings_put(s.establishmentId, { notif: { emailOn: form.emailOn, quiet: { from: form.from, to: form.to }, types: form.types } }));
  };
  return (
    <Card className="settings__card" aria-labelledby="set-notif">
      <h2 id="set-notif" className="settings__title"><Bell aria-hidden="true" />{t('notifications.title')}</h2>
      <p className="settings__muted">{t('notifications.intro')}</p>
      <form className="settings__form" onSubmit={submit} noValidate>
        {save.formError && <Banner variant="alert">{t(`errors.${save.formError}`)}</Banner>}
        <Toggle label={t('notifications.email')} checked={form.emailOn} onChange={(emailOn) => setForm((f) => ({ ...f, emailOn }))} />
        <fieldset className="settings__form" disabled={!form.emailOn}>
          <legend className="settings__subtitle">{t('notifications.quiet')}</legend>
          <p className="settings__muted">{t('notifications.quietHint')}</p>
          <div className="settings__row">
            <Field label={t('notifications.from')} type="time" value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} error={save.errors.quietFrom} />
            <Field label={t('notifications.to')} type="time" value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} error={save.errors.quietTo} />
          </div>
          <h3 className="settings__subtitle">{t('notifications.types')}</h3>
          <div className="settings__types">
            {TYPE_KEYS.map((k) => (
              <Toggle
                key={k} label={k === 'monthlySummary' ? t('notifications.monthlySummary') : t(`alerts:type.${k}`)} checked={form.types[k] !== false}
                onChange={(on) => setForm((f) => ({ ...f, types: { ...f.types, [k]: on } }))}
              />
            ))}
          </div>
        </fieldset>
        <div><Button type="submit" disabled={save.busy} aria-busy={save.busy || undefined}>{save.busy ? t('saving') : t('save')}</Button></div>
      </form>
    </Card>
  );
}

function UnitCard({ est, unit }) {
  const { t, i18n } = useTranslation('settings');
  const lng = i18n.language;
  const store = useStore();
  const [confirm, setConfirm] = useState(false);
  const save = useSave(() => t('errors.generic'));
  const status = unit?.status;
  const remove = async () => {
    const ok = await save.run(() => store.actions.unit_remove(), { done: 'unit.removed' });
    if (ok) setConfirm(false);
  };
  return (
    <Card className="settings__card" aria-labelledby="set-unit">
      <h2 id="set-unit" className="settings__title"><Plug aria-hidden="true" />{t('unit.title')}</h2>
      {!est.deviceId || !status ? (
        <>
          <p>{t('unit.none')}</p>
          <div><Button as={Link} to="/pairing" icon={Plug}>{t(est.unitRemovedAt ? 'unit.pairAgain' : 'unit.pair')}</Button></div>
        </>
      ) : (
        <>
          {save.formError && <Banner variant="alert">{t(save.formError === 'offline' ? 'unit.needsConnection' : 'errors.generic')}</Banner>}
          <dl className="settings__facts">
            <div><dt>{t('unit.id')}</dt><dd>{unit.id}</dd></div>
            <div><dt>{t('unit.state')}</dt><dd><Badge variant={status.online ? 'online' : 'offline'} /></dd></div>
            <div><dt>{t('unit.lastSeen')}</dt><dd>{dateTime(status.lastSeen, lng)}</dd></div>
            <div><dt><Wifi aria-hidden="true" /> {t('unit.wifi')}</dt><dd><Badge variant={WIFI[status.wifi]}>{t(`common:flags.wifi.${status.wifi}`)}</Badge></dd></div>
            <div><dt><HardDrive aria-hidden="true" /> {t('unit.sd')}</dt><dd><Badge variant={SD[status.sd]}>{t(`common:flags.sd.${status.sd}`)}</Badge></dd></div>
            <div><dt>{t('unit.firmware')}</dt><dd>{status.firmware}</dd></div>
          </dl>
          <p className="settings__muted">{t('unit.keyNote')}</p>
          <div><Button variant="danger" icon={Trash2} onClick={() => { save.clear(); setConfirm(true); }}>{t('unit.remove')}</Button></div>
          <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('unit.removeTitle')}>
            <div className="settings__form">
              <p>{t('unit.removeText')}</p>
              {save.formError && <Banner variant="alert">{t(save.formError === 'offline' ? 'unit.needsConnection' : 'errors.generic')}</Banner>}
              <div className="settings__actions">
                <Button variant="danger" onClick={remove} disabled={save.busy}>{t('unit.removeConfirm')}</Button>
                <Button variant="ghost" onClick={() => setConfirm(false)}>{t('cancel')}</Button>
              </div>
            </div>
          </Sheet>
        </>
      )}
    </Card>
  );
}

function PrivacyCard({ s }) {
  const { t: tc } = useTranslation('consent');
  const { t, i18n } = useTranslation('settings');
  const lng = i18n.language;
  const store = useStore();
  const consent = useSelector(consentOf);
  const [sheet, setSheet] = useState(null); // 'read' | 'delete'
  const save = useSave(() => t('errors.generic'));
  const pending = s.deletionRequest?.status === 'pending' ? s.deletionRequest : null;
  const request = async () => {
    const ok = await save.run(() => store.actions.deletion_request(), { done: 'privacy.sent' });
    if (ok) setSheet(null);
  };
  return (
    <Card className="settings__card" aria-labelledby="set-privacy">
      <h2 id="set-privacy" className="settings__title"><ShieldCheck aria-hidden="true" />{t('privacy.title')}</h2>
      {consent && <p>{t('privacy.consentLine', { version: consent.version, date: dateOnly(consent.acceptedAt, lng) })}</p>}
      <div><Button variant="secondary" onClick={() => setSheet('read')}>{t('privacy.review')}</Button></div>
      <p>{t('privacy.retention', { days: T.retention.rawDays })}</p>
      <h3 className="settings__subtitle">{t('privacy.deleteTitle')}</h3>
      {pending ? (
        <Banner variant="info" title={t('privacy.pending')}>{t('privacy.pendingText', { date: dateOnly(pending.requestedAt, lng) })}</Banner>
      ) : (
        <>
          <p className="settings__muted">{t('privacy.deleteText')}</p>
          <div><Button variant="danger" icon={Trash2} onClick={() => { save.clear(); setSheet('delete'); }}>{t('privacy.request')}</Button></div>
        </>
      )}
      <Sheet open={sheet === 'read'} onClose={() => setSheet(null)} title={tc('title')}>
        <div className="consent__doc">
          <p className="consent__meta">{tc('version', { version: consent?.version ?? T.consent.version })}</p>
          {CONSENT_SECTIONS.map(({ id, list, intro, parts }) => (
            <section key={id} className="consent__section" aria-labelledby={`review-${id}`}>
              <h3 className="consent__heading" id={`review-${id}`}>{tc(`sections.${id}.title`)}</h3>
              {intro && <p>{tc(`sections.${id}.${intro}`)}</p>}
              {list ? <ul>{parts.map((p) => <li key={p}>{tc(`sections.${id}.${p}`)}</li>)}</ul> : parts.map((p) => <p key={p}>{tc(`sections.${id}.${p}`)}</p>)}
            </section>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title={t('privacy.requestTitle')}>
        <div className="settings__form">
          <p>{t('privacy.requestText')}</p>
          {save.formError && <Banner variant="alert">{t(save.formError === 'offline' ? 'unit.needsConnection' : 'errors.generic')}</Banner>}
          <div className="settings__actions">
            <Button variant="danger" onClick={request} disabled={save.busy}>{t('privacy.confirm')}</Button>
            <Button variant="ghost" onClick={() => setSheet(null)}>{t('cancel')}</Button>
          </div>
        </div>
      </Sheet>
    </Card>
  );
}
