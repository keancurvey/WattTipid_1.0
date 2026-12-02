import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BellRing } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import AlertCard from '../../components/alerts/AlertCard.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Select from '../../components/ui/Select.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { LOSS_TYPES } from '../../lib/classify.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import '../../components/alerts/alerts.css';

const SEVERITIES = ['high', 'medium', 'low'];
const STATUSES = ['new', 'acknowledged', 'resolved'];

// The Alerts tab (D7): the owner's alerts, newest first, filtered by type, severity and status.
export default function AlertsList() {
  const { t } = useTranslation('alerts');
  const estId = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId)?.id ?? null);
  return <Page title={t('common:nav.owner.alerts')}><AlertsListView estId={estId} /></Page>;
}

// The list and its filters, also used read-only by the admin's establishment page.
export function AlertsListView({ estId }) {
  const { t } = useTranslation('alerts');
  const store = useStore();
  const trigger = useSelector((s) => s.alerts.map((a) => `${a.id}:${a.status}:${a.severity}:${a.updatedAt}:${a.syncState}`).join('|') + s.meta.seededAt);
  const [filters, setFilters] = useState({ type: '', severity: '', status: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const list = await store.actions.alerts({
        estId,
        types: filters.type ? [filters.type] : undefined,
        severities: filters.severity ? [filters.severity] : undefined,
        statuses: filters.status ? [filters.status] : undefined,
      });
      if (id === request.current) { setData({ list, now: store.dataNow() }); setError(false); }
    } catch {
      if (id === request.current) setError(true);
    }
  }, [store, estId, filters]);
  useEffect(() => { load(); }, [load, trigger]);
  useEffect(() => () => { request.current += 1; }, []);

  const anyFilter = Boolean(filters.type || filters.severity || filters.status);
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const all = { value: '', label: t('filters.all') };

  return (
    <>
      <Card className="alerts-filters" aria-label={t('filters.title')}>
        <Select label={t('filters.type')} value={filters.type} onChange={set('type')} options={[all, ...LOSS_TYPES.map((k) => ({ value: k, label: t(`type.${k}`) }))]} />
        <Select label={t('filters.severity')} value={filters.severity} onChange={set('severity')} options={[all, ...SEVERITIES.map((k) => ({ value: k, label: t(`common:status.${k}`) }))]} />
        <Select label={t('filters.status')} value={filters.status} onChange={set('status')} options={[all, ...STATUSES.map((k) => ({ value: k, label: t(`common:status.${k}`) }))]} />
      </Card>
      {error && !data ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={load}>{t('retry')}</Button>}>{t('error')}</Banner>
      ) : !data ? (
        <div className="alerts-list" aria-busy="true"><Card><Skeleton lines={4} /></Card><Card><Skeleton lines={4} /></Card></div>
      ) : data.list.length === 0 ? (
        <Card>
          <EmptyState
            art="bell" title={t(anyFilter ? 'empty.filteredTitle' : 'empty.title')} text={t(anyFilter ? 'empty.filteredText' : 'empty.text')}
            action={anyFilter ? <Button variant="ghost" icon={BellRing} onClick={() => setFilters({ type: '', severity: '', status: '' })}>{t('filters.clear')}</Button> : undefined}
          />
        </Card>
      ) : (
        <>
          <p className="alerts-count" role="status">{t('count', { count: data.list.length })}</p>
          <ul className="alerts-list">
            {data.list.map((a) => <li key={a.id}><AlertCard alert={a} now={data.now} /></li>)}
          </ul>
        </>
      )}
    </>
  );
}
