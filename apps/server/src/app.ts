import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { parseOne, parseUtterance } from '../../../packages/core/parser';
import { evaluate, ruleHash } from '../../../packages/core/rules';
import { canonical, sha256 } from '../../../packages/core/canonical';
import { searchMaster } from '../../../packages/core/master';
import type { Context, Override, RecordPayload, RuleSet } from '../../../packages/core/types';
import { master, ROOT, rules, rulesYaml } from './config';
import { Store } from './store';
import { labelPdf, registerCsv } from './artifacts';
import { registerSpeech } from './speech';
const correctionSchema = z.object({
  field: z.enum(['drug', 'strength', 'form', 'batch', 'expiry', 'quantity']),
  value: z.string().min(1).max(120),
  reason: z.string().trim().min(3).max(500),
});
export const contextSchema = z.object({
  operator: z.string().max(80).default(''),
  patient: z.string().max(120).default(''),
  prescriber: z.string().max(120).default(''),
  prescriberAddress: z.string().max(300).default(''),
  prescriptionRef: z.string().max(100).default(''),
  prescriptionDrugId: z.string().max(100).default(''),
  prescriptionSeen: z.boolean().default(false),
  prescriptionRetained: z.boolean().default(false),
  xLicenseConfirmed: z.boolean().default(false),
  packReviewed: z.boolean().default(false),
  packSize: z.number().int().min(1).max(200).nullable().default(null),
  timesPerDay: z.number().int().min(1).max(24).nullable().default(null),
  durationDays: z.number().int().min(1).max(365).nullable().default(null),
  food: z.enum(['unspecified', 'after', 'before', 'with']).default('unspecified'),
  language: z.enum(['en', 'hi']).default('en'),
});
const inputSchema = z.object({
  utterance: z.string().trim().min(1).max(5000),
  context: contextSchema.default(contextSchema.parse({})),
  corrections: z.array(correctionSchema).max(30).default([]),
});
export async function buildApp(store: Store, options: { static?: boolean; logger?: boolean } = {}) {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 64000 });
  const hash = ruleHash(rules);
  store.db
    .prepare('INSERT OR IGNORE INTO rulesets VALUES (?,?,?,?)')
    .run(hash, rulesYaml, canonical(rules), rules.engineVersion);
  app.addHook('onRequest', async (req, reply) => {
    const host = req.headers.host?.split(':')[0];
    if (host && !['127.0.0.1', 'localhost', '['].includes(host))
      return reply.code(403).send({ error: 'Loopback hosts only' });
    const origin = req.headers.origin;
    if (origin) {
      let u: URL;
      try {
        u = new URL(origin);
      } catch {
        return reply.code(403).send({ error: 'Invalid origin' });
      }
      if (!['127.0.0.1', 'localhost'].includes(u.hostname))
        return reply.code(403).send({ error: 'Local origins only' });
    }
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('Cache-Control', 'no-store');
  });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof z.ZodError)
      return reply.code(400).send({ error: 'Invalid request', details: error.issues });
    const e = error as Error & { statusCode?: number };
    if (e.statusCode && e.statusCode < 500)
      return reply.code(e.statusCode).send({ error: e.message });
    req.log.error(error);
    return reply.code(400).send({ error: e.message || 'Request failed' });
  });
  registerSpeech(app);
  const prepare = (body: unknown) => {
    const input = inputSchema.parse(body);
    const context: Context = {
      ...input.context,
      prescriptionDrugDisplay:
        master.find((d) => d.id === input.context.prescriptionDrugId)?.name ??
        input.context.prescriptionDrugId,
      now: new Date().toISOString(),
    };
    const candidate = parseOne(input.utterance, master, input.corrections);
    const verdict = evaluate(candidate, context, rules, master);
    return { input, candidate, context, verdict };
  };
  app.get('/api/health', () => ({
    mode: 'local',
    speech: process.env.SPEECH_SERVICE_URL ? 'local-audio-service' : 'device-dependent',
    ruleSet: hash,
    version: rules.version,
    masterSize: master.length,
    verifiedMasterSize: master.filter((d) => d.verified).length,
    ...store.verify(),
  }));
  app.get('/api/master', () => master);
  app.get('/api/master/search', (req) =>
    searchMaster(z.object({ q: z.string().max(100) }).parse(req.query).q, master),
  );
  app.post('/api/parse', (req) => {
    const input = inputSchema.parse(req.body);
    const context: Context = {
      ...input.context,
      prescriptionDrugDisplay:
        master.find((d) => d.id === input.context.prescriptionDrugId)?.name ??
        input.context.prescriptionDrugId,
      now: new Date().toISOString(),
    };
    return {
      items: parseUtterance(input.utterance, master).map((candidate) => ({
        candidate,
        verdict: evaluate(candidate, context, rules, master),
      })),
      context,
    };
  });
  app.post('/api/evaluate', (req) => prepare(req.body));
  app.post('/api/clarify', (req) => prepare(req.body));
  app.post('/api/prescription', (req) => {
    const b = z
      .object({
        drugId: z.string(),
        reference: z.string().trim().min(1),
        patient: z.string().default(''),
        prescriber: z.string().default(''),
      })
      .parse(req.body);
    if (!master.some((d) => d.id === b.drugId)) throw new Error('Unknown prescribed medicine');
    return {
      ...b,
      source: 'human',
      status: 'pending-commit',
      message: 'Prescription context is persisted atomically with the dispense.',
    };
  });
  app.post('/api/commit', async (req, reply) => {
    const key = z.object({ idempotencyKey: z.string().uuid() }).parse(req.body).idempotencyKey;
    const old = store.byKey(key);
    if (old) return old;
    const { candidate, context, verdict } = prepare(req.body);
    const blockers = verdict.checks.filter(
      (x) => x.severity === 'BLOCK' || x.severity === 'CONFIRM',
    );
    const ov = (req.body as { override?: unknown }).override;
    let override: Override | null = null;
    if (blockers.length) {
      if (blockers.some((x) => !x.overridable))
        return reply
          .code(422)
          .send({ error: 'Required checks are unresolved.', verdict, candidate });
      override = z
        .object({
          reason: z.string().trim().min(10).max(1000),
          operator: z.string().trim().min(1).max(80),
          confirmed: z.literal(true),
          ruleIds: z.array(z.string()),
        })
        .parse(ov);
      if (
        override.operator !== context.operator ||
        blockers.some((x) => !override!.ruleIds.includes(x.id))
      )
        throw new Error('Review must name every failed rule and the current operator.');
    }
    const integrity = store.verify();
    if (!integrity.valid)
      return reply
        .code(409)
        .send({ error: 'Ledger verification failed. Restore a trusted backup before recording.' });
    const drug = master.find((d) => d.id === candidate.fields.drug?.value)!;
    const payload: RecordPayload = {
      id: randomUUID(),
      type: 'DISPENSE',
      createdAt: context.now,
      operator: context.operator,
      candidate,
      context,
      drug,
      verdict,
      override,
      idempotencyKey: key,
    };
    return store.append(payload);
  });
  app.get('/api/records', () => store.active().reverse());
  app.post('/api/retract', (req, reply) => {
    const b = z
      .object({
        id: z.string().uuid(),
        operator: z.string().trim().min(1).max(80),
        reason: z.string().trim().min(3).max(500),
        idempotencyKey: z.string().uuid(),
      })
      .parse(req.body);
    const old = store.byKey(b.idempotencyKey);
    if (old) return old;
    if (!store.verify().valid) return reply.code(409).send({ error: 'Ledger verification failed' });
    const target = store.active().find((r) => r.payload.id === b.id);
    if (!target || target.retracted)
      return reply.code(409).send({ error: 'Record is absent or already retracted' });
    return store.append({
      id: randomUUID(),
      type: 'RETRACT',
      createdAt: new Date().toISOString(),
      operator: b.operator,
      targetId: b.id,
      reason: b.reason,
      idempotencyKey: b.idempotencyKey,
    });
  });
  app.get('/api/recall/:batch', (req) => {
    const { batch } = req.params as { batch: string };
    return store
      .active()
      .filter(
        (r) => r.payload.candidate!.fields.batch!.value.toUpperCase() === batch.toUpperCase(),
      );
  });
  app.get('/api/day-close', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const rows = store
      .active()
      .filter(
        (r) =>
          new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
            new Date(r.payload.createdAt),
          ) === today,
      );
    const active = rows.filter((r) => !r.retracted);
    const overrides = active.filter((r) => r.payload.override).length;
    return {
      date: today,
      dispenses: active.length,
      retractions: rows.length - active.length,
      h1: active.filter((r) => r.payload.drug!.schedule === 'H1').length,
      overrides,
      overrideRate: active.length ? overrides / active.length : 0,
      reviewNeeded: active.length > 0 && overrides / active.length > 0.05,
      unresolvedH1: 0,
      note: 'Uncommitted drafts are not persisted or counted.',
      chain: store.verify(),
    };
  });
  app.post('/api/verify-chain', () => store.verify());
  app.get('/api/export/chain', () => ({
    format: 'aushadh-chain-v1',
    genesis: 'AUSHADH_LEDGER_V1',
    ...store.verify(),
    rows: store.rows(),
  }));
  app.get('/api/export/manifest', () => ({
    format: 'aushadh-manifest-v1',
    generatedAt: new Date().toISOString(),
    ...store.verify(),
    chainDigest: sha256(canonical(store.rows())),
    note: 'No digital signature. Keep a trusted copy of the head separately to detect rewritten history.',
  }));
  app.get('/api/register.csv', (req, reply) => {
    const q = z
      .object({
        schedule: z.enum(['H', 'H1', 'X', 'OTC']).optional(),
        batch: z.string().max(32).optional(),
        from: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(req.query);
    let rows = store.active();
    if (q.schedule) rows = rows.filter((r) => r.payload.drug!.schedule === q.schedule);
    if (q.batch)
      rows = rows.filter(
        (r) => r.payload.candidate!.fields.batch!.value === q.batch!.toUpperCase(),
      );
    if (q.from) rows = rows.filter((r) => r.payload.createdAt.slice(0, 10) >= q.from!);
    if (q.to) rows = rows.filter((r) => r.payload.createdAt.slice(0, 10) <= q.to!);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="aushadh-register.csv"')
      .send(registerCsv(rows));
  });
  app.get('/api/label/:id.pdf', async (req, reply) => {
    const { id } = req.params as { id: string };
    const row = store.active().find((r) => r.payload.id === id);
    if (!row) return reply.code(404).send({ error: 'Record not found' });
    if (row.retracted)
      return reply.code(409).send({ error: 'Retracted records cannot be printed' });
    const q = req.query as { size?: string };
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `inline; filename="aushadh-${id}.pdf"`)
      .send(await labelPdf(row, q.size === 'thermal'));
  });
  app.get('/api/ruleset/:hash', (req, reply) => {
    const { hash } = req.params as { hash: string };
    const row = store.db.prepare('SELECT yaml FROM rulesets WHERE hash=?').get(hash) as
      { yaml: string } | undefined;
    return row
      ? reply.type('text/yaml').send(row.yaml)
      : reply.code(404).send({ error: 'Unknown rule set' });
  });
  app.post('/api/replay', () => {
    let identical = 0;
    const rows = store.active();
    for (const r of rows) {
      const p = r.payload;
      const archived = store.db
        .prepare('SELECT config FROM rulesets WHERE hash=?')
        .get(p.verdict!.ruleSetHash) as { config: string } | undefined;
      if (!archived) continue;
      const config = JSON.parse(archived.config) as RuleSet;
      if (config.engineVersion !== rules.engineVersion) continue;
      const result = evaluate(p.candidate!, p.context!, config, [p.drug!]);
      if (canonical(result) === canonical(p.verdict)) identical++;
    }
    return { total: rows.length, identical, passed: identical === rows.length };
  });
  app.get('/api/eval', (_, reply) => {
    const file = path.join(ROOT, 'eval/report.json');
    return existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8'))
      : reply.code(404).send({ error: 'Run npm run eval to generate the evaluation report.' });
  });
  app.get('/api/rules', () => ({ hash, config: rules, yaml: rulesYaml }));
  if (options.static !== false && existsSync(path.join(ROOT, 'dist/console/index.html'))) {
    await app.register(fastifyStatic, { root: path.join(ROOT, 'dist/console') });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith('/api/')
        ? reply.code(404).send({ error: 'Unknown endpoint' })
        : reply.sendFile('index.html'),
    );
  }
  return app;
}
