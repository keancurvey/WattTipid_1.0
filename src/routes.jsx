import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import { NAV } from './components/layout/navConfig.js';
import { guardRedirect, landingPath } from './lib/permissions.js';
import Consent from './features/auth/Consent.jsx';
import ForgotPassword from './features/auth/ForgotPassword.jsx';
import SignIn from './features/auth/SignIn.jsx';
import SignUp from './features/auth/SignUp.jsx';
import { useVisitor } from './features/auth/useVisitor.js';
import AlertDetail from './features/alerts/AlertDetail.jsx';
import AlertsList from './features/alerts/AlertsList.jsx';
import Home from './features/home/Home.jsx';
import Notifications from './features/notifications/Notifications.jsx';
import Pairing from './features/setup/Pairing.jsx';
import Setup from './features/setup/Setup.jsx';
import Bill from './features/usage/Bill.jsx';
import Reports from './features/usage/Reports.jsx';
import Trends from './features/usage/Trends.jsx';
import Usage from './features/usage/Usage.jsx';
import Savings from './features/savings/Savings.jsx';
import AdminSettings from './features/admin/AdminSettings.jsx';
import EstablishmentDetail, { DetailAlerts, DetailLive, DetailSavings, DetailUsage } from './features/admin/EstablishmentDetail.jsx';
import Establishments from './features/admin/Establishments.jsx';
import EventLabels from './features/admin/EventLabels.jsx';
import Models from './features/admin/Models.jsx';
import Overview from './features/admin/Overview.jsx';
import Settings from './features/settings/Settings.jsx';

const OWNER_SCREENS = { home: <Home />, alerts: <AlertsList />, savings: <Savings />, settings: <Settings /> };
const ADMIN_SCREENS = { overview: <Overview />, 'event-labels': <EventLabels />, models: <Models />, settings: <AdminSettings /> };

// Usage has one route for each view (Trends, Bill, Reports) so that a notification can open the right one.
const usageRoute = (
  <Route key="usage" path="usage" element={<Usage />}>
    <Route path="trends" element={<Trends />} />
    <Route path="bill" element={<Bill />} />
    <Route path="reports" element={<Reports />} />
  </Route>
);

// The tabs of each role (components/layout/navConfig.js). Usage has its own nested routes; the admin's Establishments tab has the list
// and one establishment's page (Live, Usage, Alerts, Savings) with a deep link.
function roleRoutes(role) {
  return (
    <Route path={`/${role}`} element={<AppShell role={role} />}>
      <Route index element={<Navigate to={NAV[role][0].path} replace />} />
      {NAV[role].map(({ path }) => {
        if (role === 'owner' && path === 'usage') return usageRoute;
        if (role === 'admin' && path === 'establishments') return null;
        return <Route key={path} path={path} element={role === 'owner' ? OWNER_SCREENS[path] : ADMIN_SCREENS[path]} />;
      })}
      {role === 'owner' && <Route path="alerts/:id" element={<AlertDetail />} />}
      {role === 'owner' && <Route path="notifications" element={<Notifications />} />}
      {role === 'admin' && (
        <>
          <Route path="establishments" element={<Establishments />} />
          <Route path="establishments/:estId" element={<EstablishmentDetail />}>
            <Route index element={<DetailLive />} />
            <Route path="usage" element={<DetailUsage />}>
              <Route path="trends" element={<Trends />} />
              <Route path="bill" element={<Bill />} />
            </Route>
            <Route path="alerts" element={<DetailAlerts />} />
            <Route path="alerts/:id" element={<AlertDetail />} />
            <Route path="savings" element={<DetailSavings />} />
          </Route>
        </>
      )}
    </Route>
  );
}

// Route guards (spec D1). Every visitor is in one area and may only open that area's routes (lib/permissions.js): signed out
// sees sign in, sign up and forgot password; an owner sees consent until it is accepted, then setup until it is finished, then the
// owner app; the admin sees the admin app. Anything else is sent to the visitor's own landing screen.
export default function AppRoutes() {
  const { pathname } = useLocation();
  const visitor = useVisitor();
  const redirect = guardRedirect(pathname, visitor);
  if (redirect) return <Navigate to={redirect} replace />;
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/forgot" element={<ForgotPassword />} />
      <Route path="/consent" element={<Consent />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/pairing" element={<Pairing />} />
      {roleRoutes('owner')}
      {roleRoutes('admin')}
      <Route path="*" element={<Navigate to={landingPath(visitor)} replace />} />
    </Routes>
  );
}
