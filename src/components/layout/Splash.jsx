import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import LogoTile from '../ui/LogoTile.jsx';
import SoftArt from '../ui/SoftArt.jsx';

const SPLASH_MS = 3000;

export default function Splash({ onDone }) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = setTimeout(onDone, SPLASH_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="splash">
      <p className="visually-hidden" role="status">{t('splash.status')}</p>
      <SoftArt name="leaf" className="splash__art splash__art--a motion-float" />
      <SoftArt name="meter" className="splash__art splash__art--b motion-float" />
      <SoftArt name="coin" className="splash__art splash__art--c motion-float" />
      <div className="splash__center" aria-hidden="true">
        <LogoTile size="lg" className="motion-float" />
        <p className="splash__name">{t('app.name')}</p>
        <div className="splash__bar"><span className="splash__fill" /></div>
      </div>
    </div>
  );
}
