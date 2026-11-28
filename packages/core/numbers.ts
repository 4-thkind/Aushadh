const words: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  char: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  pachas: 50,
  dedh: 1.5,
  dhai: 2.5,
  adha: 0.5,
  sawa: 1.25,
  paune: 0.75,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  डेढ़: 1.5,
  ढाई: 2.5,
  बीस: 20,
  पच्चीस: 25,
  आधा: 0.5,
};
export function normalize(s: string) {
  return s.toLowerCase().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
}
export function isNumberWord(s: string) {
  return (
    normalize(s) in words ||
    /^(hundred|thousand|sau|hazaar|and|point)$/.test(s) ||
    /^\d+(\.\d+)?$/.test(normalize(s))
  );
}
export function numberValue(
  input: string,
  mode: 'value' | 'identifier' | 'strength' = 'value',
): number | null {
  const s = normalize(input).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const tokens = s.split(/[\s-]+/).filter((x) => x && x !== 'and');
  if (!tokens.length || tokens.some((x) => !isNumberWord(x))) return null;
  if (tokens.length > 1 && tokens.some((t) => /^\d/.test(t) && Number(t) >= 10)) return null;
  const ns = tokens.map((t) => words[t] ?? (/^\d/.test(t) ? Number(t) : NaN));
  if (ns.every((n) => Number.isInteger(n) && n >= 0 && n <= 9)) {
    if (tokens.length === 1) return ns[0];
    return mode === 'identifier' || mode === 'strength' ? Number(ns.join('')) : null;
  }
  if (tokens.includes('point')) {
    const at = tokens.indexOf('point');
    const a = numberValue(tokens.slice(0, at).join(' '));
    const b = tokens.slice(at + 1).map((x) => words[x] ?? Number(x));
    return a !== null && b.length && b.every((n) => n >= 0 && n <= 9)
      ? Number(`${a}.${b.join('')}`)
      : null;
  }
  let total = 0,
    current = 0,
    previous = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^(hundred|sau)$/.test(t)) {
      if (current < 1 || current > 9) return null;
      current *= 100;
      previous = 100;
    } else if (/^(thousand|hazaar)$/.test(t)) {
      if (current < 1) return null;
      total += current * 1000;
      current = 0;
      previous = 1000;
    } else {
      const n = ns[i];
      if (!Number.isFinite(n)) return null;
      if (previous >= 0 && previous < 10) return null;
      if (previous >= 20 && previous < 100 && n >= 10) return null;
      current += n;
      previous = n;
    }
  }
  return total + current;
}
export function batchValue(input: string): string | null {
  const clean = normalize(input)
    .replace(/([a-z])\s+as\s+in\s+\p{L}+/gu, '$1')
    .trim();
  const ts = clean.split(/[\s,]+/).filter(Boolean);
  let result = '';
  let pending: string[] = [];
  const flush = () => {
    if (!pending.length) return true;
    const digitValues = pending.map((t) => numberValue(t));
    if (pending.every((t) => /^\d+$/.test(t))) {
      result += pending.join('');
      pending = [];
      return true;
    }
    if (digitValues.every((n) => n !== null && Number.isInteger(n) && n >= 0 && n <= 9)) {
      result += digitValues.join('');
      pending = [];
      return true;
    }
    const n = numberValue(pending.join(' '), 'identifier');
    pending = [];
    if (n === null) return false;
    result += String(n);
    return true;
  };
  for (const t of ts) {
    if (isNumberWord(t)) {
      pending.push(t);
      continue;
    }
    if (!flush()) return null;
    if (!/^[a-z0-9][a-z0-9/-]*$/.test(t)) return null;
    if (t.length > 1 && !/\d/.test(t)) return null;
    result += t;
  }
  if (!flush()) return null;
  return result.length >= 2 && result.length <= 32 ? result.toUpperCase() : null;
}
