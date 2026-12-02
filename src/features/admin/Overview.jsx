import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { LOSS_TYPES } from '../../lib/classify.js';
import { dateTime, percent } from '../../lib/format.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad } from '../usage/useLoad.js';
import ExportSheet from './ExportSheet.jsx';
import './admin.css';

const WIFI = { good: 'normal', weak: 'attention', lost: 'alert' };
const SD = { ok: 'normal', missing: 'alert', full: 'attention' };
// Each Badge variant carries its own icon (normal, attention, alert), so the band is never shown by colour alone.
const BAND = { good: 'normal', fair: 'attention', poor: 'alert' };

// The data quality of a unit: a bar, the percentage and a text band with an icon (never colour alone).
export function QualityMeter({ quality }) {
  const { t, i18n } = useTranslation('admin');
  if (!quality) return <span>—</span>;
  return (
    <span className="quality">
      <span className="quality__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(quality.pct)} aria-label={t('quality.label', { pct: percent(quality.pct / 100, i18n.language) })}>
        <span className={`quality__fill quality__fill--${quality.band}`} style={{ width: `${quality.pct}%` }} />
      </span>
      <span className="quality__pct">{percent(quality.pct / 100, i18n.language)}</span>
      <Badge variant={BAND[quality.band]}>{t(`quality.${quality.band}`)}</Badge>
    </span>
  );
}

// Admin Overview (D12): tiles, alerts by type, device health and data quality per unit, and the dataset export.
export default function Overview() {
  const { t, i18n } = useTranslation('admin');
  const lng = i18n.language;
  const store = useStore();
  const [exporting, setExporting] = useState(false);
  const trigger = useSelector((s) => JSON.stringify([s.devices.map((d) => [d.id, d.lastSeen, d.wifi, d.sd]), s.gaps.length, s.alerts.length, s.labels.length, s.feedback.length, s.prefs.connection, s.meta.seededAt]));
  const { data, error, retry } = useLoad(() => store.actions.admin_overview(), { scope: 'overview', trigger });

  return (
    <Page title={t('common:nav.admin.overview')}>
      {error && !data ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('overview.error')}</Banner>
      ) : !data ? (
        <div className="admin" aria-busy="true"><Card><Skeleton lines={3} /></Card><Card><Skeleton variant="block" /></Card></div>
      ) : (
        <div className="admin">
          <div className="admin__actions"><Button icon={Download} onClick={() => setExporting(true)}>{t('export.open')}</Button></div>
          <div className="admin__tiles">
            <Card><Reading label={t('overview.paired')} value={String(data.paired)} /></Card>
            <Card><Reading label={t('overview.online')} value={`${data.online} / ${data.paired}`} /></Card>
            <Card><Reading label={t('overview.alerts7d')} value={String(data.alerts7d)} /></Card>
            <Card><Reading label={t('overview.falseShare')} value={percent(data.falseAlarmShare, lng)} /></Card>
          </div>
          <Card className="admin__block" aria-labelledby="ov-types">
            <h2 id="ov-types" className="admin__title">{t('overview.byType')}</h2>
            <TypeBars counts={data.alertsByType} />
          </Card>
          <Card className="admin__block" aria-labelledby="ov-health">
            <h2 id="ov-health" className="admin__title">{t('overview.health')}</h2>
            <HealthList devices={data.devices} lng={lng} />
          </Card>
          <Card className="admin__block" aria-labelledby="ov-quality">
            <h2 id="ov-quality" className="admin__title">{t('overview.quality')}</h2>
            <p className="admin__muted">{t('overview.qualityNote', { good: T.dataQuality.goodPct, fair: T.dataQuality.fairPct })}</p>
            <ul className="admin__quality">
              {[...data.devices].sort((a, b) => (a.quality?.pct ?? 100) - (b.quality?.pct ?? 100)).map((d) => (
                <li key={d.deviceId}><span className="admin__quality-name">{d.name}<span className="admin__muted"> · {d.deviceId}</span></span><QualityMeter quality={d.quality} /></li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      <ExportSheet open={exporting} onClose={() => setExporting(false)} />
    </Page>
  );
}

function TypeBars({ counts }) {
  const { t } = useTranslation('admin');
  const top = Math.max(1, ...LOSS_TYPES.map((k) => counts[k] ?? 0));
  const total = LOSS_TYPES.reduce((s, k) => s + (counts[k] ?? 0), 0);
  return (
    <div>
      <ul className="admin__bars" aria-label={t('overview.byTypeSummary', { total })}>
        {LOSS_TYPES.map((k) => (
          <li key={k}>
            <span className="admin__bar-label">{t(`alerts:type.${k}`)}</span>
            <span className="admin__bar-track" aria-hidden="true"><span className="admin__bar-fill" style={{ width: `${((counts[k] ?? 0) / top) * 100}%` }} /></span>
            <span className="admin__bar-count">{counts[k] ?? 0}</span>
          </li>
        ))}
      </ul>
      <p className="admin__muted">{t('overview.byTypeSummary', { total })}</p>
    </div>
  );
}

// A table from 1024 px and one card for each unit on phones (CSS shows one of the two).
function HealthList({ devices, lng }) {
  const { t } = useTranslation('admin');
  const cell = (d) => ({
    state: <Badge variant={d.online ? 'online' : 'offline'} />,
    seen: dateTime(d.lastSeen, lng),
    wifi: <Badge variant={WIFI[d.wifi]}>{t(`common:flags.wifi.${d.wifi}`)}</Badge>,
    sd: <Badge variant={SD[d.sd]}>{t(`common:flags.sd.${d.sd}`)}</Badge>,
  });
  return (
    <>
      <div className="admin__table-wrap">
        <table className="admin__table">
          <thead>
            <tr>
              <th scope="col">{t('health.unit')}</th><th scope="col">{t('health.establishment')}</th><th scope="col">{t('health.state')}</th>
              <th scope="col">{t('health.lastSeen')}</th><th scope="col">{t('health.wifi')}</th><th scope="col">{t('health.sd')}</th><th scope="col">{t('health.gaps')}</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => { const c = cell(d); return (
              <tr key={d.deviceId}><th scope="row">{d.deviceId}</th><td>{d.name}</td><td>{c.state}</td><td>{c.seen}</td><td>{c.wifi}</td><td>{c.sd}</td><td>{d.gaps}</td></tr>
            ); })}
          </tbody>
        </table>
      </div>
      <ul className="admin__cards">
        {devices.map((d) => { const c = cell(d); return (
          <li key={d.deviceId} className="admin__card">
            <p className="admin__card-title">{d.name}<span className="admin__muted"> · {d.deviceId}</span></p>
            <dl className="admin__facts">
              <div><dt>{t('health.state')}</dt><dd>{c.state}</dd></div>
              <div><dt>{t('health.lastSeen')}</dt><dd>{c.seen}</dd></div>
              <div><dt>{t('health.wifi')}</dt><dd>{c.wifi}</dd></div>
              <div><dt>{t('health.sd')}</dt><dd>{c.sd}</dd></div>
              <div><dt>{t('health.gaps')}</dt><dd>{d.gaps}</dd></div>
            </dl>
          </li>
        ); })}
      </ul>
    </>
  );
}
