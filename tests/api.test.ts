import { beforeEach, afterEach, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../apps/server/src/app';
import { Store } from '../apps/server/src/store';
import { csvCell } from '../apps/server/src/artifacts';
import { canonical, sha256, GENESIS } from '../packages/core/canonical';
let store: Store;
let app: Awaited<ReturnType<typeof buildApp>>;
const utterance = 'amoxyclav six two five batch B4471 expiry March 2028 one strip';
const context = {
  operator: 'SYNTHETIC-PHARMACIST',
  prescriptionSeen: true,
  prescriptionDrugId: 'amoxyclav',
  prescriptionRef: 'SYNTHETIC-RX',
  packReviewed: true,
  packSize: 10,
  language: 'hi',
};
beforeEach(async () => {
  store = new Store(':memory:');
  app = await buildApp(store, { static: false });
});
afterEach(async () => {
  await app.close();
  store.close();
});
async function commit(extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/commit',
    payload: { utterance, context, idempotencyKey: randomUUID(), ...extra },
  });
}
describe('local API and ledger', () => {
  it('reparses on commit and ignores forged candidates and verdicts', async () => {
    const r = await commit({
      utterance: 'amoxyclav one strip',
      candidate: { fields: { expiry: { value: '2028-03' } } },
      verdict: { severity: 'ALLOW' },
    });
    expect(r.statusCode).toBe(422);
    expect(store.rows()).toHaveLength(0);
  });
  it('commits once across retry, generates Hindi PDF, recalls and replays', async () => {
    const key = randomUUID();
    const a = await commit({ idempotencyKey: key });
    expect(a.statusCode).toBe(200);
    const row = a.json();
    expect((await commit({ idempotencyKey: key })).json().rowHash).toBe(row.rowHash);
    expect(store.rows()).toHaveLength(1);
    expect(store.verify().valid).toBe(true);
    expect(row.prevHash).toBe(GENESIS);
    expect(row.rowHash).toBe(sha256(canonical(row.payload) + GENESIS));
    const pdf = await app.inject('/api/label/' + row.payload.id + '.pdf');
    expect(pdf.statusCode).toBe(200);
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.rawPayload.length).toBeGreaterThan(4000);
    expect((await app.inject('/api/recall/B4471')).json()).toHaveLength(1);
    expect(
      (await app.inject({ method: 'POST', url: '/api/replay', payload: {} })).json().passed,
    ).toBe(true);
  });
  it('creates an append-only retraction and disables its label', async () => {
    const row = (await commit()).json();
    const r = await app.inject({
      method: 'POST',
      url: '/api/retract',
      payload: {
        id: row.payload.id,
        operator: 'SYNTHETIC-OP',
        reason: 'Customer did not collect',
        idempotencyKey: randomUUID(),
      },
    });
    expect(r.statusCode).toBe(200);
    expect(store.rows()).toHaveLength(2);
    expect(store.active()[0].retracted).toBe(true);
    expect(store.verify().valid).toBe(true);
    expect((await app.inject('/api/label/' + row.payload.id + '.pdf')).statusCode).toBe(409);
    expect(() => store.db.exec('DELETE FROM ledger')).toThrow('Append-only');
    expect(() => store.db.exec("UPDATE ledger SET payload='{}'")).toThrow('Append-only');
  });
  it('requires attributed review for an overridable mismatch', async () => {
    const mismatch = { ...context, prescriptionDrugId: 'amitriptyline' };
    expect((await commit({ context: mismatch })).statusCode).toBe(400);
    const r = await commit({
      context: mismatch,
      override: {
        reason: 'Pack and prescription rechecked by pharmacist',
        operator: context.operator,
        confirmed: true,
        ruleIds: ['PRESCRIPTION_MISMATCH'],
      },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().payload.override.reason).toContain('rechecked');
    expect(
      (await app.inject({ method: 'POST', url: '/api/replay', payload: {} })).json().passed,
    ).toBe(true);
  });
  it('blocks unreviewed data and incomplete H1 context', async () => {
    expect((await commit({ context: { ...context, packReviewed: false } })).statusCode).toBe(422);
    expect(
      (
        await commit({
          utterance: 'cefixime two hundred batch C10 expiry March 2028 one strip',
          context: { ...context, prescriptionDrugId: 'cefixime' },
        })
      ).statusCode,
    ).toBe(422);
  });
  it('exports H1 fields and protects CSV from formula evaluation', async () => {
    await commit();
    const csv = await app.inject('/api/register.csv');
    expect(csv.body).toContain('prescriber_address');
    expect(csv.body).toContain('B4471');
    expect(csvCell('=CMD()')).toBe('"\'=CMD()"');
    expect(csvCell('a"b')).toBe('"a""b"');
  });
  it('rejects remote origins and invalid inputs', async () => {
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/commit',
          headers: { origin: 'https://evil.example' },
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'POST', url: '/api/evaluate', payload: { utterance: 8 } }))
        .statusCode,
    ).toBe(400);
  });
  it('detects a changed payload after disk-level protection is removed', async () => {
    await commit();
    store.db.exec('DROP TRIGGER ledger_no_update');
    store.db.exec("UPDATE ledger SET payload=json_set(payload,'$.operator','TAMPERED')");
    expect(store.verify()).toMatchObject({ valid: false, firstDivergence: 1 });
    expect((await commit()).statusCode).toBe(409);
  });
});
