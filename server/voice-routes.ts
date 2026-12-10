// Upgrade prep (DEC-203): the voice-command routes, owned by lane A. Mounted by server/routes.ts only when
// GL_VOICE=1. Today a no-op: it registers nothing. Rule for what lands here: a command endpoint never writes the
// ledger; voice only resolves a command, and the client then calls the existing route with source 'stt' where the
// engine allows it (D4).
import type { Router } from 'express';
import type { Services } from './services.ts';

export function registerVoiceRoutes(_router: Router, _services: Services): void {
  // intentionally empty (lane A)
}
