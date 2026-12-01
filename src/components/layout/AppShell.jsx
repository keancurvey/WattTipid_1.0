import { Outlet } from 'react-router-dom';
import { NAV } from './navConfig.js';
import SideNav from './SideNav.jsx';
import TopBar from './TopBar.jsx';
import OfflineBanner from './OfflineBanner.jsx';
import BottomTabs from './BottomTabs.jsx';
import BannerLayer from '../alerts/BannerLayer.jsx';
import { useSelector } from '../../store/StoreProvider.jsx';
import { unreadCount } from '../../store/selectors.js';

export default function AppShell({ role }) {
  const items = NAV[role];
  const establishmentName = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId)?.name);
  const unread = useSelector((s) => (s.session ? unreadCount(s) : 0));
  return (
    <div className="shell" data-role={role}>
      <SideNav role={role} items={items} />
      <div className="shell__main">
        <TopBar
          role={role}
          establishmentName={role === 'owner' ? establishmentName : undefined}
          unreadCount={role === 'owner' ? unread : 0}
        />
        <main className="shell__content">
          <div className="shell__inner">
            <OfflineBanner />
            <Outlet />
          </div>
        </main>
      </div>
      {role === 'owner' && <BannerLayer />}
      <BottomTabs role={role} items={items} />
    </div>
  );
}
