import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const transcription = z.object({
  text: z.string().trim().min(1).max(5000),
  language: z.string().max(20),
  model: z.string().max(100),
  durationSeconds: z.number().nonnegative(),
});
function serviceUrl() {
  const configured = process.env.SPEECH_SERVICE_URL;
  if (!configured) return null;
  const url = new URL(configured);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', 'speech'].includes(url.hostname)) {
    throw new Error('Speech service must use the local host or the private Compose speech service');
  }
  return url;
}

export function registerSpeech(app: FastifyInstance) {
  for (const contentType of [/^audio\//, 'application/octet-stream']) {
    app.addContentTypeParser(
      contentType,
      { parseAs: 'buffer', bodyLimit: MAX_AUDIO_BYTES },
      (_request, body, done) => done(null, body),
    );
  }
  app.get('/api/speech/status', async (_request, reply) => {
    const base = serviceUrl();
    if (!base) return { configured: false, ready: false, mode: 'browser-local' };
    try {
      const response = await fetch(new URL('/health', base), {
        signal: AbortSignal.timeout(3000),
      });
      const data = z.object({ ready: z.boolean(), model: z.string() }).parse(await response.json());
      return {
        configured: true,
        ready: response.ok && data.ready,
        mode: 'local-service',
        model: data.model,
      };
    } catch {
      return reply.code(503).send({
        configured: true,
        ready: false,
        mode: 'local-service',
        error: 'Local speech service is starting or unavailable',
      });
    }
  });
  app.post('/api/speech/transcribe', { bodyLimit: MAX_AUDIO_BYTES }, async (request, reply) => {
    const base = serviceUrl();
    if (!base)
      return reply.code(503).send({
        error: 'Start the local speech service with Docker Compose to use recorded audio',
      });
    if (!Buffer.isBuffer(request.body) || request.body.length < 100) {
      return reply.code(400).send({ error: 'Supply recorded microphone audio' });
    }
    const { language } = z
      .object({ language: z.enum(['en-US', 'en-IN', 'hi-IN']).default('en-US') })
      .parse(request.query);
    try {
      const response = await fetch(
        new URL('/transcribe?language=' + language.split('-')[0], base),
        {
          method: 'POST',
          headers: {
            'Content-Type': request.headers['content-type'] ?? 'application/octet-stream',
          },
          body: new Uint8Array(request.body),
          signal: AbortSignal.timeout(90000),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        const error = z.object({ detail: z.string() }).safeParse(data);
        return reply
          .code(response.status >= 500 ? 503 : response.status)
          .send({ error: error.success ? error.data.detail : 'Local speech transcription failed' });
      }
      return { ...transcription.parse(data), provider: 'local-whisper', audioStored: false };
    } catch (error) {
      request.log.error(error);
      return reply.code(503).send({
        error:
          'Local transcription could not finish. Your existing text is unchanged. Please try again.',
      });
    }
  });
}
