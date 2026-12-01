import { Outlet } from 'react-router-dom';
import { NAV } from './navConfig.js';
import SideNav from './SideNav.jsx';
import TopBar from './TopBar.jsx';
import OfflineBanner from './OfflineBanner.jsx';
import BottomTabs from './BottomTabs.jsx';
import { useSelector } from '../../store/StoreProvider.jsx';

// TEMP: the bell count stays 0 until notifications exist (Prompt 5).
const TEMP_UNREAD_COUNT = 0;

export default function AppShell({ role }) {
  const items = NAV[role];
  const establishmentName = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId)?.name);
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
            <OfflineBanner />
            <Outlet />
          </div>
        </main>
      </div>
      <BottomTabs role={role} items={items} />
    </div>
  );
}
