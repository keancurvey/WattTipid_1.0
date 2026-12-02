import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, RefreshCw } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Sheet from '../../components/ui/Sheet.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { dateOnly, kwh as fmtKwh } from '../../lib/format.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad } from '../usage/useLoad.js';
import './admin.css';

const two = (n, lng) => fmtKwh(n, 2, lng);

// Admin → Models (A9, A11, D12): the versions with their metrics, the current one marked, Retrain now (appends a new version and keeps
// the previous one) and Roll back to the previous version in one step with confirmation. The metrics are seeded values until real
// results replace them.
export default function Models() {
  const { t, i18n } = useTranslation('admin');
  const lng = i18n.language;
  const store = useStore();
  const toast = useToast();
  const trigger = useSelector((s) => JSON.stringify([s.modelRuns.map((r) => r.version), s.ai.currentModelVersion, s.labels.length, s.feedback.length, s.meta.seededAt]));
  const { data, error, retry } = useLoad(() => store.actions.models(), { scope: 'models', trigger });
  const [busy, setBusy] = useState(null); // 'retrain' | 'rollback'
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState(false);

  const retrain = async () => {
    if (busy) return;
    setBusy('retrain');
    setFailed(false);
    try {
      const run = await store.actions.model_retrain();
      toast.show(t('models.retrained', { version: run.version }), 'normal');
    } catch { setFailed(true); } finally { setBusy(null); }
  };
  const rollback = async () => {
    if (busy) return;
    setBusy('rollback');
    setFailed(false);
    try {
      const run = await store.actions.model_rollback();
      toast.show(t('models.rolledBack', { version: run.version }), 'normal');
      setConfirm(false);
    } catch { setFailed(true); } finally { setBusy(null); }
  };

  return (
    <Page title={t('common:nav.admin.models')}>
      {error && !data ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('models.error')}</Banner>
      ) : !data ? (
        <div className="admin" aria-busy="true"><Card><Skeleton lines={3} /></Card><Card><Skeleton variant="block" /></Card></div>
      ) : (
        <div className="admin">
          {failed && <Banner variant="alert">{t('models.failed')}</Banner>}
          <Card className="admin__block" aria-labelledby="models-actions">
            <h2 id="models-actions" className="admin__title">{t('models.currentTitle', { version: data.currentVersion })}</h2>
            <p>{t('models.labelsNext', { total: data.labels.total, admin: data.labels.admin, owner: data.labels.owner, staged: data.labels.staged })}</p>
            <div className="admin__actions">
              <Button icon={RefreshCw} onClick={retrain} disabled={Boolean(busy)} aria-busy={busy === 'retrain' || undefined}>{busy === 'retrain' ? t('models.retraining') : t('models.retrain')}</Button>
              <Button icon={RotateCcw} variant="ghost" onClick={() => setConfirm(true)} disabled={Boolean(busy) || !data.previousVersion}>
                {data.previousVersion ? t('models.rollback', { version: data.previousVersion }) : t('models.noPrevious')}
              </Button>
            </div>
            <p className="admin__muted">{t('models.seededNote')}</p>
          </Card>
          <ul className="admin__list">
            {[...data.runs].reverse().map((r) => (
              <li key={r.version}>
                <Card className="admin__block" aria-labelledby={`run-${r.version}`}>
                  <div className="admin__chips">
                    <h2 id={`run-${r.version}`} className="admin__title">{r.version}</h2>
                    {r.version === data.currentVersion && <Badge variant="resolved">{t('models.current')}</Badge>}
                    {r.version === data.previousVersion && <Badge variant="learning">{t('models.previous')}</Badge>}
                  </div>
                  <p className="admin__muted">
                    {t('models.trained', { date: dateOnly(r.trainedAt, lng) })} · {t('models.params', { windows: r.params.windows, limit: r.params.deviationLimit, contamination: r.params.contamination })}
                    {r.labelsUsed != null && ` · ${t('models.labelsUsed', { count: r.labelsUsed })}`}
                  </p>
                  <div className="admin__metrics">
                    <Reading label={t('models.precision')} value={two(r.precision, lng)} />
                    <Reading label={t('models.recall')} value={two(r.recall, lng)} />
                    <Reading label={t('models.f1')} value={two(r.f1, lng)} />
                  </div>
                  <details open={r.version === data.currentVersion}>
                    <summary className="admin__summary">{t('models.perSite')}</summary>
                    <SiteTable run={r} sites={data.sites} lng={lng} />
                  </details>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('models.rollbackTitle')}>
        <div className="admin__form">
          <p>{t('models.rollbackText', { from: data?.currentVersion, to: data?.previousVersion })}</p>
          <div className="admin__actions">
            <Button variant="danger" onClick={rollback} disabled={Boolean(busy)}>{t('models.rollbackConfirm')}</Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>{t('models.cancel')}</Button>
          </div>
        </div>
      </Sheet>
    </Page>
  );
}

function SiteTable({ run, sites, lng }) {
  const { t } = useTranslation('admin');
  return (
    <div className="admin__table-scroll">
      <table className="admin__table">
        <thead>
          <tr>
            <th scope="col">{t('models.site')}</th><th scope="col">{t('models.precision')}</th><th scope="col">{t('models.recall')}</th>
            <th scope="col">{t('models.f1')}</th><th scope="col">{t('models.falseAlarms')}</th>
          </tr>
        </thead>
        <tbody>
          {sites.map((s) => {
            const m = run.sites[s.id];
            return (
              <tr key={s.id}>
                <th scope="row">{s.name}</th>
                {m && !s.learning ? (
                  <><td>{two(m.precision, lng)}</td><td>{two(m.recall, lng)}</td><td>{two(m.f1, lng)}</td><td>{two(m.falseAlarmsPerDay, lng)}</td></>
                ) : (
                  <td colSpan={4}><Badge variant="learning" /></td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
