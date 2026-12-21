import type { AppConfig } from './graph'

/**
 * English sentence → comma tags, offline and instant (no text model): phrases the dictionary already knows are kept
 * whole ("looking at viewer", "from behind"), the rest is cut at punctuation, joining words and prepositions, then
 * trimmed of articles and pronouns. "A woman in a white hanfu stands on a misty cliff at dawn" →
 * "1girl, white hanfu, standing, misty cliff, dawn".
 */

// words a tag never starts or ends with
const STOP = new Set(
  (
    'a an the her his their its my your our this that these those there here she he they it i we you him them ' +
    'is are was were be been being am has have had does do did will would can could very so too just also really ' +
    'some any one each every both all of to as than then'
  ).split(' '),
)
const ARTICLE = new Set(['a', 'an', 'the'])
// words that end a tag: the text either side of them becomes separate tags
const CUT =
  /\b(?:and|with|while|who|whose|which|that|but|or|where|when|wearing|wears|wear|dressed in|in|on|at|under|by|near|beside|behind|over|above|below|through|across|against|into|onto|from|among|around|toward|towards|along|between|inside|outside|beneath|amid|during|before|after|for)\b/g
// third-person verbs → danbooru -ing form
const ING: Record<string, string> = {
  stands: 'standing',
  sits: 'sitting',
  lies: 'lying',
  kneels: 'kneeling',
  leans: 'leaning',
  walks: 'walking',
  runs: 'running',
  dances: 'dancing',
  holds: 'holding',
  looks: 'looking',
  gazes: 'gazing',
  smiles: 'smiling',
  laughs: 'laughing',
  cries: 'crying',
  floats: 'floating',
  flies: 'flying',
  reaches: 'reaching',
  raises: 'raising',
  turns: 'turning',
  rests: 'resting',
  sleeps: 'sleeping',
  bathes: 'bathing',
  swims: 'swimming',
  reads: 'reading',
  drinks: 'drinking',
  plays: 'playing',
  sings: 'singing',
  waits: 'waiting',
  crouches: 'crouching',
  squats: 'squatting',
  stretches: 'stretching',
  poses: 'posing',
  blushes: 'blushing',
  touches: 'touching',
  climbs: 'climbing',
  meditates: 'meditating',
  wields: 'wielding',
}
// plural-subject forms too ("two women sit"): stands → stand, touches → touch
for (const [k, v] of Object.entries(ING)) for (const base of [k.slice(0, -1), k.slice(0, -2)]) ING[base] ??= v
// a verb or a possessive starts a new tag: "hanfu stands" → "hanfu", "standing"; "lifting her hair" → "lifting", "hair"
const START = new RegExp(`\\b(?:${Object.keys(ING).join('|')}|her|his|their)\\b`, 'g')
const SUBJECT: [RegExp, string][] = [
  [/^(?:two|2) (?:young )?(?:women|girls|ladies)$/, '2girls'],
  [/^(?:three|3) (?:young )?(?:women|girls|ladies)$/, '3girls'],
  [/^(?:(?:young|beautiful|pretty|gorgeous|elegant|adult) )*(?:woman|girl|lady|female|maiden)$/, '1girl'],
]

/** every tag of the app's dictionary (builder options and bases), weights and parentheses dropped, longest first */
export function knownTags(cfg: AppConfig): string[] {
  const all = Object.values(cfg.builders).flatMap((b) => [b.base ?? '', ...b.attrs.flatMap((a) => a.options.map((o) => o.tags))])
  const tags = all
    .flatMap((t) => t.split(','))
    .map((t) =>
      t
        .replace(/[()[\]]|:\s*[\d.]+/g, '')
        .trim()
        .toLowerCase(),
    )
    // only phrases the cutting would break need protecting; others ("silver hair") stay free to keep their adjectives
    .filter((t) => new RegExp(CUT.source).test(t))
  return [...new Set(tags)].sort((a, b) => b.length - a.length)
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function sentenceToTags(text: string, known: string[] = []): string {
  let t = ` ${text
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[“”"]/g, '')} `
  // known phrases first, parked behind a marker so the cutting below cannot split them
  const kept: string[] = []
  for (const k of known) t = t.replace(new RegExp(`\\b${escape(k)}\\b`, 'g'), () => `,\u0000${kept.push(k) - 1}\u0000,`)
  const out = t
    .replace(CUT, ',')
    .replace(START, ',$&')
    .split(/[,.;:!?\n]+/)
    .map((chunk) => {
      // eslint-disable-next-line no-control-regex -- \u0000 marks a kept phrase
      const m = chunk.match(/\u0000(\d+)\u0000/)
      if (m) return kept[Number(m[1])]
      const words = chunk
        .replace(/[^a-z0-9\- ]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
      while (words.length && STOP.has(words[0])) words.shift()
      while (words.length && STOP.has(words[words.length - 1])) words.pop()
      const tag = words
        .filter((w) => !ARTICLE.has(w))
        .map((w) => ING[w] ?? w)
        .join(' ')
      return SUBJECT.find(([re]) => re.test(tag))?.[1] ?? tag
    })
    .filter(Boolean)
  return [...new Set(out)].join(', ')
}
