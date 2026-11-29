import { Outlet } from 'react-router-dom';
import { NAV } from './navConfig.js';
import SideNav from './SideNav.jsx';
import TopBar from './TopBar.jsx';
import BottomTabs from './BottomTabs.jsx';
import { useSelector } from '../../store/StoreProvider.jsx';

// TEMP: the bell count stays 0 until notifications exist (Prompt 5).
const TEMP_UNREAD_COUNT = 0;

export default function AppShell({ role }) {
  const items = NAV[role];
  // TEMP: until the signed-in owner is known (Prompt 3), the owner top bar shows the establishment the presenter panel acts on
  // (Kainan ni Marites unless changed). Prompt 3 reads the signed-in owner's own establishment instead.
  const establishmentName = useSelector((s) => s.establishments.find((e) => e.id === s.prefs.focusEstablishmentId)?.name);
  return (
    <div className="shell" data-role={role}>
      <SideNav role={role} items={items} />
      <div className="shell__main">
        <TopBar
          role={role}
          establishmentName={role === 'owner' ? establishmentName : undefined}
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
