import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LogoTile from '../ui/LogoTile.jsx';

// Desktop navigation (from 1024 px): deep blue, logo in a white tile.
export default function SideNav({ role, items }) {
  const { t } = useTranslation();
  return (
    <aside className="sidenav">
      <div className="sidenav__brand">
        <LogoTile size="md" />
        <span className="sidenav__name">{t('app.name')}</span>
      </div>
      <nav aria-label={t('nav.menu')}>
        <ul className="sidenav__list">
          {items.map(({ path, labelKey, Icon }) => (
            <li key={path}>
              <NavLink to={`/${role}/${path}`} className="sidenav__link">
                <Icon aria-hidden="true" />
                <span>{t(labelKey)}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
