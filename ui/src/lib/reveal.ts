import type { AppConfig, Graph, Values } from './graph'
import { valueOf } from './prompt'

/**
 * "Độ gợi cảm" (reveal) scale: level -> tier -> prompt weight, and the workflow nodes that carry it.
 * Defaults live in app.json "reveal"; the Settings page saves an edited copy to user/default/xianxia_reveal.json,
 * which replaces it (App.tsx). Mapping and how to add tiers: ../../../docs/REVEAL.md
 */
export type RevealTier = {
  label: string
  /** last level of this tier; the next tier starts at to + 1. The last tier also covers every level above. */
  to: number
  /** tags added to the prompt at this tier */
  tags: string
}

export type RevealConfig = {
  tiers: RevealTier[]
  /** level whose weight is exactly 1.0 */
  pivot: number
  /** weight ceiling of the hires and face passes: above ~1.3 SDXL burns colour and melts fabric */
  max_weight: number
  /** weight ceiling of the first (layout) pass, so a strong level cannot take over pose and scene */
  base_cap: number
}

/** Workflow nodes the scale writes to; see docs/REVEAL.md for the full chain. */
export const REVEAL_NODES = { level: '20', tier: '21', weight: '22', tags: '23', gain: '47', baseWeight: '60' } as const

const round2 = (x: number) => Math.round(x * 100) / 100

/**
 * Minor-related words: always in the negative, never allowed in a positive prompt, whatever app.json or Settings say.
 * Read at page load from config/minor_words.json (route /xianxia/minor_words.json, App.tsx), so an edit applies on
 * reload. Nothing works before it is loaded: a missing or broken list stops the app instead of running unfiltered.
 */
export type MinorWords = { negative: string[]; positive: string[] }
// ponytail: word list, not a classifier; a misspelling or a synonym not listed here still gets through
let minor: { block: string; re: RegExp } | null = null

const minorRe = (positive: string[]) => new RegExp(`\\b(?:${positive.join('|')})(?:-like)?\\b`, 'gi')

/** Problems with a minor word list, worded for the person editing the file; empty when it is usable. */
export function minorWordsErrors(w: unknown): string[] {
  const list = (k: string) => {
    const v = (w as Record<string, unknown> | null)?.[k]
    return Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x.trim()) ? (v as string[]) : null
  }
  const [negative, positive] = [list('negative'), list('positive')]
  const errs: string[] = []
  if (!negative) errs.push('"negative" phải là danh sách chuỗi, không rỗng.')
  if (!positive) errs.push('"positive" phải là danh sách chuỗi, không rỗng.')
  if (!negative || !positive) return errs
  positive.forEach((p, i) => {
    try {
      if (new RegExp(`^(?:${p})$`).test('')) errs.push(`positive dòng ${i + 1} ("${p}") khớp cả chuỗi rỗng.`)
    } catch (e) {
      errs.push(`positive dòng ${i + 1} ("${p}") không phải regex hợp lệ: ${(e as Error).message}`)
    }
  })
  if (errs.length) return errs
  const re = minorRe(positive)
  // every negative word must also be cut from positives, so the two lists cannot drift apart
  for (const n of negative) if (plain(n).replace(re, '').trim()) errs.push(`negative "${n}" không khớp dòng nào trong positive.`)
  return errs
}

/** Use this list from now on; throws with every problem when it is not usable. */
export function setMinorWords(w: unknown) {
  const errs = minorWordsErrors(w)
  if (errs.length) throw new Error(`config/minor_words.json: ${errs.join(' ')}`)
  const { negative, positive } = w as MinorWords
  minor = { block: negative.join(', '), re: minorRe(positive) }
}

const loaded = () => {
  if (!minor) throw new Error('Chưa nạp config/minor_words.json')
  return minor
}

/** The negative block (config "negative"), as appended to every negative prompt. */
export const minorBlock = () => loaded().block
/** Words that make the subject an adult; a negative must not carry them, or it would cancel the adult anchors. */
const ADULT_WORDS = /\b(?:adults?|mature|wom[ae]n|grown(?:[ -]?ups?)?)\b/gi

/**
 * Text as matched: danbooru `_` read as spaces (`flat_chest`), wildcard syntax (`{lo|lo}li`, `__file__`) dropped so
 * FaceDetailer cannot expand split words back together. The app never uses wildcards.
 */
const plain = (text: string) => text.replace(/_/g, ' ').replace(/[{}|]/g, '')

/** Commas and empty `(:1.2)` groups left behind by cut words tidied away. */
const tidy = (text: string) =>
  text
    .replace(/ {2,}/g, ' ')
    .replace(/\(\s*,?\s*/g, '(')
    .replace(/\s*,\s*:/g, ':')
    .replace(/\(\s*:[\d.]+\)/g, '')
    .replace(/\s*,(\s*,)+/g, ',')
    .replace(/^\s*,\s*|\s*,\s*$/g, '')
    .trim()

/** Minor-related words found in a positive prompt text (lower case, each once). */
export const minorWordsIn = (text: string) => [...new Set((plain(text).match(loaded().re) ?? []).map((w) => w.toLowerCase()))]

/** Positive prompt text, plain (see above), with minor-related words cut out. */
export const withoutMinorWords = (text: string) => tidy(plain(text).replace(loaded().re, ''))

/**
 * Last pass over a finished graph, whatever wrote its prompts (fields, catalog, toggles, transforms, previews): every
 * text the model reads as a positive loses minor words, every negative carries the block. A clean text is left as is.
 */
export function guardGraph(g: Graph) {
  const neg = new Set<string>()
  const used = new Set<string>()
  for (const n of Object.values(g)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) used.add(String(v[0]))
  for (const n of Object.values(g)) if (Array.isArray(n.inputs.negative)) neg.add(String(n.inputs.negative[0]))
  // an inpaint node passes its negative through: the encoder behind it is the negative
  for (const id of [...neg]) {
    const l = g[id]?.class_type === 'InpaintModelConditioning' ? g[id].inputs.negative : null
    if (Array.isArray(l)) neg.add(String(l[0]))
  }
  for (const [id, n] of Object.entries(g)) {
    // an encoder nothing reads (its pass toggled off) never runs: ComfyUI only executes what feeds an output
    const key = n.class_type === 'CLIPTextEncode' ? (used.has(id) ? 'text' : null) : 'wildcard' in n.inputs ? 'wildcard' : null
    if (!key) continue
    const text = String(valueOf(g, n.inputs[key]) ?? '')
    if (key === 'text' && neg.has(id)) {
      if (!text.includes(minorBlock())) n.inputs.text = [text, minorBlock()].filter(Boolean).join(', ')
    } else if (minorWordsIn(text).length) n.inputs[key] = withoutMinorWords(text)
  }
}

/** A negative without adult words, so it cannot cancel the adult anchors of the positive. */
const withoutAdultWords = (text: string) => tidy(plain(text).replace(ADULT_WORDS, ''))

/** Problems with a tier list, worded for the person editing it; empty when it is usable. */
export function revealErrors(tiers: RevealTier[], levelMax: number): string[] {
  const errs: string[] = []
  if (tiers.length < 2) errs.push('Cần ít nhất 2 bậc.')
  tiers.forEach((t, i) => {
    const n = `Bậc ${i}`
    if (!t.label.trim()) errs.push(`${n}: chưa có tên.`)
    if (!t.tags.trim()) errs.push(`${n}: chưa có tag.`)
    const banned = minorWordsIn(t.tags)
    if (banned.length) errs.push(`${n}: tag có từ bị cấm (${banned.join(', ')}).`)
    if (!Number.isInteger(t.to) || t.to < 1) errs.push(`${n}: "đến mức" phải là số nguyên từ 1.`)
    else if (i > 0 && t.to <= tiers[i - 1].to) errs.push(`${n}: "đến mức" phải lớn hơn bậc trước (${tiers[i - 1].to}).`)
    else if (t.to > levelMax) errs.push(`${n}: "đến mức" vượt thang (${levelMax}).`)
  })
  return errs
}

/** Top of the level slider (field "level" max). */
export const levelMaxOf = (app: AppConfig) => Number(app.fields.find((f) => f.id === 'level')?.max ?? 100)

export class RevealScale {
  readonly cfg: RevealConfig
  readonly lock: AppConfig['negative_locked']
  readonly fields: AppConfig['fields']
  readonly gainDefault: number
  readonly levelMax: number

  constructor(app: AppConfig) {
    this.cfg = app.reveal
    this.lock = app.negative_locked
    this.fields = app.fields
    this.gainDefault = Number(app.fields.find((f) => f.id === 'reveal_gain')?.default ?? 1)
    this.levelMax = levelMaxOf(app)
    const errs = revealErrors(this.cfg.tiers, this.levelMax)
    if (errs.length) throw new Error(`reveal: ${errs.join(' ')}`)
  }

  get tiers() {
    return this.cfg.tiers
  }

  get tierCount() {
    return this.cfg.tiers.length
  }

  /** Levels above which the next tier starts (every tier's `to` but the last). */
  get thresholds() {
    return this.cfg.tiers.slice(0, -1).map((t) => t.to)
  }

  /** 0-based tier of a level: how many thresholds it is above. */
  tierOf(level: number) {
    return this.thresholds.filter((t) => level > t).length
  }

  labelOf(level: number) {
    return this.cfg.tiers[this.tierOf(level)].label
  }

  /** First and last level of tier i as designed; the last tier also takes every level above its `to`. */
  range(i: number): [number, number] {
    return [i === 0 ? 1 : this.cfg.tiers[i - 1].to + 1, this.cfg.tiers[i].to]
  }

  /** Level a tier button jumps to: the middle of its designed range. */
  pick(i: number) {
    const [lo, hi] = this.range(i)
    return Math.round((lo + hi) / 2)
  }

  /** Weight of the reveal phrase in the hires and face passes. Mirrors node 22. */
  weight(level: number, gain = this.gainDefault) {
    return round2(Math.min(this.cfg.max_weight, Math.max(0.1, 1 + ((level - this.cfg.pivot) * gain) / 100)))
  }

  /** Weight in the first (layout) pass. Mirrors node 60. */
  baseWeight(level: number, gain = this.gainDefault) {
    return Math.min(this.weight(level, gain), this.cfg.base_cap)
  }

  /** Node 21: tier index from the level (a). */
  tierExpression() {
    return this.thresholds.map((t) => `int(a > ${t})`).join(' + ')
  }

  /** Node 22: weight from level (a) and strength (b). */
  weightExpression() {
    const { pivot, max_weight } = this.cfg
    return `round(min(${max_weight}, max(0.1, 1 + (a - ${pivot}) * b / 100)), 2)`
  }

  /** Node 23: one line of tags per tier (a line break inside a tier's tags would shift every tier after it). */
  tagLines() {
    return this.cfg.tiers.map((t) => t.tags.replace(/\s*\n\s*/g, ' ').trim()).join('\n')
  }

  /** Text appended to every negative: the minor block from code, then app.json's own list. */
  lockText() {
    return [minorBlock(), this.lock.text.trim()].filter(Boolean).join(', ')
  }

  /**
   * Write the scale into a built graph: tier pick, tags, weights, and the locked negative. The lock goes last so no
   * form value can drop it, and weighs as much as the reveal phrase of its pass so a high level cannot outweigh it.
   */
  applyTo(g: Graph, values: Values) {
    const n = REVEAL_NODES
    if (g[n.tier]) g[n.tier].inputs.expression = this.tierExpression()
    if (g[n.tags]) g[n.tags].inputs.strings = this.tagLines().split('\n').map(withoutMinorWords).join('\n')
    // positive prompt boxes (everything typed but the negative) lose wildcard syntax and minor-related words
    for (const f of this.fields)
      if (f.type === 'textarea' && f.id !== 'negative')
        for (const t of f.targets ?? []) {
          const i = t.indexOf('.')
          const [node, input] = [t.slice(0, i), t.slice(i + 1)]
          if (typeof g[node]?.inputs[input] === 'string') g[node].inputs[input] = withoutMinorWords(g[node].inputs[input] as string)
        }
    if (g[n.weight]) g[n.weight].inputs.expression = this.weightExpression()
    if (g[n.baseWeight]) g[n.baseWeight].inputs.expression = `min(a, ${this.cfg.base_cap})`

    const level = Number(values.level ?? 20)
    const gain = Number(values.reveal_gain ?? this.gainDefault)
    const lock = (target: string, weight: number) => {
      const [node, input] = target.split('.')
      if (!g[node]) return
      const neg = withoutAdultWords(String(g[node].inputs[input] ?? ''))
      const text = this.lockText()
      const locked = weight > 1 ? `(${text}:${weight})` : text
      g[node].inputs[input] = neg ? `${neg}, ${locked}` : locked
    }
    lock(this.lock.target, this.weight(level, gain))
    if (this.lock.base_target) lock(this.lock.base_target, this.baseWeight(level, gain))
  }
}

const cache = new WeakMap<AppConfig, RevealScale>()
/** The scale of a config, built once per config object. */
export const revealOf = (app: AppConfig) => {
  let s = cache.get(app)
  if (!s) cache.set(app, (s = new RevealScale(app)))
  return s
}

/** Chip text of the reveal setting: tier and level, or off when the form adds no reveal tags. */
export const levelLabel = (app: AppConfig, values: Values) =>
  values['toggle.reveal'] === false ? 'Tắt · theo prompt' : `${revealOf(app).labelOf(Number(values.level))} · ${values.level}`
