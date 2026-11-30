import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Splash from './components/layout/Splash.jsx';
import { ToastProvider } from './components/ui/Toast.jsx';
import PresenterGear from './components/presenter/PresenterGear.jsx';
import ScenarioToasts from './components/presenter/ScenarioToasts.jsx';
import { PresenterProvider, usePresenterActions, usePresenterScreen } from './components/presenter/PresenterContext.jsx';
import { StoreProvider, useSelector, useStore, useStoreReady } from './store/StoreProvider.jsx';
import AppRoutes from './routes.jsx';

function Screens() {
  const { t, i18n } = useTranslation('presenter');
  const store = useStore();
  const ready = useStoreReady();
  const userId = useSelector((s) => s.session?.userId ?? null);
  // The language is kept on the account: it applies when an account signs in (or is switched to), and the toggle saves to it.
  useEffect(() => {
    const language = userId && store.getState().users.find((u) => u.id === userId)?.language;
    if (language && language !== i18n.language) i18n.changeLanguage(language);
  }, [userId, store, i18n]);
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
