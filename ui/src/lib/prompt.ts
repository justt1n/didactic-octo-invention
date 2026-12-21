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

/** Tags of a prompt, split at top-level commas: a weighted group "(a, b:1.2)" stays one item. */
function tagsOf(text: string): string[] {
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
  return out.map((t) => t.trim()).filter(Boolean)
}

/**
 * A prompt with each tag kept once, at its first place (case and spacing ignored). A weighted group stays whole; a
 * group whose tags were all seen goes. Its tags count as seen only at weight 1 or more: a plain repeat of a tag the
 * reveal phrase holds at 0.8 keeps its full weight.
 */
export function dedupeTags(text: string): string {
  const seen = new Set<string>()
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ')
  const out: string[] = []
  for (const t of tagsOf(text)) {
    const group = /^\((.*?)(?::([\d.]+))?\)$/s.exec(t)
    const keys = group ? tagsOf(group[1]).map(norm) : [norm(t)]
    if (keys.every((k) => seen.has(k))) continue
    if (!group || Number(group[2] ?? 1.1) >= 1) keys.forEach((k) => seen.add(k))
    out.push(t)
  }
  return out.join(', ')
}

/** Every composed positive prompt of a built graph filled in as plain text, each tag once. Hand-written ones stay as typed. */
export function flattenPrompts(g: Graph) {
  for (const [node, input] of [
    ['4', 'text'],
    ['63', 'text'],
    ['12', 'wildcard'],
  ])
    if (Array.isArray(g[node]?.inputs[input])) g[node].inputs[input] = dedupeTags(String(valueOf(g, g[node].inputs[input]) ?? ''))
}
