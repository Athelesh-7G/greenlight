import { createApp } from './app.ts';
import { garageAccess, isLiveAvailable, loadConfig } from './config.ts';
import { createServices } from './services.ts';

const config = loadConfig(process.env);
const services = await createServices(config);
const app = createApp(services);
services.startTimers();

const server = app.listen(config.port, config.host, () => {
  console.log(`Greenlight listening on http://${config.host}:${config.port}`);
  console.log(`Live mode: ${isLiveAvailable(config) ? 'speech provider key set' : 'speech provider key not set'}`);
  const access = garageAccess(config);
  if (access === 'misconfigured') console.log('Garage locked: SARVAM_API_KEY is set but GARAGE_PASSCODE is not. Set a passcode to use the garage.');
  else console.log(`Garage access: ${access === 'open' ? 'open (no key, no passcode)' : 'passcode required'}`);
});

// Single process, single instance (PLAN 7.4 deployment contract). Shut down cleanly on container stop.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    services.stop();
    server.close(() => process.exit(0));
  });
}
