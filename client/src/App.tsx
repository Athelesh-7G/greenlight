import { useEffect, useState } from 'react';
import { CustomerApp } from './customer/CustomerApp.tsx';
import { Diag } from './Diag.tsx';
import { DiagMic } from './DiagMic.tsx';
import { GarageApp } from './garage/GarageApp.tsx';
import { Home } from './Home.tsx';
import { DesignGallery } from './design/DesignGallery.tsx';
import { SamplePicker, SampleRun } from './sample/SamplePage.tsx';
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
  if (path === '/diag') return <Diag />;
  if (path === '/verify') return <VerifyPage />;
  if (path === '/design') return <DesignGallery />;
  // B6 Sample mode: picker, split screen, and the two panes it frames (the real garage and customer apps).
  if (path === '/sample') return <SamplePicker />;
  const run = /^\/sample\/run\/([A-Za-z0-9_-]+)$/.exec(path);
  if (run) return <SampleRun caseId={run[1]!} />;
  const pane = /^\/sample\/garage\/([A-Za-z0-9_-]+)$/.exec(path);
  if (pane) return <GarageApp path={`/garage/case/${pane[1]!}`} />;
  if (path === '/sample/customer') return <CustomerApp />;
  // B8: /verify inside the guided demo (framed by the demo page only; /verify itself is never framed).
  if (path === '/sample/verify') return <VerifyPage />;
  if (path === '/garage' || path.startsWith('/garage/')) return <GarageApp path={path} />;
  if (path === '/c' || path.startsWith('/c/')) return <CustomerApp />;
  return <Home initialLive={initialLive} />;
}
