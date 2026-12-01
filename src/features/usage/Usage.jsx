import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plug } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { useSelector } from '../../store/StoreProvider.jsx';
import './usage.css';

const VIEWS = ['trends', 'bill', 'reports'];

// The Usage tab (D5, D6, D11): Trends, Bill and Reports, one route each so a notification can open the right one.
export default function Usage() {
  const { t } = useTranslation('usage');
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const est = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId) ?? null);
  if (!est) return null;
  const view = VIEWS.find((v) => pathname.endsWith(`/${v}`));
  if (!view) return <Navigate to={`/owner/usage/${VIEWS[0]}`} replace />;

  return (
    <Page title={t('common:nav.owner.usage')}>
      <div className="usage no-print">
        <Segmented
          className="usage__views" label={t('views.label')} value={view}
          onChange={(v) => navigate(`/owner/usage/${v}`)}
          options={VIEWS.map((v) => ({ value: v, label: t(`views.${v}`) }))}
        />
      </div>
      {est.deviceId ? <Outlet context={{ est, search }} /> : (
        <Card>
          <EmptyState
            art="plug" title={t('noUnit.title')} text={t('noUnit.text')}
            action={<Button as={Link} to="/pairing" icon={Plug}>{t('noUnit.action')}</Button>}
          />
        </Card>
      )}
    </Page>
  );
}
