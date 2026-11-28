import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseOne } from '../packages/core/parser';
import { evaluate } from '../packages/core/rules';
import { canonical } from '../packages/core/canonical';
import { master, ROOT, rules } from '../apps/server/src/config';
import { contextSchema } from '../apps/server/src/app';
// RFC 4180 reader: quoted JSON cells contain commas and escaped quotes.
function csv(text: string) {
  const result: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' && !quoted) {
      row.push(cell.replace(/\r$/, ''));
      result.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    result.push(row);
  }
  return result;
}
const rows = csv(readFileSync(path.join(ROOT, 'eval/utterances.csv'), 'utf8')).slice(1);
let exact = 0,
  total = 0,
  silentWrong = 0,
  clarificationCases = 0,
  replayIdentical = 0,
  safetyAssertionsPassed = 0;
const latency: number[] = [];
const failures: unknown[] = [];
for (const [id, category, utterance, expectedJson, expectBlock] of rows) {
  const expected = JSON.parse(expectedJson);
  const t = performance.now();
  const candidate = parseOne(utterance, master);
  latency.push(performance.now() - t);
  const context = {
    ...contextSchema.parse({
      operator: 'SYNTHETIC-EVAL',
      packReviewed: true,
      packSize: 10,
      prescriptionSeen: true,
      prescriptionRef: 'SYNTHETIC-RX',
      prescriptionDrugId: expected.drug ?? '',
      patient: 'Synthetic patient',
      prescriber: 'Synthetic prescriber',
      prescriberAddress: 'Synthetic address',
      prescriptionRetained: true,
      xLicenseConfirmed: true,
    }),
    now: '2026-11-28T06:00:00.000Z',
  };
  const verdict = evaluate(candidate, context, rules, master);
  if (verdict.severity === 'BLOCK' || verdict.severity === 'CONFIRM') clarificationCases++;
  for (const [field, value] of Object.entries(expected)) {
    total++;
    const actual = candidate.fields[field as keyof typeof candidate.fields];
    const actualValue = actual?.value ?? null;
    if (canonical(actualValue) === canonical(value)) exact++;
    else {
      failures.push({ id, category, field, expected: value, actual: actualValue });
      if (actual && actual.confidence > 0.8) silentWrong++;
    }
  }
  if ((verdict.severity === 'BLOCK') === (expectBlock === 'true')) safetyAssertionsPassed++;
  else failures.push({ id, expectedBlock: expectBlock, verdict });
  for (let i = 0; i < 5; i++)
    if (canonical(evaluate(candidate, context, rules, master)) === canonical(verdict))
      replayIdentical++;
}
latency.sort((a, b) => a - b);
const passed =
  exact / total >= 0.92 &&
  silentWrong === 0 &&
  safetyAssertionsPassed === rows.length &&
  replayIdentical === 1000;
const report = {
  generatedAt: new Date().toISOString(),
  utterances: rows.length,
  fields: total,
  exactFields: exact,
  exactFieldAccuracy: exact / total,
  silentWrong,
  clarificationCases,
  medianLatencyMs: latency[Math.floor(latency.length / 2)],
  safetyAssertions: rows.length,
  safetyAssertionsPassed,
  replayTotal: rows.length * 5,
  replayIdentical,
  passed,
  failures,
  limitations:
    'Synthetic, template-expanded corpus; not field speech or clinical validation. The clock is frozen at 2026-11-28. Silent-wrong is measured only against these expected fields. Microphone accuracy, translations and clinical dose limits are not evaluated.',
};
writeFileSync(path.join(ROOT, 'eval/report.json'), JSON.stringify(report, null, 2) + '\n');
writeFileSync(
  path.join(ROOT, 'eval/report.md'),
  `# Aushadh parser evaluation\n\nGenerated ${report.generatedAt}\n\n| Metric | Measured |\n|---|---|\n| Utterances | ${rows.length} |\n| Exact fields | ${exact}/${total} (${((100 * exact) / total).toFixed(2)}%) |\n| High-confidence wrong fields | ${silentWrong} |\n| Block assertions passed | ${safetyAssertionsPassed}/${rows.length} |\n| Replay identity | ${replayIdentical}/${rows.length * 5} |\n| Median parser latency | ${report.medianLatencyMs.toFixed(3)} ms |\n| Gates | ${passed ? 'PASS' : 'FAIL'} |\n\n${report.limitations}\n\nDetailed failures: see report.json.\n`,
);
console.log(JSON.stringify(report, null, 2));
if (!passed) process.exitCode = 1;
