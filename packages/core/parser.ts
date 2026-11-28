import { batchValue, isNumberWord, normalize, numberValue } from './numbers';
import { searchMaster } from './master';
import type { Candidate, Correction, Drug, Field, FieldName, Quantity } from './types';
type Token = { text: string; start: number; end: number };
const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const monthAliases: Record<string, number> = {
  जनवरी: 1,
  फरवरी: 2,
  मार्च: 3,
  अप्रैल: 4,
  मई: 5,
  जून: 6,
  जुलाई: 7,
  अगस्त: 8,
  सितंबर: 9,
  अक्टूबर: 10,
  नवंबर: 11,
  दिसंबर: 12,
};
const qtyUnits: Record<string, string> = {
  strip: 'strip',
  strips: 'strip',
  tablet: 'tablet',
  tablets: 'tablet',
  tab: 'tablet',
  tabs: 'tablet',
  goli: 'tablet',
  गोली: 'tablet',
  bottle: 'bottle',
  bottles: 'bottle',
  ml: 'ml',
  tube: 'tube',
  tubes: 'tube',
  vial: 'vial',
  vials: 'vial',
  capsule: 'capsule',
  capsules: 'capsule',
  sachet: 'sachet',
  sachets: 'sachet',
};
const marker = /\b(no|nahi|nahin|sorry|matlab|correction|actually|wait|ruko|i mean)\b|नहीं/iu;
export function parseOne(raw: string, master: Drug[], corrections: Correction[] = []): Candidate {
  const tokens: Token[] = [...raw.matchAll(/[\p{L}\p{M}\d]+(?:[./-][\p{L}\d]+)*/gu)].flatMap(
    (m) => {
      if (/^[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)+$/u.test(m[0]))
        return [...m[0].matchAll(/[\p{L}\p{M}]+/gu)].map((part) => ({
          text: normalize(part[0]),
          start: m.index! + part.index!,
          end: m.index! + part.index! + part[0].length,
        }));
      return [{ text: normalize(m[0]), start: m.index!, end: m.index! + m[0].length }];
    },
  );
  const c: Candidate = {
    raw,
    fields: {},
    candidates: [],
    superseded: [],
    orphans: [],
    issues: [],
    corrections: [],
  };
  const used = new Set<number>();
  function field<T>(
    value: T,
    a: number,
    b: number,
    rule: string,
    provenance: Field<T>['provenance'] = 'grammar',
    confidence = 0.98,
  ): Field<T> {
    return { value, span: [a, b], rule, provenance, confidence };
  }
  function assign(name: FieldName, f: Field<unknown>) {
    const previous = c.fields[name];
    if (previous) {
      const between = raw.slice(previous.span[1], f.span[0]);
      if (marker.test(between)) {
        c.superseded.push({ field: name, previous, replacement: f });
      } else if (JSON.stringify(previous.value) !== JSON.stringify(f.value)) {
        c.issues.push(`Conflicting ${name} values. Correct this field explicitly.`);
      }
    }
    (c.fields as Record<string, Field<unknown>>)[name] = f;
  }
  function claim(a: number, b: number) {
    tokens.forEach((t, i) => {
      if (t.start >= a && t.end <= b) used.add(i);
    });
  }
  // Match whole aliases only. Multiple lexical matches require an explicit correction.
  const hits: { drug: Drug; a: number; b: number; alias: string }[] = [];
  for (const drug of master) {
    for (const alias of [drug.name, ...drug.aliases]) {
      const escaped = alias.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, 'giu');
      for (const m of raw.matchAll(re))
        hits.push({ drug, a: m.index!, b: m.index! + m[0].length, alias });
    }
  }
  const unique = hits
    .filter(
      (h, i) =>
        !hits.some(
          (g, j) =>
            j !== i &&
            g.a <= h.a &&
            g.b >= h.b &&
            (g.b - g.a > h.b - h.a ||
              (j < i && g.drug.id === h.drug.id && g.a === h.a && g.b === h.b)),
        ),
    )
    .sort((a, b) => a.a - b.a);
  let ambiguousSpan: [number, number] | null = null;
  for (const h of unique) {
    const same = unique.filter((x) => x.a === h.a && x.b === h.b);
    if (same.length > 1) {
      c.candidates = [...new Set(same.map((x) => x.drug.id))];
      ambiguousSpan = [h.a, h.b];
      claim(h.a, h.b);
      continue;
    }
    if (c.candidates.length && ambiguousSpan && marker.test(raw.slice(ambiguousSpan[1], h.a))) {
      c.superseded.push({
        field: 'drug',
        previous: field(
          c.candidates.join(' / '),
          ...ambiguousSpan,
          'AMBIGUOUS_ALIAS',
          'master_lookup',
          0.4,
        ),
        replacement: field(h.drug.id, h.a, h.b, 'EXACT_DRUG_ALIAS', 'master_lookup'),
      });
      c.candidates = [];
    }
    assign('drug', field(h.drug.id, h.a, h.b, 'EXACT_DRUG_ALIAS', 'master_lookup'));
    claim(h.a, h.b);
  }
  if (c.candidates.length) delete c.fields.drug;
  if (!unique.length) {
    const phrase = tokens
      .filter((t) => !isNumberWord(t.text))
      .slice(0, 2)
      .map((t) => t.text)
      .join(' ');
    c.candidates = searchMaster(phrase, master)
      .filter((x) => x.score >= 0.55)
      .slice(0, 4)
      .map((x) => x.drug.id);
  }
  for (let i = 0; i < tokens.length; i++)
    if (/^(expiry|exp|expires|valid)$/.test(tokens[i].text)) {
      const a = i + 1;
      if (!tokens[a]) continue;
      let value: string | undefined;
      let end = a;
      const direct = tokens[a].text.match(/^(\d{1,2})[/-](\d{2}|\d{4})$/);
      const iso = tokens[a].text.match(/^(\d{4})-(\d{2})$/);
      if (direct || iso) {
        const month = Number(direct?.[1] ?? iso?.[2]);
        let year = Number(direct?.[2] ?? iso?.[1]);
        if (year < 100) year += 2000;
        if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100)
          value = `${year}-${String(month).padStart(2, '0')}`;
      } else {
        const m =
          monthAliases[tokens[a].text] ??
          months.findIndex((x) => x === tokens[a].text || x.slice(0, 3) === tokens[a].text) + 1;
        if (m > 0) {
          let year: number | null = null;
          for (let n = 1; n <= 4 && a + n < tokens.length; n++) {
            if (used.has(a + n) || !isNumberWord(tokens[a + n].text)) break;
            const tryYear = numberValue(
              tokens
                .slice(a + 1, a + n + 1)
                .map((t) => t.text)
                .join(' '),
            );
            if (
              tryYear !== null &&
              Number.isInteger(tryYear) &&
              ((tryYear >= 20 && tryYear <= 99) || (tryYear >= 2000 && tryYear <= 2100))
            ) {
              year = tryYear < 100 ? 2000 + tryYear : tryYear;
              end = a + n;
            }
          }
          if (year) value = `${year}-${String(m).padStart(2, '0')}`;
        }
      }
      if (value) {
        assign('expiry', field(value, tokens[a].start, tokens[end].end, 'EXPIRY_MONTH_YEAR'));
        claim(tokens[i].start, tokens[end].end);
      } else c.issues.push('Expiry must be an explicit month and year, for example March 2028.');
    }
  // Quantity recognition is independent of order; values require their own unit.
  for (let i = 0; i < tokens.length; i++)
    if (qtyUnits[tokens[i].text]) {
      let a = i - 1;
      while (a >= 0 && !used.has(a) && isNumberWord(tokens[a].text)) a--;
      a++;
      if (a === i) continue;
      const v = numberValue(
        tokens
          .slice(a, i)
          .map((t) => t.text)
          .join(' '),
      );
      if (v === null || v <= 0 || v > 200) {
        c.issues.push('Quantity is ambiguous or outside the supported range (0–200).');
        continue;
      }
      assign(
        'quantity',
        field<Quantity>(
          { amount: v, unit: qtyUnits[tokens[i].text] },
          tokens[a].start,
          tokens[i].end,
          'QUANTITY_EXPLICIT_UNIT',
        ),
      );
      claim(tokens[a].start, tokens[i].end);
    }
  for (let i = 0; i < tokens.length; i++)
    if (/^(batch|lot)$/.test(tokens[i].text)) {
      let a = i + 1,
        b = a;
      while (
        b < tokens.length &&
        !used.has(b) &&
        !/^(batch|lot|expiry|exp|expires|valid|no|sorry|wait|nahi|actually|correction|matlab)$/.test(
          tokens[b].text,
        )
      )
        b++;
      // A repeated correction can omit the keyword: batch B1, no B2.
      while (b > a && /^(and|haan|umm)$/.test(tokens[b - 1].text)) b--;
      if (b > a) {
        const v = batchValue(raw.slice(tokens[a].start, tokens[b - 1].end));
        if (v) {
          assign('batch', field(v, tokens[a].start, tokens[b - 1].end, 'BATCH_IDENTIFIER'));
          claim(tokens[i].start, tokens[b - 1].end);
        } else
          c.issues.push('Batch could not be read without guessing. Enter the pack identifier.');
      }
      // Resolve an elided repeat in the same batch clause: “batch B1, no wait, B2”.
      // A different slot already claimed by the grammar cannot become a batch correction.
      let cursor = b;
      while (
        cursor < tokens.length &&
        /^(no|sorry|wait|nahi|nahin|actually|correction|matlab|ruko|i|mean)$/.test(
          tokens[cursor].text,
        )
      )
        cursor++;
      if (
        cursor > b &&
        c.fields.batch &&
        cursor < tokens.length &&
        !used.has(cursor) &&
        !/^(batch|lot)$/.test(tokens[cursor].text)
      ) {
        let end = cursor;
        while (
          end < tokens.length &&
          !used.has(end) &&
          !/^(batch|lot|expiry|exp|expires|valid|no|sorry|wait|nahi|actually|correction|matlab)$/.test(
            tokens[end].text,
          )
        )
          end++;
        if (end > cursor) {
          const replacement = batchValue(raw.slice(tokens[cursor].start, tokens[end - 1].end));
          if (replacement) {
            assign(
              'batch',
              field(replacement, tokens[cursor].start, tokens[end - 1].end, 'BATCH_CORRECTION'),
            );
            claim(tokens[cursor].start, tokens[end - 1].end);
          }
        }
      }
    }
  // A strength must immediately follow the selected medicine and match its presentation.
  const selected = master.find((d) => d.id === c.fields.drug?.value);
  if (selected) {
    const h = unique.filter((h) => h.drug.id === selected.id).at(-1);
    if (h) {
      const start = tokens.findIndex((t) => t.start >= h.b);
      let end = start;
      while (end >= 0 && end < tokens.length && !used.has(end) && isNumberWord(tokens[end].text))
        end++;
      if (start >= 0 && end > start) {
        const v = numberValue(
          tokens
            .slice(start, end)
            .map((t) => t.text)
            .join(' '),
          'strength',
        );
        let suffix = '';
        if (tokens[end] && /^(mg|mcg|g|iu)$/.test(tokens[end].text)) {
          suffix = tokens[end].text;
          end++;
        }
        if (
          v !== null &&
          v === Number.parseFloat(selected.strength) &&
          (suffix === '' || selected.strength.toLowerCase().includes(suffix))
        ) {
          assign(
            'strength',
            field(
              selected.strength,
              tokens[start].start,
              tokens[end - 1].end,
              'STRENGTH_MATCHED_PRESENTATION',
            ),
          );
          claim(tokens[start].start, tokens[end - 1].end);
        } else
          c.issues.push(
            'Spoken strength does not match this catalog presentation. Select the correct presentation.',
          );
      }
      if (!c.fields.strength)
        c.fields.strength = field(
          selected.strength,
          h.a,
          h.b,
          'CATALOG_PRESENTATION',
          'master_lookup',
          0.7,
        );
      c.fields.form = field(selected.form, h.a, h.b, 'CATALOG_FORM', 'master_lookup', 0.7);
    }
  }
  tokens.forEach((t, i) => {
    if (!used.has(i) && (isNumberWord(t.text) || /\d/.test(t.text)) && t.text !== 'and')
      c.orphans.push({ text: raw.slice(t.start, t.end), span: [t.start, t.end] });
  });
  for (const correction of corrections) applyCorrection(c, correction, master);
  const correctedDrug = master.find((d) => d.id === c.fields.drug?.value);
  if (correctedDrug && c.fields.drug) {
    const base = c.fields.drug;
    if (!c.fields.strength)
      c.fields.strength = {
        ...base,
        value: correctedDrug.strength,
        rule: 'CATALOG_PRESENTATION',
        provenance: 'master_lookup',
        confidence: 0.7,
      };
    if (!c.fields.form)
      c.fields.form = {
        ...base,
        value: correctedDrug.form,
        rule: 'CATALOG_FORM',
        provenance: 'master_lookup',
        confidence: 0.7,
      };
  }
  return c;
}
export function applyCorrection(c: Candidate, correction: Correction, master: Drug[]) {
  const { field: name, value, reason } = correction;
  if (!value.trim() || !reason.trim())
    throw new Error('A correction requires a value and a reason.');
  let v: unknown = value.trim();
  if (name === 'drug') {
    const d = master.find((d) => d.id === v);
    if (!d) throw new Error('Select a catalog medicine.');
    c.candidates = [];
    delete c.fields.strength;
    delete c.fields.form;
  }
  if (name === 'expiry' && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))
    throw new Error('Use YYYY-MM for expiry.');
  if (name === 'batch' && !/^[a-z0-9][a-z0-9/-]{1,31}$/i.test(value))
    throw new Error('Use a 2–32 character batch identifier.');
  if (name === 'batch') v = value.toUpperCase();
  if (name === 'quantity') {
    const m = value.match(/^(\d+(?:\.\d+)?)\s+(strip|tablet|capsule|bottle|ml|tube|vial|sachet)$/);
    if (!m || Number(m[1]) <= 0 || Number(m[1]) > 200)
      throw new Error('Use a quantity and unit, for example 2 strip.');
    v = { amount: Number(m[1]), unit: m[2] };
  }
  const f: Field<unknown> = {
    value: v,
    span: [0, value.length],
    sourceText: value,
    provenance: 'human',
    rule: 'HUMAN_CORRECTION',
    confidence: 1,
  };
  const old = c.fields[name];
  if (old) c.superseded.push({ field: name, previous: old, replacement: f });
  (c.fields as Record<string, Field<unknown>>)[name] = f;
  c.corrections.push(correction);
  // Explicit correction of a slot resolves its grammar issue; numeric orphans still need acknowledgement.
  c.issues = c.issues.filter((x) => !x.toLowerCase().includes(name));
}
export function parseUtterance(raw: string, master: Drug[]): Candidate[] {
  return raw
    .split(/\b(?:next|aur)\b|\bअगला\b/iu)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => parseOne(x, master));
}
