import { useEffect, useState } from 'react';
import { CustomerApp } from './customer/CustomerApp.tsx';
import { DiagMic } from './DiagMic.tsx';
import { GarageApp } from './garage/GarageApp.tsx';
import { Home } from './Home.tsx';
import { VerifyPage } from './verify/VerifyPage.tsx';

function usePath(): string {
  const [path, setPath] = useState(() => window.location.pathname.replace(/\/+$/, '') || '/');
  useEffect(() => {
    const on = () => setPath(window.location.pathname.replace(/\/+$/, '') || '/');
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return path;
}

export function App({ initialLive }: { initialLive: boolean | null }) {
  const path = usePath();
  if (path === '/diag/mic') return <DiagMic />;
  if (path === '/verify') return <VerifyPage />;
  if (path === '/garage' || path.startsWith('/garage/')) return <GarageApp path={path} />;
  if (path === '/c' || path.startsWith('/c/')) return <CustomerApp />;
  return <Home initialLive={initialLive} />;
}
