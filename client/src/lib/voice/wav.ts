// DEC-305: a command segment from the voice-activity detector (Float32 samples, -1..1, 16 kHz mono) as a 16-bit PCM
// WAV, the format the command-audio route forwards to speech-to-text. In memory only: never stored.

export const VAD_SAMPLE_RATE = 16_000;

export function encodeWav(samples: Float32Array, sampleRate = VAD_SAMPLE_RATE): Blob {
  const bytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true); // PCM chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  v.setUint32(40, bytes, true);
  for (let i = 0; i < samples.length; i += 1) {
    const x = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export const durationMs = (samples: Float32Array, sampleRate = VAD_SAMPLE_RATE): number => Math.round((samples.length / sampleRate) * 1000);
