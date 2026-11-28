import { DiagMic } from './DiagMic.tsx';
import { Home } from './Home.tsx';

export function App({ initialLive }: { initialLive: boolean | null }) {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/diag/mic') return <DiagMic />;
  return <Home initialLive={initialLive} />;
}
