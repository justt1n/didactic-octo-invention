import type { Character } from './comfy'
import { guardGraph, revealOf, withoutMinorWords, type RevealConfig } from './reveal'
import { flattenPrompts } from './prompt'
import { toUpscale, toVariation } from './transform'
export type Link = [string, number]
export type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>
export type Values = Record<string, string | number | boolean>
/** Form setter that also takes an updater, for changes landing after an await (see App.setValues). */
export type SetValues = (v: Values | ((prev: Values) => Values)) => void

export type Field = {
  id: string
  label: string
  group: 'character' | 'outfit' | 'basic' | 'advanced' | 'model' | 'hidden'
  type: 'slider' | 'number' | 'textarea' | 'text' | 'select' | 'seed' | 'file' | 'loras'
  default: string | number
  hint?: string
  /** longer explanation behind an "i" button */
  info?: string
  /** models folder a `file` field picks from (checkpoints, vae...) */
  folder?: string
  /** seed field that re-rolls on every generate unless locked */
  lockable?: boolean
  /** numeric offset added to another field's value (e.g. layout variation on top of the character seed) */
  base?: string
  min?: number
  max?: number
  step?: number
  require?: string
  tiers?: boolean
  /** slider plus a number box that may go past min/max */
  free?: boolean
  targets?: string[]
  /** file fields: model family the file must be (`_arch` in __init__.py); 'any' skips the check; default sdxl */
  family?: string
  /**
   * `negative`: added to the negative prompt while the option is picked (1 girl: no "multiple girls").
   * `match`: words of the model file name that pick the option when the field is "auto" (field quality).
   */
  options?: { value: string; label: string; set: Record<string, unknown>; negative?: string; match?: string[] }[]
}

/** The option a select field sends; "auto" takes the one whose `match` words are in the model file name (none: the template's own). */
export function optionOf(f: Field, values: Values) {
  const v = values[f.id] ?? f.default
  if (v !== 'auto') return f.options?.find((o) => o.value === v)
  const model = String(values.model ?? '').toLowerCase()
  return f.options?.find((o) => o.match?.some((m) => model.includes(m)))
}

export type Toggle = {
  id: string
  label: string
  hint?: string
  default: boolean
  /** counts as off while this value is empty (e.g. no face reference yet) */
  requires?: string
  /** set by the app itself, never shown as a switch */
  hidden?: boolean
  /** graph inputs set while on, after fields (e.g. the sampler settings a speed LoRA needs); nodes dropped while on */
  on?: { set?: Record<string, unknown>; remove?: string[] }
  /** bypass: node -> input whose link replaces every use of the node's first output */
  off: { rewire?: Record<string, Link>; remove?: string[]; bypass?: Record<string, string> }
}

export type AppConfig = {
  title: string
  output_prefix: string
  /** always appended to the negative; base_target is the first (layout) pass, whose reveal weight is capped */
  negative_locked: { target: string; base_target?: string; text: string }
  /** reveal scale settings, read through RevealScale (lib/reveal.ts) */
  reveal: RevealConfig
  fields: Field[]
  toggles: Toggle[]
  modes: { id: string; label: string; hint?: string; toggles: Record<string, boolean> }[]
  stages: Record<string, string>
  steps: Record<StepId, { label: string; candidates?: number; values: Values; toggles: Record<string, boolean> }>
  builders: Record<string, Builder>
  workflow: Graph
  /** shipped per-model settings: a model never tuned here gets `values` when its file name contains a `match` word */
  model_presets?: { match: string[]; values: Values }[]
  /** Mô tả tự nhiên screen, Z-Image engine: its own graph and fields; `locked` is always appended to the prompt */
  natural?: Natural
  /** Mô tả tự nhiên screen, Anima engine (same shape, real negative) */
  anima?: Natural
}

/**
 * One engine of the Mô tả tự nhiên screen. `locked` is appended to the positive; when `negative` is set, app.json's
 * `negative_locked` text is appended to that input (guardGraph adds the minor block to every negative anyway).
 */
export type Natural = {
  label: string
  workflow: Graph
  fields: Field[]
  toggles?: Toggle[]
  locked: { target: string; text: string }
  negative?: string
}

/** engines of the Mô tả tự nhiên screen, by the app.json key holding each one; a job carries it in `values.engine` */
export const ENGINES = ['natural', 'anima'] as const
export type Engine = (typeof ENGINES)[number]
export const engineOf = (values: Values): Engine => (values.engine === 'anima' ? 'anima' : 'natural')

/** `step` of a Mô tả tự nhiên job: buildPrompt fills `natural.workflow` instead of the SDXL one */
export const NATURAL = 'natural'

export type StepId = 'character' | 'wardrobe' | 'scene'

// ---- prompt builders: pick attributes (Vietnamese labels) -> English tags for the model ----

export type BuilderOption = { id: string; label: string; tags: string }
export type BuilderAttr = { id: string; label: string; multi?: boolean; pro?: boolean; hint?: string; options: BuilderOption[] }
export type CatalogItem = { name: string; pick: Record<string, string | string[]>; extra?: string; level?: number }
export type Builder = {
  /** form value the composed prompt is written to ("character" / "outfit") */
  target: string
  /** always-on tags placed first */
  base?: string
  attrs: BuilderAttr[]
  catalog?: CatalogItem[]
}
/** saved selections of one builder: attr id -> option ids joined by ",", plus "extra" free text */
export type BuilderState = Record<string, string>
/** BuilderState key: set, the builder's always-on base text is left out (Tạo ảnh's reset); picks keep it off until a new form */
export const NO_BASE = 'nobase'

const key = (b: string, attr: string) => `b.${b}.${attr}`

export function builderState(builders: Record<string, Builder>, b: string, values: Values): BuilderState {
  const st: BuilderState = {}
  for (const a of [...builders[b].attrs.map((x) => x.id), 'extra', NO_BASE]) {
    const v = values[key(b, a)]
    if (v) st[a] = String(v)
  }
  return st
}

export function compose(builder: Builder, st: BuilderState): string {
  const parts = [st[NO_BASE] ? '' : (builder.base ?? '')]
  for (const a of builder.attrs) {
    const ids = (st[a.id] ?? '').split(',').filter(Boolean)
    for (const id of ids) parts.push(a.options.find((o) => o.id === id)?.tags ?? '')
  }
  parts.push(st.extra ?? '')
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(', ')
}

/** Replace one builder's selections in the form and rewrite its target prompt. */
export function applyBuilder(builders: Record<string, Builder>, b: string, values: Values, st: BuilderState): Values {
  const out: Values = { ...values }
  for (const k of Object.keys(out)) if (k.startsWith(`b.${b}.`)) delete out[k]
  for (const [a, v] of Object.entries(st)) if (v) out[key(b, a)] = v
  out[builders[b].target] = compose(builders[b], st)
  return out
}

/** Free text for a prompt that already starts with the builder's always-on base tags. */
function stripBase(builder: Builder, prompt: string) {
  return builder.base && prompt.startsWith(builder.base) ? prompt.slice(builder.base.length).replace(/^,\s*/, '') : prompt
}

/** Selections for a saved record; records made before builders existed keep their prompt as free text. */
export function stateFromRecord(builder: Builder, attrs: BuilderState | undefined, prompt: string): BuilderState {
  return attrs ?? { extra: stripBase(builder, prompt) }
}

export function catalogState(item: CatalogItem): BuilderState {
  const st: BuilderState = Object.fromEntries(Object.entries(item.pick).map(([a, v]) => [a, Array.isArray(v) ? v.join(',') : v]))
  if (item.extra) st.extra = item.extra
  return st
}

/** Values actually sent for a step: the step's forced values/toggles from app.json win. */
export function applyStep(cfg: AppConfig, values: Values, step: StepId): Values {
  const s = cfg.steps[step]
  const forced = Object.fromEntries(Object.entries(s.toggles).map(([t, on]) => [`toggle.${t}`, on]))
  // a hand-written prompt is the studio's; portraits and outfit trials compose their own
  const hand: Values = step === 'scene' ? {} : { prompt_override: '', face_override: '' }
  return { ...values, ...s.values, ...forced, ...hand, step }
}

export function defaults(cfg: AppConfig): Values {
  let v: Values = {}
  for (const f of cfg.fields) v[f.id] = f.default
  for (const t of cfg.toggles) v[`toggle.${t.id}`] = t.default
  // builders start empty with the field default as free text, so the default prompt is unchanged
  for (const [b, bd] of Object.entries(cfg.builders ?? {})) {
    v = applyBuilder(cfg.builders, b, v, stateFromRecord(bd, undefined, String(v[bd.target] ?? '')))
  }
  return v
}

/** Fields whose default the Settings page may change: not the model file, seeds, or values the app sets itself. */
export const editableFields = (cfg: AppConfig) => cfg.fields.filter((f) => f.group !== 'hidden' && f.type !== 'seed' && f.group !== 'model')
export const editableToggles = (cfg: AppConfig) => cfg.toggles.filter((t) => !t.hidden)

/** Defaults changed in Settings, only where they differ from app.json. */
export type DefaultsOverride = { fields?: Record<string, string | number>; toggles?: Record<string, boolean> }

/** Whether a value fits a field: an offered option, a finite number inside its range (free sliders may go past max). */
export function fitsField(f: Field, v: unknown): boolean {
  if (f.type === 'select') return !!f.options?.some((o) => o.value === v)
  if (f.type === 'textarea' || f.type === 'text' || f.type === 'file' || f.type === 'loras') return typeof v === 'string'
  const n = Number(v)
  return typeof v === 'number' && Number.isFinite(n) && (f.min === undefined || n >= f.min) && (f.free || f.max === undefined || n <= f.max)
}

/** Config with the Settings defaults applied; unknown ids, locked fields and values that no longer fit are ignored. */
export function withDefaults(cfg: AppConfig, o: DefaultsOverride | null): AppConfig {
  if (!o) return cfg
  const fields = new Set(editableFields(cfg).map((f) => f.id))
  const toggles = new Set(editableToggles(cfg).map((t) => t.id))
  return {
    ...cfg,
    fields: cfg.fields.map((f) => (fields.has(f.id) && f.id in (o.fields ?? {}) && fitsField(f, o.fields![f.id]) ? { ...f, default: o.fields![f.id] } : f)),
    toggles: cfg.toggles.map((t) => (toggles.has(t.id) && typeof o.toggles?.[t.id] === 'boolean' ? { ...t, default: o.toggles[t.id] } : t)),
  }
}

/** Builder prompts edited in the app (xianxia_tags.json): option tags by `builder.attr.option`, base text by builder. */
export type TagsOverride = { tags?: Record<string, string>; base?: Record<string, string> }
export const tagKey = (b: string, attr: string, option: string) => `${b}.${attr}.${option}`

/** app.json's builders with the edited tags / base text in place of their own. */
export function withTags(cfg: AppConfig, o: TagsOverride | null): AppConfig {
  if (!o) return cfg
  const builders = Object.fromEntries(
    Object.entries(cfg.builders).map(([b, bd]) => [
      b,
      {
        ...bd,
        base: o.base?.[b] ?? bd.base,
        attrs: bd.attrs.map((a) => ({
          ...a,
          options: a.options.map((opt) => {
            const tags = o.tags?.[tagKey(b, a.id, opt.id)]
            return tags === undefined ? opt : { ...opt, tags }
          }),
        })),
      },
    ]),
  )
  return { ...cfg, builders }
}

/** width / height of the image a form produces: an edit's own ratio, else the size option's latent size (portrait if unknown). */
export function aspectOf(cfg: AppConfig, values: Values): number {
  // edits keep the source image's real ratio (uploaded images have no size option)
  if (Number(values.aspect) > 0) return Number(values.aspect)
  const f = cfg.fields.find((x) => x.type === 'select' && x.id === 'size')
  const set = f?.options?.find((o) => o.value === (values.size ?? f.default))?.set ?? {}
  const pick = (suffix: string) => Number(Object.entries(set).find(([k]) => k.endsWith(suffix))?.[1])
  const [w, h] = [pick('.width'), pick('.height')]
  return w && h ? w / h : 832 / 1216
}

function set(g: Graph, target: string, value: unknown) {
  // split at the first dot only: inputs can contain dots ("values.b" of a math node)
  const i = target.indexOf('.')
  const [node, input] = [target.slice(0, i), target.slice(i + 1)]
  if (g[node]) g[node].inputs[input] = value
}

export const toggleOn = (t: Toggle, values: Values) => Boolean(values[`toggle.${t.id}`] ?? t.default) && (!t.requires || Boolean(values[t.requires]))

/** Drop a pass-through node (LoRA, IPAdapter...): whatever fed `input` now feeds its consumers. */
function bypass(g: Graph, node: string, input: string) {
  if (!g[node]) return
  const src = g[node].inputs[input]
  for (const n of Object.values(g)) for (const [k, v] of Object.entries(n.inputs)) if (Array.isArray(v) && v[0] === node && v[1] === 0) n.inputs[k] = src
  delete g[node]
}

/** Fill the template graph from form values. Fields pointing at removed nodes are skipped. */
/** Write form values into a graph through each field's `targets` / option `set`. */
function fillFields(g: Graph, fields: Field[], values: Values) {
  for (const f of fields) {
    const v = values[f.id] ?? f.default
    if (f.type === 'select') {
      for (const [t, x] of Object.entries(optionOf(f, values)?.set ?? {})) set(g, t, x)
    } else if (f.type === 'loras') {
      continue // applyModels
    } else if (f.type === 'textarea' || f.type === 'text' || f.type === 'file') {
      for (const t of f.targets ?? []) set(g, t, String(v))
    } else {
      // seeds wrap into KSampler's unsigned 64-bit range; offsets stay far below it
      const n = Number(v) + (f.base ? Number(values[f.base] ?? 0) : 0)
      for (const t of f.targets ?? []) set(g, t, n)
    }
  }
}

/** Each toggle's on/off edits, in list order (a later toggle sees what an earlier one rewired). */
function applyToggles(g: Graph, toggles: Toggle[], values: Values) {
  for (const t of toggles) {
    if (toggleOn(t, values)) {
      for (const [target, v] of Object.entries(t.on?.set ?? {})) set(g, target, v)
      for (const n of t.on?.remove ?? []) delete g[n]
      continue
    }
    for (const [target, link] of Object.entries(t.off.rewire ?? {})) set(g, target, link)
    for (const [n, input] of Object.entries(t.off.bypass ?? {})) bypass(g, n, input)
    for (const n of t.off.remove ?? []) delete g[n]
  }
}

/** Form of the Mô tả tự nhiên screen with every field and toggle at its default. */
export const naturalDefaults = (cfg: AppConfig, engine: Engine = 'natural'): Values => ({
  ...Object.fromEntries((cfg[engine]?.fields ?? []).map((f) => [f.id, f.default])),
  ...Object.fromEntries((cfg[engine]?.toggles ?? []).map((t) => [`toggle.${t.id}`, t.default])),
  step: NATURAL,
  engine,
})

/**
 * LoRAs between the Z-Image loaders and everything that reads them (sampler, prompt, face fix), model and text
 * encoder at the same strength. Node ids from 930, clear of the graph's own 201–215.
 */
function chainLoras(g: Graph, loras: Lora[]) {
  const unet = Object.keys(g).find((k) => g[k].class_type === 'UNETLoader')
  const clip = Object.keys(g).find((k) => g[k].class_type === 'CLIPLoader')
  if (!unet || !clip || !loras.length) return
  let out: [Link, Link] = [
    [unet, 0],
    [clip, 0],
  ]
  const added = new Set<string>()
  loras.forEach((l, i) => {
    const id = String(930 + i)
    g[id] = { class_type: 'LoraLoader', inputs: { model: out[0], clip: out[1], lora_name: l.name, strength_model: l.strength, strength_clip: l.strength } }
    out = [
      [id, 0],
      [id, 1],
    ]
    added.add(id)
  })
  for (const [id, n] of Object.entries(g)) {
    if (added.has(id)) continue
    for (const [k, v] of Object.entries(n.inputs))
      if (Array.isArray(v) && (v[0] === unet || v[0] === clip) && v[1] === 0) n.inputs[k] = v[0] === unet ? out[0] : out[1]
  }
}

/** A Mô tả tự nhiên graph: fields, toggles, LoRAs, then the locked adult sentence, then guardGraph like every job. */
function buildNatural(n: Natural, lockedNegative: string, values: Values): Graph {
  const g: Graph = structuredClone(n.workflow)
  fillFields(g, n.fields, values)
  applyToggles(g, n.toggles ?? [], values)
  chainLoras(g, lorasOf(values))
  const [node, input] = n.locked.target.split('.')
  const text = String(g[node]?.inputs[input] ?? '').trim()
  if (g[node]) g[node].inputs[input] = [text, n.locked.text].filter(Boolean).join(text && !/[.!?]$/.test(text) ? '. ' : ' ')
  const [nn, ni] = (n.negative ?? '').split('.')
  if (g[nn]) g[nn].inputs[ni] = [String(g[nn].inputs[ni] ?? '').trim(), lockedNegative].filter(Boolean).join(', ')
  guardGraph(g)
  return g
}

export function buildPrompt(cfg: AppConfig, values: Values): Graph {
  const natural = values.step === NATURAL && cfg[engineOf(values)]
  if (natural) return buildNatural(natural, cfg.negative_locked?.text ?? '', values)
  const g: Graph = structuredClone(cfg.workflow)
  // finishing a draft feeds it into the hires pass: with hires off that pass is gone and its links dangle
  if (values.draft_image) values = { ...values, 'toggle.hires': true }
  const negs = cfg.fields.flatMap((f) => optionOf(f, values)?.negative ?? [])
  if (negs.length)
    values = { ...values, negative: [values.negative ?? cfg.fields.find((f) => f.id === 'negative')?.default, ...negs].filter(Boolean).join(', ') }
  fillFields(g, cfg.fields, values)
  applyToggles(g, cfg.toggles, values)
  // prompts typed by hand in "Prompt tổng" replace what the picks compose (an area edit keeps its own prompt)
  const hand = (k: string) => withoutMinorWords(String(values[k] ?? ''))
  if (hand('prompt_override') && !values.edit_image) for (const n of ['4', '63']) if (g[n]) g[n].inputs.text = hand('prompt_override')
  if (hand('face_override') && g['12']) g['12'].inputs.wildcard = hand('face_override')
  // start from an existing image (before applyModels, so the new nodes join the LoRA / VAE chain)
  // node 94 (style text) is gone from g once the edit toggle is off, so read it from the template
  const style = (cfg.workflow['94']?.inputs.value as string | undefined) || undefined
  if (values.up_image) toUpscale(g, values, style)
  else if (values.var_image) toVariation(g, values, style)
  revealOf(cfg).applyTo(g, values)
  // filled in here, not by ComfyUI's string nodes, so a tag picked twice (template, character, outfit) goes once
  flattenPrompts(g)
  applyModels(g, values)
  guardGraph(g)
  return g
}

/**
 * Merge a stored form over fresh defaults. A field still equal to the default it was saved against was
 * never edited, so it follows app.json changes. Without that snapshot (forms saved before it existed),
 * config-style fields (advanced textareas such as the reveal tiers) take the new default.
 */
export function mergeStoredForm(cfg: AppConfig, stored: Values, prevDefaults: Values | null): Values {
  const kept: Values = { ...stored }
  for (const f of cfg.fields) {
    const untouched = prevDefaults ? stored[f.id] === prevDefaults[f.id] : f.group === 'advanced' && f.type === 'textarea'
    if (untouched) delete kept[f.id]
  }
  return { ...defaults(cfg), ...kept }
}

/** Steps, CFG, sampler and scheduler last used with each checkpoint file: `{ "<model file>": { steps, cfg, … } }`. */
export type ModelPrefs = Record<string, Values>
const MODEL_PREF_KEYS = ['steps', 'cfg', 'sampler', 'scheduler']
const prefsOf = (v: Values) => Object.fromEntries(MODEL_PREF_KEYS.filter((k) => k in v).map((k) => [k, v[k]]))

/**
 * Per-model settings across a form change. Switching model files the old model's values and brings back the new one's;
 * a model never tuned gets its `model_presets` entry, or keeps the current values. Changing one of them records it for
 * the current model. A change that sets the model and the values together (reusing an image's params) is taken as is.
 */
export function withModelPrefs(prev: Values, next: Values, prefs: ModelPrefs, presets: AppConfig['model_presets'] = []): [Values, ModelPrefs] {
  const touched = MODEL_PREF_KEYS.some((k) => next[k] !== prev[k])
  const model = String(next.model ?? '')
  if (next.model !== prev.model) {
    const filed = prev.model ? { ...prefs, [String(prev.model)]: prefsOf(prev) } : prefs
    const saved = prefs[model] ?? presets.find((p) => p.match.some((m) => model.toLowerCase().includes(m)))?.values
    return [touched ? next : { ...next, ...saved }, filed]
  }
  return touched && model ? [next, { ...prefs, [model]: prefsOf(next) }] : [next, prefs]
}

/** Negative suffix the random tab adds for a candid gaze (lib/random.ts NO_EYE_CONTACT). */
const NO_EYE_CONTACT = /,\s*looking at viewer, eye contact\s*$/

/** A form without the random tab's candid face fix: toggle back to its default, eye-contact negative dropped. */
export function withoutCandid(cfg: AppConfig, v: Values): Values {
  const candid = cfg.toggles.find((t) => t.id === 'candid')
  return { ...v, 'toggle.candid': candid?.default ?? false, negative: String(v.negative ?? '').replace(NO_EYE_CONTACT, '') }
}

/**
 * The form "Dùng lại" loads from an image's params. A Nhân vật / Tủ đồ image carries its step's forced values
 * (portrait scene, plain outfit, level 5, hires off): builders aimed at them recompose from their own picks, the
 * rest go back to defaults, so the form shows what will actually be sent.
 */
export function reuseForm(cfg: AppConfig, p: Values): Values {
  const d = defaults(cfg)
  let v: Values = withoutCandid(cfg, { ...d, ...p })
  // random images use a smaller hires scale (lib/random.ts); a reused one goes back to the studio's default
  if (p.step === 'random') v.hires_scale = d.hires_scale
  const forced = cfg.steps[p.step as StepId]
  if (p.step === 'scene' || !forced) return v
  const targets = new Set(Object.values(cfg.builders).map((b) => b.target))
  for (const k of Object.keys(forced.values)) if (!targets.has(k)) v[k] = d[k]
  for (const t of Object.keys(forced.toggles)) v[`toggle.${t}`] = d[`toggle.${t}`]
  for (const [b, bd] of Object.entries(cfg.builders)) if (bd.target in forced.values) v = applyBuilder(cfg.builders, b, v, builderState(cfg.builders, b, v))
  return v
}

/** Params for an image made outside the app: no character/outfit/scene prompt, lowest reveal level, flagged so it stays "outside". */
export function outsideParams(cfg: AppConfig): Values {
  const level = cfg.fields.find((f) => f.id === 'level')
  return { ...defaults(cfg), character: '', outfit: '', scene: '', characterName: '', outfitName: '', level: level?.min ?? level?.default ?? 0, outside: true }
}

/**
 * Tạo ảnh's reset: no saved character or outfit, no builder picks, free text or always-on base, no hand-written
 * prompt, no reveal tags, the default negative. Model, sampler, the other toggles, size and seeds stay.
 */
export function blankForm(cfg: AppConfig, values: Values): Values {
  let v: Values = {
    ...values,
    characterName: '',
    outfitName: '',
    portrait: '',
    randomOutfit: false,
    prompt_override: '',
    face_override: '',
    negative: defaults(cfg).negative,
    'toggle.reveal': false,
  }
  for (const b of Object.keys(cfg.builders)) v = applyBuilder(cfg.builders, b, v, { [NO_BASE]: '1' })
  return v
}

/** Form with a builder's free text replaced, its picks kept. */
export const withExtra = (cfg: AppConfig, b: string, values: Values, extra: string): Values =>
  applyBuilder(cfg.builders, b, values, { ...builderState(cfg.builders, b, values), extra })

/** Form with a saved character loaded: its prompt, seed and face reference; layout variation resets to the character's own. */
export function withCharacter(cfg: AppConfig, values: Values, c: Character): Values {
  const base = { ...values, characterName: c.name, seed: c.seed, portrait: c.portrait ?? '', variation: 0 }
  return applyBuilder(cfg.builders, 'character', base, stateFromRecord(cfg.builders.character, c.attrs, c.character))
}

export type Lora = { name: string; strength: number }
/** The `loras` field holds a JSON list so it travels inside presets and history like any other value. */
export function lorasOf(values: Values): Lora[] {
  try {
    const x = JSON.parse(String(values.loras ?? '[]'))
    return Array.isArray(x) ? x.filter((l) => l && typeof l.name === 'string' && l.name) : []
  } catch {
    return []
  }
}

/**
 * User LoRAs chained right after the checkpoint (before the speed LoRA), and a VAE file instead of the baked one.
 * Every consumer of the checkpoint's MODEL / CLIP / VAE outputs is pointed at the end of that chain.
 */
export function applyModels(g: Graph, values: Values) {
  const ck = Object.keys(g).find((k) => g[k].class_type === 'CheckpointLoaderSimple')
  if (!ck) return
  const out: Link[] = [
    [ck, 0],
    [ck, 1],
    [ck, 2],
  ]
  const added = new Set<string>()
  lorasOf(values).forEach((l, i) => {
    const id = String(900 + i)
    g[id] = { class_type: 'LoraLoader', inputs: { model: out[0], clip: out[1], lora_name: l.name, strength_model: l.strength, strength_clip: l.strength } }
    out[0] = [id, 0]
    out[1] = [id, 1]
    added.add(id)
  })
  if (values.vae) {
    g['950'] = { class_type: 'VAELoader', inputs: { vae_name: String(values.vae) } }
    out[2] = ['950', 0]
    added.add('950')
  }
  if (!added.size) return
  for (const [id, n] of Object.entries(g)) {
    if (added.has(id)) continue
    for (const [k, v] of Object.entries(n.inputs)) if (Array.isArray(v) && v[0] === ck) n.inputs[k] = out[v[1] as number]
  }
}

/** Nodes in the order they run: by their depth in the graph (longest chain of inputs behind them). */
export function inRunOrder(g: Graph, nodes: string[]): string[] {
  const memo: Record<string, number> = {}
  const depth = (n: string, seen = new Set<string>()): number => {
    if (n in memo) return memo[n]
    if (!g[n] || seen.has(n)) return 0
    seen.add(n)
    const ups = Object.values(g[n].inputs).filter((v): v is Link => Array.isArray(v) && typeof v[0] === 'string')
    return (memo[n] = 1 + Math.max(0, ...ups.map((v) => depth(v[0], seen))))
  }
  return [...nodes].sort((a, b) => depth(a) - depth(b))
}

/** Tạo bằng AI's job step: the whole prompt comes from the model, the form only holds model and sampling settings. */
export const AI = 'ai'

/**
 * Tạo bằng AI: an empty Tạo ảnh form (no character, outfit, scene picks) with the AI-written tags as its scene text.
 * The leading head count ("2girls") sets the Số người field instead, so the template's "(1girl, solo)" doesn't fight it.
 */
export function aiForm(cfg: AppConfig, form: Values, tags: string): Values {
  const n = /\b([1-3])girls?\b/.exec(tags)?.[1] ?? '1'
  const scene = tags
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t && !/^(\d\+?girls?|solo|multiple girls)$/i.test(t))
    .join(', ')
  return { ...blankForm(cfg, form), scene, girls: cfg.fields.some((f) => f.id === 'girls') ? n : form.girls, step: AI, ai_tags: tags }
}
