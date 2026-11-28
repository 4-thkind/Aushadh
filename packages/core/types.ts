export type Provenance = 'grammar' | 'human' | 'master_lookup';
export interface Field<T = string> {
  value: T;
  span: [number, number];
  provenance: Provenance;
  rule: string;
  confidence: number;
  sourceText?: string;
}
export type FieldName = 'drug' | 'strength' | 'form' | 'batch' | 'expiry' | 'quantity';
export interface Quantity {
  amount: number;
  unit: string;
}
export interface Drug {
  id: string;
  name: string;
  aliases: string[];
  generic: string;
  strength: string;
  form: string;
  packSize: number | null;
  schedule: 'OTC' | 'H' | 'H1' | 'X';
  verified: boolean;
  sources: string[];
  lasaPartners: string[];
}
export interface Candidate {
  raw: string;
  fields: {
    drug?: Field;
    strength?: Field;
    form?: Field;
    batch?: Field;
    expiry?: Field;
    quantity?: Field<Quantity>;
  };
  candidates: string[];
  superseded: { field: FieldName; previous: Field<unknown>; replacement: Field<unknown> }[];
  orphans: { text: string; span: [number, number] }[];
  issues: string[];
  corrections: Correction[];
}
export interface Correction {
  field: FieldName;
  value: string;
  reason: string;
}
export interface Context {
  operator: string;
  patient: string;
  prescriber: string;
  prescriberAddress: string;
  prescriptionRef: string;
  prescriptionDrugId: string;
  prescriptionDrugDisplay?: string;
  prescriptionSeen: boolean;
  prescriptionRetained: boolean;
  xLicenseConfirmed: boolean;
  packReviewed: boolean;
  packSize: number | null;
  timesPerDay: number | null;
  durationDays: number | null;
  food: 'unspecified' | 'after' | 'before' | 'with';
  language: 'en' | 'hi';
  now: string;
}
export type Severity = 'ALLOW' | 'WARN' | 'CONFIRM' | 'BLOCK';
export interface Check {
  id: string;
  severity: Severity;
  message: string;
  evidence: string[];
  citation: string;
  overridable: boolean;
}
export interface Verdict {
  severity: Severity;
  checks: Check[];
  clarification: string | null;
  ruleSetHash: string;
}
export interface RuleSet {
  version: string;
  engineVersion: string;
  expiryHorizonDays: number;
  rules: { id: string; severity: Severity; citation: string }[];
}
export interface Override {
  reason: string;
  operator: string;
  confirmed: boolean;
  ruleIds: string[];
}
export interface RecordPayload {
  id: string;
  type: 'DISPENSE' | 'RETRACT';
  createdAt: string;
  operator: string;
  candidate?: Candidate;
  context?: Context;
  drug?: Drug;
  verdict?: Verdict;
  override?: Override | null;
  targetId?: string;
  reason?: string;
  idempotencyKey: string;
}
export interface LedgerRow {
  sequence: number;
  payload: RecordPayload;
  prevHash: string;
  rowHash: string;
  retracted?: boolean;
}
export const ENGINE_VERSION = '1.0.0';
