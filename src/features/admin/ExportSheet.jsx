import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import DateRange from '../../components/ui/DateRange.jsx';
import Sheet from '../../components/ui/Sheet.jsx';
import Toggle from '../../components/ui/Toggle.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { alertText } from '../../lib/alertText.js';
import { datasetAlertsCsv, datasetReadingsCsv, exportFileName, feedbackCsv, labelsCsv, modelRunsCsv } from '../../lib/csv.js';
import { downloadText } from '../../lib/download.js';
import { dateOnly } from '../../lib/format.js';
import { DAY, dateKey, dayStart } from '../../lib/time.js';
import { checkRange, rangeKeys } from '../../lib/usage.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';

const KINDS = ['readings', 'alerts', 'feedback', 'labels', 'model_runs'];

// Export dataset (spec D12): choose establishments and a date range, then download one CSV file for each kind of data chosen.
// Times are Asia/Manila. The 1-minute readings of many establishments are many rows, so their range is shorter (config admin).
export default function ExportSheet({ open, onClose }) {
  const { t, i18n } = useTranslation('admin');
  const lng = i18n.language;
  const store = useStore();
  const toast = useToast();
  const establishments = useSelector((s) => s.establishments);
  const current = useSelector((s) => s.ai.currentModelVersion);
  const [picked, setPicked] = useState(() => new Set(establishments.map((e) => e.id)));
  const [kinds, setKinds] = useState(() => new Set(['readings', 'alerts', 'feedback', 'labels', 'model_runs']));
  const [draft, setDraft] = useState(() => {
    const now = store.dataNow();
    return rangeKeys({ from: dayStart(now) - (T.usage.export.defaultDays - 1) * DAY, to: dayStart(now) + DAY });
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const chosen = establishments.filter((e) => picked.has(e.id));
  const dataStart = Math.min(...(chosen.length ? chosen : establishments).map((e) => e.dataStart));
  const maxDays = kinds.has('readings') ? T.admin.readingsMaxDays : T.admin.exportMaxDays;
  const dataNow = store.dataNow();
  const check = useMemo(() => checkRange(draft, { dataStart, dataNow, maxDays }), [draft, dataStart, dataNow, maxDays]);
  const errorText = (code) => t(`export.errors.${code}`, { date: dateOnly(dataStart, lng), days: maxDays, defaultValue: t('export.errors.invalid') });
  const toggle = (set, setSet) => (id, on) => setSet((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });
  const ready = check.ok && chosen.length > 0 && kinds.size > 0 && !busy;

  const download = async () => {
    if (!ready) return;
    setBusy(true);
    setNotice(null);
    try {
      const { range } = check;
      const estIds = chosen.map((e) => e.id);
      const tEn = i18n.getFixedT('en');
      const files = [];
      for (const kind of KINDS.filter((k) => kinds.has(k))) {
        const rows = await store.actions.export({ kind: kind === 'model_runs' ? 'model_runs' : kind, estIds, from: range.from, to: range.to, resolution: '1min' });
        if (kind === 'readings') files.push(['readings-1min', rows.length && !rows.every((r) => r.missing) ? datasetReadingsCsv(rows) : null]);
        else if (kind === 'alerts') files.push(['alerts', rows.length ? datasetAlertsCsv([...rows].sort((a, b) => a.startTs - b.startTs), (a) => ({ type: tEn(`alerts:type.${a.type}`), explanation: alertText(i18n.t, a, lng).explanation })) : null]);
        else if (kind === 'feedback') files.push(['feedback', rows.length ? feedbackCsv(rows) : null]);
        else if (kind === 'labels') files.push(['labels', rows.length ? labelsCsv(rows) : null]);
        else files.push(['model-runs', modelRunsCsv(rows, current)]);
      }
      const made = files.filter(([, text]) => text);
      if (!made.length) { setNotice('empty'); return; }
      for (const [name, text] of made) downloadText(exportFileName(name, draft.fromKey, draft.toKey), text);
      toast.show(t('export.done', { count: made.length }), 'normal');
      if (made.length < files.length) setNotice('someEmpty');
      else onClose();
    } catch {
      toast.show(t('export.error'), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('export.title')}>
      <div className="admin__form">
        <fieldset className="admin__fieldset">
          <legend>{t('export.establishments')}</legend>
          <div className="admin__checks">
            {establishments.map((e) => <Toggle key={e.id} label={e.name} checked={picked.has(e.id)} onChange={(on) => toggle(picked, setPicked)(e.id, on)} />)}
          </div>
          {chosen.length === 0 && <p className="field__error" role="alert"><span>{t('export.noneChosen')}</span></p>}
        </fieldset>
        <fieldset className="admin__fieldset">
          <legend>{t('export.files')}</legend>
          <div className="admin__checks">
            {KINDS.map((k) => <Toggle key={k} label={t(`export.kinds.${k}`)} checked={kinds.has(k)} onChange={(on) => toggle(kinds, setKinds)(k, on)} />)}
          </div>
          {kinds.size === 0 && <p className="field__error" role="alert"><span>{t('export.noKind')}</span></p>}
        </fieldset>
        <DateRange
          idPrefix="dataset" legend={t('export.range')} fromLabel={t('export.from')} toLabel={t('export.to')} fromKey={draft.fromKey} toKey={draft.toKey}
          onChange={(keys) => { setDraft(keys); setNotice(null); }} errors={check.errors} errorText={errorText} min={dateKey(dataStart)} max={dateKey(dataNow)}
        />
        <p className="admin__muted">{t('export.maxDays', { days: maxDays })}</p>
        {notice && <Banner variant="info">{t(`export.${notice}`)}</Banner>}
        <div className="admin__actions">
          <Button icon={Download} onClick={download} disabled={!ready} aria-busy={busy || undefined}>{busy ? t('export.preparing') : t('export.download')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('export.close')}</Button>
        </div>
        <p className="admin__muted">{t('export.timesNote')}</p>
      </div>
    </Sheet>
  );
}
