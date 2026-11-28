# src/engine: the consent engine (loaded when you work in this directory)

This is the product's centrepiece. PLAN sections 9.5, 9.6, 9.7 and 10 are the specification; re-read them before editing here.

- **Pure TypeScript.** No I/O, no `Date.now()`, no `Math.random()`, no network, no filesystem, no environment access. Time and ids are injected: `{ now: () => string, newId: () => string }`.
- The engine is a **fold over events**: `state = events.reduce(apply, initial)`. Replaying a ledger must reproduce the same state exactly.
- Money is **integer paise**. Never use floating point for money. Display formatting lives outside the engine.
- Approval events are constructible **only** from a customer confirm action. Make "STT/LLM/translation/TTS-derived approval" unrepresentable in the types (branded event sources) and also reject it at runtime.
- `SPOKEN_HINT` is evidence only; it must not change any state that affects confirmation.
- Confirm checks: selection ACTIVE, and every item's current version, price and quantity equal the snapshot. Any member-item edit makes the selection STALE immediately.
- Idempotency: the same `event_id` applied twice changes nothing (GL-14).
- Ledger entries are append-only and hash-chained (SHA-256 over the previous hash plus the canonical JSON of the entry). Canonical JSON must be deterministic (sorted keys).
- Budget options: all non-empty subsets of at most 4 items, totals by integer sum, filtered to those within budget; more than 4 items asks for narrowing first.
- Every invariant GL-1..GL-18 has a unit test and is exercised by a fast-check property over random event sequences, including mechanic edits between steps. Test names include the GL id.
- When unsure, fail safe: reject the event and journal why; never move an item toward APPROVED.
