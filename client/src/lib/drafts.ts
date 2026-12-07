// Finale Phase 1 (fix 6): unsent TEXT drafts survive a page refresh. sessionStorage only (one tab, cleared when the
// tab closes), keyed by role + case + slot, versioned and validated, bounded in length and age. Never audio, keys,
// passcodes, cookies or tokens: only the words on screen and the ids needed to finish the same action once.
//
// `send_cmd` is the command id written BEFORE a send; if the page reloads while that send is in flight, the next tap
// reuses it, so the server's command-id idempotency turns a repeat into "duplicate" instead of a second event.
import { z } from 'zod';

export const DRAFT_VERSION = 1;
const PREFIX = `gl.draft.v${DRAFT_VERSION}`;
export const DRAFT_MAX_TEXT = 4000;
/** Older drafts are ignored (and removed): the 5-minute preview window plus a margin for a long refresh. */
export const DRAFT_MAX_AGE_MS = 2 * 60 * 60_000;

export type DraftRole = 'garage' | 'customer';

const Id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const Text = z.string().max(DRAFT_MAX_TEXT);
const Note = z.object({ kind: z.string().max(64), detail: z.string().max(600) });
const Check = z.object({ ok: z.boolean(), issues: z.array(Note).max(20), notices: z.array(Note).max(5).optional() });
export const DraftRecord = z.strictObject({
  v: z.literal(DRAFT_VERSION),
  at: z.number().int().nonnegative(),
  text: Text,
  original: Text.nullable().optional(),
  draft_id: Id.nullable().optional(),
  send_cmd: Id.nullable().optional(),
  /** the input was the recorded clip (fix 7), so the restored draft keeps its "Recorded clip" label */
  clip: z.boolean().optional(),
  preview: z
    .strictObject({ preview_id: Id, translated: Text, back: Text.nullable(), check: Check })
    .nullable()
    .optional(),
});
export type DraftRecord = z.infer<typeof DraftRecord>;

const storage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null; // storage disabled (private mode, policy): drafts simply do not persist
  }
};
const keyOf = (role: DraftRole, scope: string, slot: string) => `${PREFIX}|${role}|${scope}|${slot}`;

export function loadDraft(role: DraftRole, scope: string, slot: string, now = Date.now()): DraftRecord | null {
  const st = storage();
  if (!st || !scope) return null;
  const k = keyOf(role, scope, slot);
  try {
    const raw = st.getItem(k);
    if (raw === null) return null;
    const parsed = DraftRecord.safeParse(JSON.parse(raw));
    if (!parsed.success || now - parsed.data.at > DRAFT_MAX_AGE_MS || parsed.data.at > now + 60_000) {
      st.removeItem(k); // invalid, foreign or stale: ignore it
      return null;
    }
    return parsed.data;
  } catch {
    st.removeItem(k);
    return null;
  }
}

export function saveDraft(role: DraftRole, scope: string, slot: string, rec: Omit<DraftRecord, 'v' | 'at'>, now = Date.now()): void {
  const st = storage();
  if (!st || !scope) return;
  const full = { ...rec, v: DRAFT_VERSION, at: now };
  const parsed = DraftRecord.safeParse(full);
  if (!parsed.success) return; // too long or malformed: never stored
  try {
    st.setItem(keyOf(role, scope, slot), JSON.stringify(parsed.data));
  } catch {
    /* quota: drafts are a convenience, never required */
  }
}

export function clearDraft(role: DraftRole, scope: string, slot: string): void {
  storage()?.removeItem(keyOf(role, scope, slot));
}

/** Clears every draft of a role (logout), or every draft of a role outside one case (case change). */
export function clearDrafts(role: DraftRole, exceptScope: string | null = null): void {
  const st = storage();
  if (!st) return;
  const head = `${PREFIX}|${role}|`;
  const doomed: string[] = [];
  for (let i = 0; i < st.length; i += 1) {
    const k = st.key(i);
    if (!k || !k.startsWith('gl.draft.')) continue;
    if (!k.startsWith(`gl.draft.v${DRAFT_VERSION}|`)) {
      doomed.push(k); // an older format version
      continue;
    }
    if (k.startsWith(head) && (exceptScope === null || !k.startsWith(`${head}${exceptScope}|`))) doomed.push(k);
  }
  for (const k of doomed) st.removeItem(k);
}

