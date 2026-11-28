import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/layout/AppShell.jsx';
import { NAV } from './components/layout/navConfig.js';
import TempPage from './features/temp/TempPage.jsx';
import TempSignIn from './features/temp/TempSignIn.jsx';

// TEMP: no route guards until Prompt 3. Each role is reached at #/owner/home and #/admin/overview.
function roleRoutes(role) {
  return (
    <Route path={`/${role}`} element={<AppShell role={role} />}>
      <Route index element={<Navigate to={NAV[role][0].path} replace />} />
      {NAV[role].map(({ path, labelKey, art }) => (
        <Route key={path} path={path} element={<TempPage labelKey={labelKey} art={art} />} />
      ))}
    </Route>
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/signin" replace />} />
      <Route path="/signin" element={<TempSignIn />} />
      {roleRoutes('owner')}
      {roleRoutes('admin')}
      <Route path="*" element={<Navigate to="/signin" replace />} />
    </Routes>
  );
}
