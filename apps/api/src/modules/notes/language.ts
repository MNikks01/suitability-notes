/** Wording that promises an outcome. Advice may describe expected returns, never promise them. */
const PROMISES: [RegExp, string][] = [
  [/\bguarantee(?:s|d)?\b/gi, "promises a result"],
  [/\brisk[- ]free\b|\bno risk\b|\bwithout (?:any )?risk\b/gi, "says there is no risk"],
  [/\bcan(?:'|’|no)t (?:lose|go wrong)\b|\bsure thing\b|\bsafe bet\b/gi, "says it cannot fail"],
  [
    /\b(?:will|you'll|you’ll|going to)\s+(?:\w+\s+){0,3}?(?:earn|see|get|return|make|gain|grow|double)\b[^.\n]{0,40}?\d+(?:\.\d+)?\s?%/gi,
    "promises a return",
  ],
  [/\bprotected from (?:any )?loss(?:es)?\b/gi, "says losses cannot happen"],
];

export interface Finding {
  phrase: string;
  why: string;
}

/** Each promising phrase in the text, once. */
export function findPromises(text: string): Finding[] {
  const seen = new Set<string>();
  const found: Finding[] = [];
  for (const [re, why] of PROMISES)
    for (const m of text.matchAll(re)) {
      const phrase = m[0].trim();
      if (seen.has(phrase.toLowerCase())) continue;
      seen.add(phrase.toLowerCase());
      found.push({ phrase, why });
    }
  return found;
}
