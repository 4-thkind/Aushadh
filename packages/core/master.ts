import { doubleMetaphone } from 'double-metaphone';
import type { Drug } from './types';
export function similarity(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = saved;
    }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}
export function searchMaster(q: string, master: Drug[]) {
  const query = q.trim().toLowerCase();
  return master
    .map((d) => ({
      drug: d,
      score: Math.max(
        ...[d.name, ...d.aliases, d.generic].map((a) => {
          const s = a.toLowerCase();
          if (s.includes(query)) return 1;
          const phonetic = doubleMetaphone(s).some((k) => k && doubleMetaphone(query).includes(k))
            ? 1
            : 0;
          return 0.65 * similarity(query, s) + 0.35 * phonetic;
        }),
      ),
    }))
    .filter((x) => x.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
}
