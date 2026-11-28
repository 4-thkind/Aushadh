import { describe, it, expect } from 'vitest';
import { parseOne, parseUtterance } from '../packages/core/parser';
import { numberValue, batchValue } from '../packages/core/numbers';
import { evaluate, ruleHash } from '../packages/core/rules';
import { canonical } from '../packages/core/canonical';
import { master, rules } from '../apps/server/src/config';
import { contextSchema } from '../apps/server/src/app';
const phrase =
  'amoxyclav six two five batch b four four seven one expiry march twenty eight one strip';
const context = {
  ...contextSchema.parse({
    operator: 'SYNTHETIC-OP',
    prescriptionSeen: true,
    prescriptionRef: 'TEST-RX',
    prescriptionDrugId: 'amoxyclav',
    packReviewed: true,
    packSize: 10,
  }),
  now: '2026-11-28T06:00:00.000Z',
};
describe('deterministic numbers and identifiers', () => {
  it.each([
    ['five hundred', 500],
    ['twenty eight', 28],
    ['dedh', 1.5],
    ['दो', 2],
    ['ढाई', 2.5],
    ['०३', 3],
    ['four hundred', 400],
  ])('%s evaluates to %s', (s, n) => expect(numberValue(s)).toBe(n));
  it('keeps number modes separate', () => {
    expect(numberValue('six two five', 'strength')).toBe(625);
    expect(numberValue('six two five')).toBeNull();
    expect(batchValue('b as in Bombay four four seven one')).toBe('B4471');
    expect(batchValue('b four thousand four hundred seventy one')).toBe('B4471');
  });
  it('rejects malformed arithmetic', () => {
    expect(numberValue('twenty eight one')).toBeNull();
    expect(numberValue('2028 one')).toBeNull();
    expect(numberValue('one banana')).toBeNull();
  });
  it('preserves zeroes in pack identifiers', () => {
    expect(batchValue('b zero zero one')).toBe('B001');
    expect(batchValue('b 0044')).toBe('B0044');
    expect(batchValue('0044')).toBe('0044');
  });
});
describe('traceable parsing', () => {
  it('parses the full demo with raw-source offsets', () => {
    const c = parseOne(phrase, master);
    expect(c.fields.batch?.value).toBe('B4471');
    expect(c.fields.expiry?.value).toBe('2028-03');
    expect(c.fields.quantity?.value).toEqual({ amount: 1, unit: 'strip' });
    expect(c.orphans).toEqual([]);
    for (const f of Object.values(c.fields)) {
      expect(c.raw.slice(...f.span).length).toBeGreaterThan(0);
      expect(['grammar', 'master_lookup', 'human']).toContain(f.provenance);
    }
  });
  it('does not select ambiguous aliases', () => {
    const c = parseOne('amlo one strip', master);
    expect(c.fields.drug).toBeUndefined();
    expect(c.candidates).toContain('amlodipine');
    expect(c.candidates).toContain('amitriptyline');
  });
  it('retains drug and quantity self corrections', () => {
    const c = parseOne(
      'amlo no amitriptyline twenty five batch T40 expiry March 2028 one strip',
      master,
    );
    expect(c.fields.drug?.value).toBe('amitriptyline');
    expect(c.superseded[0].field).toBe('drug');
    const q = parseOne('one strip sorry two strips cetirizine batch C40 expiry March 2028', master);
    expect(q.fields.quantity?.value.amount).toBe(2);
    expect(q.superseded[0].previous.value).toEqual({ amount: 1, unit: 'strip' });
  });
  it('handles the original spoken demo batch correction without repeating the keyword', () => {
    const raw =
      'amoxyclav six two five, batch b four four seven one — no wait, b four four seven two — expiry march twenty eight, one strip';
    const c = parseOne(raw, master);
    expect(c.fields.batch?.value).toBe('B4472');
    expect(c.superseded.find((s) => s.field === 'batch')?.previous.value).toBe('B4471');
    expect(c.orphans).toEqual([]);
    expect(c.issues).toEqual([]);
  });
  it('keeps orphan numbers and refuses absurd quantities', () => {
    const c = parseOne(
      'paracetamol five hundred batch P40 expiry March 2028 four hundred strips',
      master,
    );
    expect(c.fields.quantity).toBeUndefined();
    expect(c.orphans.length).toBeGreaterThan(0);
    expect(evaluate(c, context, rules, master).severity).toBe('BLOCK');
  });
  it('splits explicit item boundaries', () =>
    expect(parseUtterance(phrase + ' next ' + phrase, master)).toHaveLength(2));
  it('preserves raw offsets through hyphenated spoken strengths', () => {
    const c = parseOne(phrase.replace('six two five', 'six-two-five'), master);
    expect(c.fields.strength?.value).toBe('625 mg');
    expect(c.raw.slice(...c.fields.strength!.span)).toBe('six-two-five');
    expect(c.orphans).toEqual([]);
  });
  it('does not silently discard unidentified alphanumeric values', () => {
    const c = parseOne(phrase + ' Z998', master);
    expect(c.orphans.some((o) => o.text === 'Z998')).toBe(true);
  });
  it('records explicit human correction provenance', () => {
    const c = parseOne(phrase, master, [
      { field: 'batch', value: 'B4472', reason: 'Read from the actual pack' },
    ]);
    expect(c.fields.batch?.provenance).toBe('human');
    expect(c.fields.batch?.sourceText).toBe('B4472');
    expect(c.superseded[0].previous.value).toBe('B4471');
  });
});
describe('rules that refuse to guess', () => {
  it('fails closed when a configuration weakens an invariant', () => {
    const altered = structuredClone(rules);
    altered.rules.find((r) => r.id === 'COMPLETENESS')!.severity = 'ALLOW';
    expect(() => evaluate(parseOne(phrase, master), context, altered, master)).toThrow(
      'invariant severity floor',
    );
  });
  it('permits complete, reviewed recording context', () =>
    expect(evaluate(parseOne(phrase, master), context, rules, master).severity).toBe('WARN'));
  it('blocks each missing required field', () => {
    const c = parseOne(phrase, master);
    for (const field of ['drug', 'batch', 'expiry', 'quantity'] as const) {
      const changed = structuredClone(c);
      delete changed.fields[field];
      expect(evaluate(changed, context, rules, master).severity).toBe('BLOCK');
    }
  });
  it('compares the prescription exactly', () => {
    const v = evaluate(
      parseOne(phrase, master),
      { ...context, prescriptionDrugId: 'amitriptyline' },
      rules,
      master,
    );
    expect(v.checks.find((c) => c.id === 'PRESCRIPTION_MISMATCH')).toMatchObject({
      severity: 'BLOCK',
      overridable: true,
    });
  });
  it('requires prescriber address for H1', () => {
    const c = parseOne('cefixime two hundred batch C10 expiry March 2028 one strip', master);
    const v = evaluate(
      c,
      {
        ...context,
        prescriptionDrugId: 'cefixime',
        patient: 'Synthetic patient',
        prescriber: 'Synthetic doctor',
      },
      rules,
      master,
    );
    expect(v.checks.find((c) => c.id === 'SCHEDULE_H1_REGISTER')?.severity).toBe('BLOCK');
  });
  it('never overrides expired batches or missing fields', () => {
    const c = parseOne(phrase.replace('twenty eight', 'twenty five'), master);
    expect(evaluate(c, context, rules, master).checks.find((c) => c.id === 'EXPIRY')).toMatchObject(
      { severity: 'BLOCK', overridable: false },
    );
  });
  it('requires exact integer base units for fractional strips', () => {
    const c = parseOne('metformin five hundred batch M40 expiry March 2028 dedh strip', master);
    expect(
      evaluate(
        c,
        { ...context, prescriptionDrugId: 'metformin', packSize: 15 },
        rules,
        master,
      ).checks.find((c) => c.id === 'PACK_SIZE')?.severity,
    ).toBe('BLOCK');
  });
  it('replays bit identically with a passed clock', () => {
    const c = parseOne(phrase, master);
    const v = evaluate(c, context, rules, master);
    expect(canonical(evaluate(c, structuredClone(context), structuredClone(rules), master))).toBe(
      canonical(v),
    );
    expect(v.ruleSetHash).toBe(ruleHash(rules));
  });
});
