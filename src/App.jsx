import { useCallback, useState } from 'react';
import Splash from './components/layout/Splash.jsx';
import { ToastProvider } from './components/ui/Toast.jsx';
import AppRoutes from './routes.jsx';

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const finishSplash = useCallback(() => setSplashDone(true), []);
  return <ToastProvider>{splashDone ? <AppRoutes /> : <Splash onDone={finishSplash} />}</ToastProvider>;
}
