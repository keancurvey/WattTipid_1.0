import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Tag } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Field from '../../components/ui/Field.jsx';
import Select from '../../components/ui/Select.jsx';
import Sheet from '../../components/ui/Sheet.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { usePresenterActions } from '../../components/presenter/PresenterContext.jsx';
import { LABEL_FILL } from '../../components/presenter/fillData.js';
import { useTypeFill } from '../../components/presenter/useTypeFill.js';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { alertText } from '../../lib/alertText.js';
import { LOSS_TYPES } from '../../lib/classify.js';
import { dateTime, kwh as fmtKwh, percent } from '../../lib/format.js';
import { parseAmount } from '../../lib/validate.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad } from '../usage/useLoad.js';
import './admin.css';

const SEVERITIES = ['high', 'medium', 'low'];
const LABEL_FILTERS = ['unlabelled', ...T.admin.labelKinds];

// Admin → Event labels (D12, A9): alerts across establishments, unlabelled first, with the owner's feedback beside each. A label
// (True loss, False alarm or Staged event, optionally with a known load) feeds the next retrain shown in Models.
export default function EventLabels() {
  const { t } = useTranslation('admin');
  const store = useStore();
  const establishments = useSelector((s) => s.establishments);
  const trigger = useSelector((s) => JSON.stringify([s.labels.map((l) => [l.id, l.ts]), s.feedback.length, s.alerts.map((a) => [a.id, a.status, a.severity]), s.prefs.connection, s.meta.seededAt]));
  const [filters, setFilters] = useState({ estId: '', type: '', severity: '', label: '' });
  const [target, setTarget] = useState(null);
  const { data, error, retry } = useLoad(() => store.actions.event_labels({ estId: filters.estId || undefined, type: filters.type || undefined, severity: filters.severity || undefined, label: filters.label || undefined }), { scope: JSON.stringify(filters), trigger });
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const all = { value: '', label: t('labels.filters.all') };
  const any = Object.values(filters).some(Boolean);

  return (
    <Page title={t('common:nav.admin.eventLabels')}>
      <div className="admin">
        <Card className="admin__filters" aria-label={t('labels.filters.title')}>
          <Select label={t('labels.filters.establishment')} value={filters.estId} onChange={set('estId')} options={[all, ...establishments.map((e) => ({ value: e.id, label: e.name }))]} />
          <Select label={t('labels.filters.type')} value={filters.type} onChange={set('type')} options={[all, ...LOSS_TYPES.map((k) => ({ value: k, label: t(`alerts:type.${k}`) }))]} />
          <Select label={t('labels.filters.severity')} value={filters.severity} onChange={set('severity')} options={[all, ...SEVERITIES.map((k) => ({ value: k, label: t(`common:status.${k}`) }))]} />
          <Select label={t('labels.filters.label')} value={filters.label} onChange={set('label')} options={[all, ...LABEL_FILTERS.map((k) => ({ value: k, label: t(`labels.kinds.${k}`) }))]} />
        </Card>
        {error && !data ? (
          <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('labels.error')}</Banner>
        ) : !data ? (
          <Card aria-busy="true"><Skeleton lines={4} /></Card>
        ) : data.length === 0 ? (
          <Card>
            <EmptyState art="leaf" title={t(any ? 'labels.filteredTitle' : 'labels.emptyTitle')} text={t(any ? 'labels.filteredText' : 'labels.emptyText')}
              action={any ? <Button variant="ghost" onClick={() => setFilters({ estId: '', type: '', severity: '', label: '' })}>{t('labels.filters.clear')}</Button> : undefined} />
          </Card>
        ) : (
          <>
            <p className="admin__muted" role="status">{t('labels.count', { count: data.length, open: data.filter((r) => !r.label).length })}</p>
            <ul className="admin__list">
              {data.map((r) => <li key={r.alert.id}><Row row={r} onLabel={() => setTarget(r)} /></li>)}
            </ul>
          </>
        )}
        <LabelSheet row={target} onClose={() => setTarget(null)} />
      </div>
    </Page>
  );
}

function Row({ row, onLabel }) {
  const { t, i18n } = useTranslation('admin');
  const lng = i18n.language;
  const { alert, label, feedback, comparison } = row;
  const text = alertText(t, alert, lng);
  return (
    <Card className="admin__block">
      <div className="admin__chips">
        <Badge variant={alert.severity} />
        <Badge variant={alert.status} />
        {label ? <Badge variant="resolved">{t(`labels.kinds.${label.label}`)}</Badge> : <Badge variant="attention">{t('labels.notLabelled')}</Badge>}
      </div>
      <h2 className="admin__card-title">{text.typeName}</h2>
      <p className="admin__muted">{row.establishmentName} · {dateTime(alert.startTs, lng)}{alert.lossKwh > 0 && ` · ${t('labels.loss', { kwh: fmtKwh(alert.lossKwh, 1, lng) })}`}</p>
      <p>{text.explanation}</p>
      <p className="admin__label-note">
        {feedback ? t('labels.ownerFeedback', { label: t(`labels.feedback.${feedback.label}`), note: feedback.note ? ` · ${feedback.note}` : '' }) : t('labels.noFeedback')}
      </p>
      {label && label.lossType !== alert.type && <p className="admin__label-note">{t('labels.lossTypeAs', { type: t(`alerts:type.${label.lossType}`) })}</p>}
      {label?.note && <p className="admin__label-note">{t('labels.noteLine', { note: label.note })}</p>}
      {comparison && (
        <div className="admin__compare" aria-label={t('labels.compare.title')}>
          <p className="admin__card-title">{t('labels.compare.title')}</p>
          <div className="admin__metrics">
            <p>{t('labels.compare.estimated')}<br /><strong>{fmtKwh(comparison.estimatedKwh, 2, lng)} kWh</strong></p>
            <p>{t('labels.compare.measured')}<br /><strong>{fmtKwh(comparison.measuredKwh, 2, lng)} kWh</strong></p>
            <p>{t('labels.compare.difference')}<br /><strong>{comparison.diffKwh >= 0 ? '+' : '−'}{fmtKwh(Math.abs(comparison.diffKwh), 2, lng)} kWh{comparison.pct != null && ` (${comparison.diffKwh >= 0 ? '+' : '−'}${percent(Math.abs(comparison.pct), lng)})`}</strong></p>
          </div>
        </div>
      )}
      <div className="admin__actions">
        <Button icon={Tag} variant={label ? 'ghost' : 'primary'} onClick={onLabel}>{t(label ? 'labels.change' : 'labels.add')}</Button>
        <Button as={Link} variant="ghost" to={`/admin/establishments/${alert.establishmentId}/alerts/${alert.id}`}>{t('labels.view')}</Button>
      </div>
    </Card>
  );
}

function LabelSheet({ row, onClose }) {
  const { t } = useTranslation('admin');
  return (
    <Sheet open={Boolean(row)} onClose={onClose} title={t('labels.sheet.title')}>
      {row && <LabelForm key={row.alert.id} row={row} onClose={onClose} />}
    </Sheet>
  );
}

function LabelForm({ row, onClose }) {
  const { t, i18n } = useTranslation('admin');
  const lng = i18n.language;
  const store = useStore();
  const toast = useToast();
  const { alert, label: existing } = row;
  const [form, setForm] = useState({ label: existing?.label ?? '', lossType: existing?.lossType ?? alert.type, knownLoadW: existing?.knownLoadW != null ? String(existing.knownLoadW) : '', note: existing?.note ?? '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(false);
  const [busy, setBusy] = useState(false);
  const typeFill = useTypeFill();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fill = (kind) => () => {
    const extra = LABEL_FILL[kind];
    setErrors({});
    typeFill([
      { value: kind, set: (v) => setForm((f) => ({ ...f, label: v })), instant: true },
      ...(extra.knownLoadW ? [{ value: extra.knownLoadW, set: (v) => setForm((f) => ({ ...f, knownLoadW: v })) }, { value: extra.note, set: (v) => setForm((f) => ({ ...f, note: v })) }] : [{ value: '', set: (v) => setForm((f) => ({ ...f, knownLoadW: v })), instant: true }]),
    ]);
  };
  usePresenterActions('label-sheet', T.admin.labelKinds.map((k) => ({ id: `fill-${k}`, section: 'fill', label: t(`presenter:fill.label.${k}`), onSelect: fill(k) })));

  const message = (field, code) => t(`labels.errors.${code}`, { defaultValue: t('labels.errors.required'), max: T.admin.knownLoadMaxW });
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setFormError(false);
    try {
      const known = form.label === 'staged_event' ? parseAmount(form.knownLoadW) : null;
      await store.actions.label_put(alert.id, { label: form.label, lossType: form.lossType, knownLoadW: known, note: form.note });
      toast.show(t('labels.sheet.saved'), 'normal');
      onClose();
    } catch (err) {
      if (err.details?.fields) setErrors(Object.fromEntries(Object.entries(err.details.fields).map(([f, c]) => [f, message(f, c)])));
      else setFormError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="admin__form" onSubmit={submit} noValidate>
      <p className="admin__muted">{alertText(t, alert, lng).typeName} · {row.establishmentName} · {dateTime(alert.startTs, lng)}</p>
      {formError && <Banner variant="alert">{t('labels.sheet.error')}</Banner>}
      <Select
        label={t('labels.sheet.label')} value={form.label} onChange={set('label')} error={errors.label}
        options={[{ value: '', label: t('labels.sheet.choose') }, ...T.admin.labelKinds.map((k) => ({ value: k, label: t(`labels.kinds.${k}`) }))]}
      />
      <Select label={t('labels.sheet.lossType')} value={form.lossType} onChange={set('lossType')} error={errors.lossType} options={LOSS_TYPES.map((k) => ({ value: k, label: t(`alerts:type.${k}`) }))} />
      {form.label === 'staged_event' && (
        <Field label={t('labels.sheet.knownLoad')} hint={t('labels.sheet.knownLoadHint')} inputMode="decimal" autoComplete="off" value={form.knownLoadW} onChange={set('knownLoadW')} error={errors.knownLoadW} />
      )}
      <Field label={t('labels.sheet.note')} value={form.note} onChange={set('note')} error={errors.note} maxLength={T.settings.noteMaxChars} />
      <div className="admin__actions">
        <Button type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? t('labels.sheet.saving') : t('labels.sheet.save')}</Button>
        <Button variant="ghost" onClick={onClose}>{t('labels.sheet.cancel')}</Button>
      </div>
    </form>
  );
}
