import { createApp } from './app.ts';
import { isLiveAvailable, loadConfig } from './config.ts';

const config = loadConfig(process.env);
const app = createApp({ config, now: () => new Date() });

const server = app.listen(config.port, config.host, () => {
  console.log(`Greenlight listening on http://${config.host}:${config.port}`);
  console.log(`Live mode: ${isLiveAvailable(config) ? 'speech provider key set' : 'speech provider key not set'}`);
});

// Single process, single instance (PLAN 7.4 deployment contract). Shut down cleanly on container stop.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
