import type { Graph, Link } from './graph'

/** ComfyMathExpression's functions, as many as the app's own expressions (reveal tier and weights) use. */
const MATH = { int: Math.trunc, round: (x: number, n = 0) => Number(x.toFixed(n)), min: Math.min, max: Math.max, abs: Math.abs }

/** What an input of a built graph comes to when ComfyUI runs it: string and number nodes followed, formats filled. */
export function valueOf(g: Graph, v: unknown, seen = 0): unknown {
  if (!Array.isArray(v) || typeof v[0] !== 'string') return v
  const n = g[v[0]]
  if (!n || seen > 50) return ''
  const i = n.inputs
  const arg = (k: string) => valueOf(g, i[k], seen + 1)
  switch (n.class_type) {
    case 'PrimitiveString':
    case 'PrimitiveStringMultiline':
    case 'PrimitiveInt':
    case 'PrimitiveFloat':
      return i.value
    case 'StringFormat':
      return String(i.f_string ?? '').replace(/\{(\w+)\}/g, (_, k: string) => String(arg(`values.${k}`) ?? ''))
    case 'ImpactStringSelector':
      return String(i.strings ?? '').split('\n')[Number(arg('select'))] ?? ''
    case 'ComfyMathExpression': {
      const names = Object.keys(i).filter((k) => k.startsWith('values.'))
      try {
        // the expression comes from app.json / lib/reveal.ts, not from a form
        const f = new Function(...Object.keys(MATH), ...names.map((k) => k.slice(7)), `return (${i.expression})`)
        return f(...Object.values(MATH), ...names.map((k) => Number(arg(k))))
      } catch {
        return ''
      }
    }
  }
  return ''
}

/** Text a conditioning link was encoded from, through the inpaint node of an edit. */
function encoded(g: Graph, l: unknown): string {
  if (!Array.isArray(l)) return ''
  const n = g[(l as Link)[0]]
  if (n?.class_type === 'CLIPTextEncode') return String(valueOf(g, n.inputs.text) ?? '')
  if (n?.class_type === 'InpaintModelConditioning') return encoded(g, n.inputs[(l as Link)[1] === 1 ? 'negative' : 'positive'])
  return ''
}

/** Sampling passes of the app's workflow, in run order. */
const PASSES: [string, string][] = [
  ['7', 'Pass đầu'],
  ['85', 'Sửa vùng'],
  ['9', 'Hires'],
  ['12', 'Sửa mặt'],
]

/** One distinct prompt text and the passes that use it. */
export type PromptUse = { text: string; passes: string[] }

/** The positive and negative prompts a built graph sends, each distinct text once with the passes using it. */
export function promptsOf(g: Graph): { positive: PromptUse[]; negative: PromptUse[] } {
  const group = (pairs: [string, string][]) => {
    const out: PromptUse[] = []
    for (const [text, pass] of pairs) {
      const u = out.find((x) => x.text === text)
      if (u) u.passes.push(pass)
      else out.push({ text, passes: [pass] })
    }
    return out
  }
  const live = PASSES.filter(([id]) => g[id])
  return {
    // FaceDetailer prompts with its wildcard text when it has one
    positive: group(live.map(([id, pass]) => [String(valueOf(g, g[id].inputs.wildcard) ?? '') || encoded(g, g[id].inputs.positive), pass])),
    negative: group(live.map(([id, pass]) => [encoded(g, g[id].inputs.negative), pass])),
  }
}

/** A prompt cut at top-level commas, pieces as typed: a weighted group "(a, b:1.2)" stays one piece. */
function piecesOf(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++
    else if ((ch === ')' || ch === ']') && depth > 0) depth--
    if (ch === ',' && depth === 0) (out.push(cur), (cur = ''))
    else cur += ch
  }
  out.push(cur)
  return out
}

/** Tags of a prompt, split at top-level commas: a weighted group "(a, b:1.2)" stays one item. */
const tagsOf = (text: string) =>
  piecesOf(text)
    .map((t) => t.trim())
    .filter(Boolean)
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ')
const GROUP = /^\((.*?)(?::([\d.]+))?\)$/s
/** The tags one item stands for, and whether they count as seen (a group under weight 1 does not). */
function keysOf(t: string): { keys: string[]; counts: boolean } {
  const group = GROUP.exec(t)
  return group ? { keys: tagsOf(group[1]).map(norm), counts: Number(group[2] ?? 1.1) >= 1 } : { keys: [norm(t)], counts: true }
}

/**
 * A prompt with each tag kept once, at its first place (case and spacing ignored). A weighted group stays whole; a
 * group whose tags were all seen goes. Its tags count as seen only at weight 1 or more: a plain repeat of a tag the
 * reveal phrase holds at 0.8 keeps its full weight.
 */
export function dedupeTags(text: string): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of tagsOf(text)) {
    const { keys, counts } = keysOf(t)
    if (keys.every((k) => seen.has(k))) continue
    if (counts) keys.forEach((k) => seen.add(k))
    out.push(t)
  }
  return out.join(', ')
}

/** Tags a prompt already holds, the way dedupeTags counts them. */
export function tagSet(text: string): Set<string> {
  const seen = new Set<string>()
  for (const t of tagsOf(text)) {
    const { keys, counts } = keysOf(t)
    if (counts) keys.forEach((k) => seen.add(k))
  }
  return seen
}

/**
 * Tags that set who the character is (hair, eyes, face, skin, ears, age): a prompt copied from the web carries its own,
 * which fight the saved character. Shot words like "face focus" are not about the face itself.
 */
const FACE =
  /\b(hair|bangs|fringe|ponytails?|twintails|twin tails|braids?|braided|sidelocks|ahoge|updo|hair bun|eyes|eye|pupils|eyelashes|eyebrows|eyeliner|eyeshadow|heterochromia|lips|lipstick|makeup|freckles|mole|face|skin|complexion|ears|mature (female|woman)|young (woman|girl)|milf)\b/i
export const isFaceTag = (t: string) => FACE.test(t) && !/\bface focus\b/i.test(t)

/** A piece of a prompt as typed: `dup` = its tags are all in `seen` or earlier in the text, `face` = isFaceTag. */
export type TagMark = { text: string; dup?: boolean; face?: boolean }

/** The prompt cut into pieces that join back to the exact text, each tag marked. */
export function markTags(text: string, seen: Set<string>): TagMark[] {
  const known = new Set(seen)
  const out: TagMark[] = []
  piecesOf(text).forEach((p, i) => {
    if (i) out.push({ text: ',' })
    const core = p.trim()
    if (!core) return void out.push({ text: p })
    const at = p.indexOf(core)
    const { keys, counts } = keysOf(core)
    const dup = keys.every((k) => known.has(k))
    if (counts) keys.forEach((k) => known.add(k))
    out.push({ text: p.slice(0, at) }, { text: core, dup, face: keys.some(isFaceTag) }, { text: p.slice(at + core.length) })
  })
  return out.filter((m) => m.text)
}

/** The prompt without its face tags (inside a weighted group too), and the tags taken out. */
export function stripFace(text: string): { text: string; removed: string[] } {
  const removed: string[] = []
  const kept = tagsOf(text).flatMap((t) => {
    const group = GROUP.exec(t)
    const inner = group ? tagsOf(group[1]) : [t]
    const rest = inner.filter((x) => !isFaceTag(x) || (removed.push(x), false))
    if (rest.length === inner.length) return [t]
    if (!rest.length) return []
    return [group ? `(${rest.join(', ')}${group[2] ? `:${group[2]}` : ''})` : rest.join(', ')]
  })
  return { text: kept.join(', '), removed }
}

/** The prompt with the tags markTags flags as dup taken out. */
export const dropDups = (text: string, seen: Set<string>) =>
  markTags(text, seen)
    .filter((m) => m.text.trim() && m.text !== ',' && !m.dup)
    .map((m) => m.text)
    .join(', ')

/** Every composed positive prompt of a built graph filled in as plain text, each tag once. Hand-written ones stay as typed. */
export function flattenPrompts(g: Graph) {
  for (const [node, input] of [
    ['4', 'text'],
    ['63', 'text'],
    ['12', 'wildcard'],
  ])
    if (Array.isArray(g[node]?.inputs[input])) g[node].inputs[input] = dedupeTags(String(valueOf(g, g[node].inputs[input]) ?? ''))
}
