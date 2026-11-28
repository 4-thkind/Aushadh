import type { Context } from '../../../packages/core/types';
export const samples = [
  {
    label: 'Complete dispense',
    text: 'amoxyclav six two five batch b four four seven one expiry march twenty eight one strip',
  },
  { label: 'Missing expiry', text: 'amoxyclav six two five batch B4471 one strip' },
  {
    label: 'Prescription mismatch',
    text: 'amlodipine five batch A778 expiry March 2028 one strip',
  },
  {
    label: 'Hinglish quantity',
    text: 'metformin five hundred batch M104 expiry March 2028 dedh strip',
  },
  { label: 'H1 register', text: 'cefixime two hundred batch C204 expiry March 2028 one strip' },
  {
    label: 'Expired batch',
    text: 'paracetamol five hundred batch P100 expiry March 2025 one strip',
  },
];
export const initialContext: Omit<Context, 'now'> = {
  operator: '',
  patient: '',
  prescriber: '',
  prescriberAddress: '',
  prescriptionRef: '',
  prescriptionDrugId: '',
  prescriptionSeen: false,
  prescriptionRetained: false,
  xLicenseConfirmed: false,
  packReviewed: false,
  packSize: null,
  timesPerDay: null,
  durationDays: null,
  food: 'unspecified',
  language: 'en',
};
