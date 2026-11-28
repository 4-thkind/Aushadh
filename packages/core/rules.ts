import { canonical, sha256 } from './canonical';
import type { Candidate, Check, Context, Drug, RuleSet, Severity, Verdict } from './types';
export const rank: Record<Severity, number> = { ALLOW: 0, WARN: 1, CONFIRM: 2, BLOCK: 3 };
const invariantFloors: Record<string, Severity> = {
  COMPLETENESS: 'BLOCK',
  PARSE_INTEGRITY: 'BLOCK',
  PRESENTATION_MATCH: 'BLOCK',
  MASTER_UNVERIFIED: 'CONFIRM',
  PACK_SIZE: 'BLOCK',
  PRESCRIPTION_REQUIRED: 'BLOCK',
  PRESCRIPTION_MISMATCH: 'BLOCK',
  SCHEDULE_H1_REGISTER: 'BLOCK',
  SCHEDULE_X_RETENTION: 'BLOCK',
  EXPIRY: 'BLOCK',
  DIRECTIONS: 'WARN',
};
export function validateRuleSet(set: RuleSet) {
  if (set.engineVersion !== '1.0.0') throw new Error('Unsupported rule engine version');
  for (const [id, floor] of Object.entries(invariantFloors)) {
    const matches = set.rules.filter((r) => r.id === id);
    if (matches.length !== 1 || rank[matches[0].severity] < rank[floor])
      throw new Error(`Rule ${id} is absent, duplicated, or below its invariant severity floor`);
  }
}
export function ruleHash(set: RuleSet) {
  return sha256(canonical(set));
}
export function evaluate(
  candidate: Candidate,
  context: Context,
  set: RuleSet,
  master: Drug[],
): Verdict {
  validateRuleSet(set);
  const checks: Check[] = [];
  const f = candidate.fields;
  const drug = master.find((d) => d.id === f.drug?.value);
  const add = (
    id: string,
    ok: boolean,
    message: string,
    evidence: string[],
    overridable = false,
    pass = 'Check complete',
  ) => {
    const rule = set.rules.find((r) => r.id === id);
    if (!rule) throw new Error(`Rule ${id} missing`);
    checks.push({
      id,
      severity: ok ? 'ALLOW' : rule.severity,
      message: ok ? pass : message,
      evidence,
      citation: rule.citation,
      overridable,
    });
  };
  const missing = ['drug', 'batch', 'expiry', 'quantity'].filter((k) => !f[k as keyof typeof f]);
  if (!context.operator.trim()) missing.push('operator identity');
  add(
    'COMPLETENESS',
    !missing.length,
    `Provide ${missing.join(', ')} before recording.`,
    missing,
    false,
    'Required values captured',
  );
  const problems = [
    ...candidate.issues,
    ...candidate.orphans.map((o) => `Unassigned number: “${o.text}”`),
    ...(candidate.candidates.length ? ['Medicine needs an explicit selection.'] : []),
  ];
  add(
    'PARSE_INTEGRITY',
    !problems.length,
    problems.join(' '),
    ['raw', 'orphans', 'issues'],
    false,
    'No unresolved numeric values',
  );
  if (drug) {
    add(
      'PRESENTATION_MATCH',
      (!f.strength || f.strength.value === drug.strength) &&
        (!f.form || f.form.value === drug.form),
      'Strength or form differs from this catalog presentation. Choose the matching presentation.',
      ['strength', 'form'],
      false,
      'Strength and form match selected presentation',
    );
    add(
      'MASTER_UNVERIFIED',
      drug.verified || context.packReviewed,
      'Review the medicine, strength, form and schedule against the actual pack.',
      ['drug', 'strength', 'form'],
      false,
      'Pack presentation reviewed',
    );
    const qty = f.quantity?.value;
    const fractional =
      qty &&
      ['tablet', 'capsule', 'vial', 'bottle', 'tube', 'sachet'].includes(qty.unit) &&
      !Number.isInteger(qty.amount);
    const packCount = qty?.unit === 'strip' ? qty.amount * (context.packSize ?? 0) : qty?.amount;
    add(
      'PACK_SIZE',
      !fractional &&
        (qty?.unit !== 'strip' ||
          (!!context.packSize && context.packSize > 0 && Number.isInteger(packCount))),
      fractional
        ? 'Use a whole number for this dispensing unit.'
        : 'Enter tablets per strip from the pack; the resulting count must be a whole number.',
      ['quantity', 'packSize'],
      false,
      qty?.unit === 'strip'
        ? `${packCount} units from ${qty.amount} strip × ${context.packSize}`
        : 'Quantity unit recorded',
    );
    const rx =
      drug.schedule === 'OTC' ||
      (context.prescriptionSeen &&
        !!context.prescriptionRef.trim() &&
        !!context.prescriptionDrugId);
    add(
      'PRESCRIPTION_REQUIRED',
      rx,
      'Record the prescription reference and prescribed medicine, and confirm the prescription was seen.',
      ['prescriptionSeen', 'prescriptionRef', 'prescriptionDrugId'],
      false,
      drug.schedule === 'OTC'
        ? 'No prescription gate for this catalog entry'
        : 'Prescription reference captured',
    );
    add(
      'PRESCRIPTION_MISMATCH',
      !context.prescriptionDrugId || context.prescriptionDrugId === drug.id,
      `Spoken medicine is ${drug.name}; the prescription records ${context.prescriptionDrugDisplay ?? master.find((d) => d.id === context.prescriptionDrugId)?.name ?? context.prescriptionDrugId}.`,
      ['drug', 'prescriptionDrugId'],
      true,
      'Medicine agrees with prescription selection',
    );
    add(
      'SCHEDULE_H1_REGISTER',
      drug.schedule !== 'H1' ||
        (!!context.patient.trim() &&
          !!context.prescriber.trim() &&
          !!context.prescriberAddress.trim()),
      'Schedule H1 needs patient name, prescriber name and prescriber address.',
      ['patient', 'prescriber', 'prescriberAddress'],
      false,
      drug.schedule === 'H1' ? 'H1 register details complete' : 'H1 register not applicable',
    );
    add(
      'SCHEDULE_X_RETENTION',
      drug.schedule !== 'X' ||
        (context.prescriptionRetained &&
          context.xLicenseConfirmed &&
          !!context.patient.trim() &&
          !!context.prescriber.trim()),
      'Schedule X needs retained prescription, shop licence confirmation, patient and prescriber.',
      ['prescriptionRetained', 'xLicenseConfirmed', 'patient', 'prescriber'],
      false,
      drug.schedule === 'X' ? 'Retention and licence confirmed' : 'Schedule X not applicable',
    );
  }
  if (f.expiry) {
    const [year, month] = f.expiry.value.split('-').map(Number);
    const end = Date.UTC(year, month, 1) - 1;
    const now = Date.parse(context.now);
    const days = (end - now) / 86400000;
    add(
      'EXPIRY',
      Number.isFinite(end) && Number.isFinite(now) && days > set.expiryHorizonDays,
      days < 0
        ? 'This batch has expired.'
        : `Expiry is inside the ${set.expiryHorizonDays}-day shop horizon.`,
      ['expiry', 'now'],
      days >= 0,
      'Expiry is beyond the shop horizon',
    );
  }
  add(
    'DIRECTIONS',
    !!context.timesPerDay && !!context.durationDays,
    'No complete directions entered. The label will explicitly say directions were not recorded.',
    ['timesPerDay', 'durationDays'],
    false,
    'Pharmacist-entered directions only',
  );
  const severity = checks.reduce<Severity>(
    (v, x) => (rank[x.severity] > rank[v] ? x.severity : v),
    'ALLOW',
  );
  return {
    severity,
    checks,
    clarification:
      checks.find((x) => x.severity === 'BLOCK' || x.severity === 'CONFIRM')?.message ?? null,
    ruleSetHash: ruleHash(set),
  };
}
