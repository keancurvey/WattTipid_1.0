import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import { NAV } from './components/layout/navConfig.js';
import { guardRedirect, landingPath } from './lib/permissions.js';
import Consent from './features/auth/Consent.jsx';
import ForgotPassword from './features/auth/ForgotPassword.jsx';
import SignIn from './features/auth/SignIn.jsx';
import SignUp from './features/auth/SignUp.jsx';
import { useVisitor } from './features/auth/useVisitor.js';
import TempPage from './features/temp/TempPage.jsx';
import TempSettings from './features/temp/TempSettings.jsx';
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

function screenFor(role, path, labelKey, art) {
  if (role === 'owner' && path === 'home') return <Home />;
  if (role === 'owner' && path === 'alerts') return <AlertsList />;
  return path === 'settings' ? <TempSettings labelKey={labelKey} /> : <TempPage labelKey={labelKey} art={art} />;
}

// Usage has one route for each view (Trends, Bill, Reports) so that a notification can open the right one.
const usageRoute = (
  <Route key="usage" path="usage" element={<Usage />}>
    <Route path="trends" element={<Trends />} />
    <Route path="bill" element={<Bill />} />
    <Route path="reports" element={<Reports />} />
  </Route>
);

// TEMP: each tab shows TempPage until the prompt that builds it (PLAN.md Section 8) replaces its route. Settings shows TempSettings.
function roleRoutes(role) {
  return (
    <Route path={`/${role}`} element={<AppShell role={role} />}>
      <Route index element={<Navigate to={NAV[role][0].path} replace />} />
      {NAV[role].map(({ path, labelKey, art }) => (role === 'owner' && path === 'usage' ? usageRoute : (
        <Route
          key={path}
          path={path}
          element={screenFor(role, path, labelKey, art)}
        />
      )))}
      {role === 'owner' && <Route path="alerts/:id" element={<AlertDetail />} />}
      {role === 'owner' && <Route path="notifications" element={<Notifications />} />}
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
