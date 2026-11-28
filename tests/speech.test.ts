import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../apps/server/src/app';
import { Store } from '../apps/server/src/store';

let store: Store;
let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => {
  vi.stubEnv('SPEECH_SERVICE_URL', 'http://127.0.0.1:8000');
  store = new Store(':memory:');
  app = await buildApp(store, { static: false });
});
afterEach(async () => {
  await app.close();
  store.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('local recorded speech boundary', () => {
  it('forwards actual audio bytes and returns only the worker transcription', async () => {
    const audio = Buffer.alloc(512, 17);
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          text: 'paracetamol five hundred batch P123 expiry March 2028 one strip',
          language: 'en',
          model: 'base.en',
          durationSeconds: 7.4,
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const response = await app.inject({
      method: 'POST',
      url: '/api/speech/transcribe?language=en-US',
      headers: { 'Content-Type': 'audio/webm;codecs=opus' },
      payload: audio,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().provider).toBe('local-whisper');
    expect(response.json().audioStored).toBe(false);
    expect(Buffer.from(fetch.mock.calls[0][1]!.body as Uint8Array)).toEqual(audio);
    expect(store.rows()).toHaveLength(0);
  });
  it('does not invent a transcript when the worker detects no speech', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ detail: 'No speech was detected. Please try speaking again.' }),
        { status: 422 },
      ),
    );
    const response = await app.inject({
      method: 'POST',
      url: '/api/speech/transcribe',
      headers: { 'Content-Type': 'audio/wav' },
      payload: Buffer.alloc(512),
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().text).toBeUndefined();
    expect(store.rows()).toHaveLength(0);
  });
  it('rejects oversized audio before contacting the worker', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const response = await app.inject({
      method: 'POST',
      url: '/api/speech/transcribe',
      headers: { 'Content-Type': 'audio/webm' },
      payload: Buffer.alloc(8 * 1024 * 1024 + 1),
    });
    expect(response.statusCode).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('keeps an unavailable service explicit rather than using a remote recognizer', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const response = await app.inject('/api/speech/status');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ configured: true, ready: false });
  });
});
