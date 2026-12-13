import { createApp } from './app.ts';
import { garageAccess, isLiveAvailable, loadConfig } from './config.ts';
import { linkBaseStartupLine } from './link-base.ts';
import { installNetGuard } from './net-guard.ts';
import { createServices } from './services.ts';

const config = (() => {
  try {
    return loadConfig(process.env);
  } catch (e) {
    // A configuration the server must not run with (e.g. GL_GARAGE_OPEN=1 without both spend caps): say why and stop.
    console.error(`Greenlight did not start: ${(e as Error).message}`);
    process.exit(1);
  }
})();
// B6: Sample mode never calls a provider; make that a property of the process, not just of the code paths.
const guard = config.mode === 'sample' ? installNetGuard((l) => console.log(l)) : null;
const services = await createServices(config);
const app = createApp(services, guard);
services.startTimers();

const server = app.listen(config.port, config.host, () => {
  console.log(`Greenlight listening on http://${config.host}:${config.port}`);
  console.log(`Live mode: ${isLiveAvailable(config) ? 'speech provider key set' : 'speech provider key not set'}`);
  console.log(`Mode: ${config.mode}${config.mode === 'sample' ? ' (recorded Sarvam results; outbound network blocked)' : config.sampleEnabled ? ' (+ /sample enabled)' : ''}`);
  const access = garageAccess(config);
  if (config.garageOpen) console.log(`garage open, spend caps ${config.spendCapDailyPaise}/${config.spendCapTotalPaise} paise`);
  else if (access === 'misconfigured') console.log('Garage locked: SARVAM_API_KEY is set but GARAGE_PASSCODE is not. Set a passcode to use the garage.');
  else console.log(`Garage access: ${access === 'open' ? 'open (no key, no passcode)' : 'passcode required'}`);
  // Batch F (F1, DEC-197): where customer links point, in the terminal only (the garage screen never shows the address).
  console.log(linkBaseStartupLine(process.env['GL_PUBLIC_URL']));
});

// Single process, single instance (PLAN 7.4 deployment contract). Shut down cleanly on container stop.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    services.stop();
    server.close(() => process.exit(0));
  });
}
