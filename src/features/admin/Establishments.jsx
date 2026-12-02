import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Field from '../../components/ui/Field.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad } from '../usage/useLoad.js';
import { QualityMeter } from './Overview.jsx';
import './admin.css';

// Admin → Establishments (D12, D1): every pilot establishment in a searchable list; a table from 1024 px and cards on phones.
export default function Establishments() {
  const { t } = useTranslation('admin');
  const store = useStore();
  const [query, setQuery] = useState('');
  const trigger = useSelector((s) => JSON.stringify([s.devices.map((d) => [d.id, d.lastSeen, d.wifi]), s.alerts.map((a) => a.status), s.deletionRequests.length, s.establishments.length, s.prefs.connection, s.meta.seededAt]));
  const { data, error, retry } = useLoad(() => store.actions.establishments_list(), { scope: 'establishments', trigger });
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!data) return [];
    return data.filter((r) => !q || [r.name, r.ownerName, r.deviceId ?? '', t(`setup:types.${r.businessType}`)].some((x) => x.toLowerCase().includes(q)));
  }, [data, query, t]);

  return (
    <Page title={t('common:nav.admin.establishments')}>
      <div className="admin">
        <Card className="admin__block">
          <Field label={t('establishments.search')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} hint={t('establishments.searchHint')} autoComplete="off" />
        </Card>
        {error && !data ? (
          <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('establishments.error')}</Banner>
        ) : !data ? (
          <Card aria-busy="true"><Skeleton lines={4} /></Card>
        ) : rows.length === 0 ? (
          <Card><EmptyState art="plug" title={t('establishments.noneTitle')} text={t('establishments.noneText')} /></Card>
        ) : (
          <>
            <p className="admin__muted" role="status"><Search aria-hidden="true" className="admin__inline-icon" /> {t('establishments.count', { count: rows.length })}</p>
            <List rows={rows} />
          </>
        )}
      </div>
    </Page>
  );
}

function Flags({ r }) {
  const { t } = useTranslation('admin');
  return (
    <span className="admin__chips">
      {r.learning.learning && <Badge variant="learning" />}
      {r.deletionRequested && <Badge variant="attention">{t('establishments.deletion')}</Badge>}
    </span>
  );
}
const Unit = ({ r }) => {
  const { t } = useTranslation('admin');
  return r.unit ? <Badge variant={r.unit.online ? 'online' : 'offline'} /> : <span>{t('establishments.noUnit')}</span>;
};

function List({ rows }) {
  const { t } = useTranslation('admin');
  return (
    <>
      <div className="admin__table-wrap">
        <table className="admin__table">
          <thead>
            <tr>
              <th scope="col">{t('establishments.name')}</th><th scope="col">{t('establishments.type')}</th><th scope="col">{t('establishments.owner')}</th>
              <th scope="col">{t('establishments.unit')}</th><th scope="col">{t('establishments.status')}</th><th scope="col">{t('establishments.quality')}</th><th scope="col">{t('establishments.flags')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row"><Link to={`/admin/establishments/${r.id}`}>{r.name}</Link></th>
                <td>{t(`setup:types.${r.businessType}`)}</td><td>{r.ownerName}</td><td><Unit r={r} /></td>
                <td><Badge variant={r.status}>{t(`common:status.${r.status}`)}</Badge></td><td><QualityMeter quality={r.quality} /></td><td><Flags r={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="admin__cards">
        {rows.map((r) => (
          <li key={r.id}>
            <Card as={Link} to={`/admin/establishments/${r.id}`} interactive className="admin__card">
              <p className="admin__card-title">{r.name}</p>
              <p className="admin__muted">{t(`setup:types.${r.businessType}`)} · {r.ownerName}</p>
              <span className="admin__chips"><Unit r={r} /><Badge variant={r.status}>{t(`common:status.${r.status}`)}</Badge><Flags r={r} /></span>
              <QualityMeter quality={r.quality} />
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
