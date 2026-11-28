import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Phone navigation (under 1024 px). Labels may wrap to two lines so five tabs fit at 360 px.
export default function BottomTabs({ role, items }) {
  const { t } = useTranslation();
  return (
    <nav className="tabbar" aria-label={t('nav.tabs')}>
      <ul className="tabbar__list">
        {items.map(({ path, labelKey, Icon }) => (
          <li key={path} className="tabbar__item">
            <NavLink to={`/${role}/${path}`} className="tabbar__link">
              <span className="tabbar__icon"><Icon aria-hidden="true" /></span>
              <span className="tabbar__label">{t(labelKey)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
