import { Outlet } from 'react-router-dom';
import { NAV } from './navConfig.js';
import SideNav from './SideNav.jsx';
import TopBar from './TopBar.jsx';
import BottomTabs from './BottomTabs.jsx';

// TEMP: until the store exists (Prompt 2) and the signed-in owner is known (Prompt 3), the owner top bar shows this name.
const TEMP_ESTABLISHMENT_NAME = 'Kainan ni Marites';
// TEMP: the bell count stays 0 until notifications exist (Prompt 5).
const TEMP_UNREAD_COUNT = 0;

export default function AppShell({ role }) {
  const items = NAV[role];
  return (
    <div className="shell" data-role={role}>
      <SideNav role={role} items={items} />
      <div className="shell__main">
        <TopBar
          role={role}
          establishmentName={role === 'owner' ? TEMP_ESTABLISHMENT_NAME : undefined}
          unreadCount={role === 'owner' ? TEMP_UNREAD_COUNT : 0}
        />
        <main className="shell__content">
          <div className="shell__inner">
            <Outlet />
          </div>
        </main>
      </div>
      <BottomTabs role={role} items={items} />
    </div>
  );
}
