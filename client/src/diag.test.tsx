// @vitest-environment jsdom
// B9 (Phase 8): /diag renders the /api/diag status with yes/no for the key and passcode and no secret values.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Diag, type DiagData } from './Diag.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const data: DiagData = {
  version: '0.1.0',
  node: '24.0.0',
  mode: 'sample',
  live_available: false,
  speech_key_set: false,
  garage_passcode_set: false,
  guided_demo: true,
  library: { transcripts: 10, translations: 20, speech: 30, speech_audio_present: 0, clips: 5, clips_audio_present: 1, scenarios: 5 },
  storage: { writable: true, cases: 2, cases_ok: 2, cases_read_only: 0 },
  outbound_requests_blocked: 0,
  uptime_s: 12,
};

describe('B9 /diag', () => {
  it('shows version, mode, key set yes/no, library and storage health', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })));
    render(<Diag />);
    await waitFor(() => expect(document.querySelector('[data-diag="storage"]')).toBeTruthy());
    expect(fetch).toHaveBeenCalledWith('/api/diag', expect.anything());
    expect(screen.getByText('0.1.0')).toBeTruthy();
    expect(screen.getByText(/Guided demo \(recorded results/)).toBeTruthy();
    const keyRow = screen.getByText('Speech provider key set').closest('tr')!;
    expect(keyRow.textContent).toMatch(/no$/);
    expect(screen.getByText('0 of 30')).toBeTruthy();
    expect(screen.getByText('Cases in read-only recovery').closest('tr')!.textContent).toMatch(/0$/);
  });

  it('a failed load says so plainly', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    render(<Diag />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/could not be loaded/));
  });
});
