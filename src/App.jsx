import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Splash from './components/layout/Splash.jsx';
import { ToastProvider } from './components/ui/Toast.jsx';
import PresenterGear from './components/presenter/PresenterGear.jsx';
import ScenarioToasts from './components/presenter/ScenarioToasts.jsx';
import { PresenterProvider, usePresenterActions, usePresenterScreen } from './components/presenter/PresenterContext.jsx';
import { StoreProvider, useStoreReady } from './store/StoreProvider.jsx';
import AppRoutes from './routes.jsx';

function Screens() {
  const { t } = useTranslation('presenter');
  const ready = useStoreReady();
  const [splashDone, setSplashDone] = useState(false);
  const finishSplash = useCallback(() => setSplashDone(true), []);

  // The gear is on the splash too, with a way to skip it.
  usePresenterScreen(splashDone ? null : 'splash');
  usePresenterActions('splash', splashDone ? [] : [{ id: 'skip', section: 'splash', label: t('skipSplash'), onSelect: finishSplash }]);

  return (
    <>
      {splashDone && ready ? <AppRoutes /> : <Splash onDone={finishSplash} />}
      <PresenterGear />
      <ScenarioToasts />
    </>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <PresenterProvider>
        <ToastProvider>
          <Screens />
        </ToastProvider>
      </PresenterProvider>
    </StoreProvider>
  );
}
