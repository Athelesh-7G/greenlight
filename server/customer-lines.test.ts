// B8 amendment A3: recorded customer lines. The S1 question is now transcribed as scripted ("अभी"); how it was
// chosen is disclosed exactly (speech generations of a SYNTHETIC voice), never as a real customer recording and never
// with the generic word "takes".
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { ManifestSchema } from '../src/speech/recorded.ts';
import { makeKit, type Kit } from './test-kit.ts';

const manifest = ManifestSchema.parse(JSON.parse(readFileSync('samples/recorded/manifest.json', 'utf8')));
const takes = JSON.parse(readFileSync('samples/recorded/takes.json', 'utf8')) as { customer_lines: Record<string, { kind: string; selected: number; generations?: unknown[]; rule: string }> };

describe('A3: recorded customer lines and their takes', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());
  it('S1 question: selected speech generation, faithful transcript, recorded kind and rule', () => {
    const clip = manifest.clips.find((c) => c.clip_id === 's1-question')!;
    expect(clip).toMatchObject({ voice: 'synthetic_customer', committed: false, take_kind: 'tts_generation', take_count: 2, selected_of: 2 });
    const stt = manifest.stt.find((e) => e.audio_sha256 === clip.audio_sha256)!;
    expect(stt.transcript).toContain('ब्रेक अभी बदलना');
    expect(stt.transcript).not.toContain('कभी');
    const t = takes.customer_lines['s1-question']!;
    expect(t.kind).toBe('tts_generation');
    expect(t.generations).toHaveLength(2);
    expect(t.rule).toMatch(/normalise/);
  });
  it('the guided demo discloses it exactly (speech generations, synthetic voice), and other lines carry no note', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '' });
    const scenarios = (await kit.garage.get('/api/sample/scenarios')).body.scenarios as Array<{ id: string; customer_lines: Array<{ line_id: string; selection_note: string | null }> }>;
    const s1q = scenarios.find((s) => s.id === 'S1')!.customer_lines.find((l) => l.line_id === 'question')!;
    expect(s1q.selection_note).toBe('Synthetic customer voice. Selected from 2 recorded speech generations (the earlier one was transcribed differently).');
    for (const s of scenarios) for (const l of s.customer_lines) if (l.selection_note) expect(l.selection_note).not.toMatch(/\btakes\b|real (customer )?recording/i);
    expect(scenarios.find((s) => s.id === 'S2')!.customer_lines.every((l) => l.selection_note === null)).toBe(true);
  });
});
