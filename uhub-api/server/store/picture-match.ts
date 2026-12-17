// README 22.035 (Salem 2026-12-17): careful name matching for "Fix WooCommerce pictures".
//
// WooCommerce products that are NOT linked to any uHub product still need pictures (Samira's Wares, the Sister Union posters, Zeena's
// Stickers…). This file finds, for each such WooCommerce product, the ONE uHub product it is, by name only, step by step from strict to
// less strict. A match counts only when exactly one uHub product fits at that step (or several that share the very same picture).
// Anything else is "unclear" and is never touched; the closest uHub name is shown so Salem can fix a name by hand.
// Pure functions: no database, no WordPress. Tests: tests/store-pictures-22035.test.mjs.

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"',
  hellip: '...', lt: '<', gt: '>', times: 'x', eacute: 'é', egrave: 'è', ntilde: 'ñ',
};

/** "Samira&#8217;s Wares &amp; More" → "Samira's Wares & More" (named and numbered HTML entities, twice for "&amp;amp;"). */
export function decodeEntities(text: string) {
  let out = String(text || '');
  for (let round = 0; round < 2; round += 1) {
    out = out
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => safeChar(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_m, dec) => safeChar(parseInt(dec, 10)))
      .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
  }
  return out;
}
const safeChar = (code: number) => (Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ');

/** The shared first step: entities decoded, accents and case gone, one kind of dash and quote, "10.50" = "10.5", shop prefix gone. */
export function plainName(name: string) {
  let text = decodeEntities(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  text = text.replace(/[‐-―−]/g, '-').replace(/[‘’‚‛′`´]/g, "'").replace(/[“”„‟″]/g, '"');
  text = text.replace(/'/g, ''); // "samira's" = "samiras"
  // "Samira's Wares: Black Shoes" → "Black Shoes" (a shop name in front, ending with "wares", "store" or "shop" and a colon)
  text = text.replace(/^\s*[a-z0-9 ]{1,40}\s(?:wares|store|shop)\s*[:\-–]\s*/, '');
  // numbers with zeros after the point: 10.50 → 10.5, 3.0 → 3
  text = text.replace(/(\d+)\.(\d*?)0+(?!\d)/g, (_m, whole, frac) => (frac ? `${whole}.${frac}` : whole));
  return text;
}

const tokens = (plain: string) => plain.split(/[^a-z0-9]+/).filter(Boolean);
/** The words without a first word "poster" or "posters" ("Poster- Sister Union #13" = "Sister Union #13"). */
const dropPoster = (words: string[]) => (words[0] === 'poster' || words[0] === 'posters' ? words.slice(1) : words);
/** Words split at letter↔number edges too ("2025classic" → 2025 classic), "sister union" = "sisterunion", "poster" left out. */
export function wordSet(plain: string) {
  const joined = plain.replace(/sister\s*-?\s*union/g, 'sisterunion');
  return tokens(joined.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')).filter(w => w !== 'poster' && w !== 'posters');
}

/** The match steps, strict first. Each turns a name into a key; equal keys = the same product at that step. */
export const MATCH_STEPS: { how: string; key: (plain: string) => string }[] = [
  { how: 'same name', key: plain => tokens(plain).join(' ') },
  { how: 'same name without spaces or signs', key: plain => tokens(plain).join('') },
  { how: 'same name without the word Poster in front', key: plain => dropPoster(tokens(plain)).join('') },
  { how: 'same words in another order', key: plain => [...wordSet(plain)].sort().join(' ') },
];

export type MatchCandidate = { id: number; name: string; picture: string };
export type MatchResult =
  | { kind: 'clear'; how: string; candidates: MatchCandidate[] }
  | { kind: 'unclear'; how: string; candidates: MatchCandidate[] }
  | { kind: 'none'; closest: { name: string; id: number; score: number } | null };

/** Word overlap of two names (0–1), for the "closest uHub name" hint only. */
export function nameSimilarity(a: string, b: string) {
  const x = new Set(wordSet(plainName(a)));
  const y = new Set(wordSet(plainName(b)));
  if (!x.size || !y.size) return 0;
  let same = 0;
  for (const w of x) if (y.has(w)) same += 1;
  return same / (x.size + y.size - same);
}

/** Builds the lookup once for all uHub products, then `match(name)` for each WooCommerce product. */
export function makeMatcher(uhub: MatchCandidate[]) {
  const indexes = MATCH_STEPS.map(step => {
    const map = new Map<string, MatchCandidate[]>();
    for (const p of uhub) {
      const k = step.key(plainName(p.name));
      if (k) map.set(k, [...(map.get(k) || []), p]);
    }
    return map;
  });
  return function match(name: string): MatchResult {
    const plain = plainName(name);
    for (let i = 0; i < MATCH_STEPS.length; i += 1) {
      const k = MATCH_STEPS[i].key(plain);
      const found = k ? indexes[i].get(k) || [] : [];
      if (!found.length) continue;
      const pictures = new Set(found.map(f => String(f.picture || '').trim()));
      if (found.length === 1 || pictures.size === 1) return { kind: 'clear', how: MATCH_STEPS[i].how, candidates: found };
      return { kind: 'unclear', how: MATCH_STEPS[i].how, candidates: found };
    }
    let closest: { name: string; id: number; score: number } | null = null;
    for (const p of uhub) {
      const score = nameSimilarity(name, p.name);
      if (score >= 0.5 && (!closest || score > closest.score)) closest = { name: p.name, id: p.id, score: Math.round(score * 100) / 100 };
    }
    return { kind: 'none', closest };
  };
}
