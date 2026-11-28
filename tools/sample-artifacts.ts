import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../apps/server/src/app';
import { Store } from '../apps/server/src/store';
import { ROOT } from '../apps/server/src/config';
const out = process.argv[2] ?? path.join(ROOT, 'runtime/sample-artifacts');
mkdirSync(out, { recursive: true });
const store = new Store(':memory:');
const app = await buildApp(store, { static: false });
const context = {
  operator: 'SYNTHETIC-OPERATOR',
  patient: 'सिंथेटिक रोगी',
  prescriber: 'डॉ. नमूना',
  prescriberAddress: 'SYNTHETIC ADDRESS ONLY, Example Road, Test City',
  prescriptionDrugId: 'cefixime',
  prescriptionRef: 'SYNTHETIC-RX-01',
  prescriptionSeen: true,
  packReviewed: true,
  packSize: 10,
  language: 'hi',
  timesPerDay: 2,
  durationDays: 5,
  food: 'after',
};
try {
  const response = await app.inject({
    method: 'POST',
    url: '/api/commit',
    payload: {
      utterance: 'cefixime two hundred batch C204 expiry March 2028 one strip',
      context,
      idempotencyKey: randomUUID(),
    },
  });
  if (response.statusCode !== 200) throw new Error(response.body);
  const id = response.json().payload.id;
  for (const size of ['a5', 'thermal']) {
    const pdf = await app.inject(`/api/label/${id}.pdf?size=${size}`);
    writeFileSync(path.join(out, `sample-label-${size}.pdf`), pdf.rawPayload);
  }
  writeFileSync(
    path.join(out, 'sample-register.csv'),
    (await app.inject('/api/register.csv?schedule=H1')).body,
  );
  writeFileSync(path.join(out, 'chain.json'), (await app.inject('/api/export/chain')).body);
  console.log(`Synthetic sample artifacts written to ${out}`);
} finally {
  await app.close();
  store.close();
}
