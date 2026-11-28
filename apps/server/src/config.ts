import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import YAML from 'yaml';
import { z } from 'zod';
import type { Drug, RuleSet } from '../../../packages/core/types';
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const rulesYaml = readFileSync(path.join(ROOT, 'data/rules/2026.11.1.yaml'), 'utf8');
export const rules = z
  .object({
    version: z.string(),
    engineVersion: z.literal('1.0.0'),
    expiryHorizonDays: z.number().int().min(0),
    rules: z.array(
      z.object({
        id: z.string(),
        severity: z.enum(['ALLOW', 'WARN', 'CONFIRM', 'BLOCK']),
        citation: z.string(),
      }),
    ),
  })
  .parse(YAML.parse(rulesYaml)) satisfies RuleSet;
export const master = z
  .array(
    z.object({
      id: z.string(),
      name: z.string(),
      aliases: z.array(z.string()),
      generic: z.string(),
      strength: z.string(),
      form: z.string(),
      packSize: z.number().nullable(),
      schedule: z.enum(['OTC', 'H', 'H1', 'X']),
      verified: z.boolean(),
      sources: z.array(z.string()),
      lasaPartners: z.array(z.string()),
    }),
  )
  .parse(
    JSON.parse(readFileSync(path.join(ROOT, 'data/master/entries.json'), 'utf8')),
  ) satisfies Drug[];
