import { useEffect } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plug } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { adminView, ViewProvider } from '../../lib/viewPaths.jsx';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { AlertsListView } from '../alerts/AlertsList.jsx';
import { HomeLive } from '../home/Home.jsx';
import { SavingsView } from '../savings/Savings.jsx';
import './admin.css';

const SECTIONS = ['live', 'usage', 'alerts', 'savings'];

// One establishment as the admin sees it (D12, D1; assumption 5: read-only). The owner's own screens are reused under a
// "Viewing {name}" header, with their edit controls and owner-only links switched off by the view context. Deep link:
// /admin/establishments/:id.
export default function EstablishmentDetail() {
  const { estId } = useParams(); // not `id`: the alert route inside has its own :id
  const { t } = useTranslation('admin');
  const store = useStore();
  const { pathname, search } = useLocation();
  const est = useSelector((s) => s.establishments.find((e) => e.id === estId) ?? null);
  // The gear then acts on this establishment (its scenarios and unit actions).
  useEffect(() => { if (est) store.setFocus(est.id); }, [store, est?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!est) {
    return (
      <Page title={t('common:nav.admin.establishments')}>
        <Card><EmptyState art="plug" title={t('detail.notFoundTitle')} text={t('detail.notFoundText')} action={<Link className="btn btn--primary" to="/admin/establishments"><span>{t('detail.back')}</span></Link>} /></Card>
      </Page>
    );
  }
  const base = `/admin/establishments/${est.id}`;
  const section = SECTIONS.find((s) => pathname === `${base}/${s}` || pathname.startsWith(`${base}/${s}/`)) ?? 'live';
  return (
    <ViewProvider value={adminView(est.id)}>
      <Page title={t('detail.viewing', { name: est.name })}>
        <Link to="/admin/establishments" className="alert-detail__back"><ArrowLeft aria-hidden="true" />{t('detail.back')}</Link>
        <p className="admin__muted">{t('detail.readOnly')}</p>
        <nav className="admin__subnav" aria-label={t('detail.sections')}>
          {SECTIONS.map((s) => (
            <NavLink key={s} to={s === 'live' ? base : `${base}/${s}`} end={s === 'live'} className={`admin__subnav-link${section === s ? ' is-active' : ''}`} aria-current={section === s ? 'page' : undefined}>
              {t(`detail.tabs.${s}`)}
            </NavLink>
          ))}
        </nav>
        {est.deviceId || est.unitRemovedAt || section === 'alerts' ? <Outlet context={{ est, search }} /> : (
          <Card><EmptyState art="plug" title={t('detail.noUnitTitle')} text={t('detail.noUnitText')} action={<span className="admin__muted"><Plug aria-hidden="true" className="admin__inline-icon" /> {t('detail.noUnitNote')}</span>} /></Card>
        )}
      </Page>
    </ViewProvider>
  );
}

export function DetailLive() { const { est } = useOutletContext(); return <HomeLive est={est} />; }
export function DetailAlerts() { const { est } = useOutletContext(); return <AlertsListView estId={est.id} />; }
export function DetailSavings() { const { est } = useOutletContext(); return <SavingsView est={est} alertBase={`/admin/establishments/${est.id}/alerts`} />; }

// Usage: Trends and Bill (Reports are the owner's own printable summary and export).
const USAGE_VIEWS = ['trends', 'bill'];
export function DetailUsage() {
  const { est, search } = useOutletContext();
  const { t } = useTranslation('usage');
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const base = `/admin/establishments/${est.id}/usage`;
  const view = USAGE_VIEWS.find((v) => pathname.endsWith(`/${v}`));
  if (!view) return <Navigate to={`${base}/trends`} replace />;
  return (
    <div className="usage">
      <Segmented className="usage__views" label={t('views.label')} value={view} onChange={(v) => navigate(`${base}/${v}`)} options={USAGE_VIEWS.map((v) => ({ value: v, label: t(`views.${v}`) }))} />
      <Outlet context={{ est, search }} />
    </div>
  );
}
