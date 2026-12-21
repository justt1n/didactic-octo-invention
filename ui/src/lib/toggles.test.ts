// Every toggle combination × every way App starts a job (generate, finish a draft, edit, upscale, vary) must build a
// graph with no link to a removed node: ComfyUI rejects those, and only at queue time.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { buildPrompt, defaults, naturalDefaults, type AppConfig, type Graph, type Values } from './graph'
import { minorBlock, minorWordsIn } from './reveal'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

function danglingLinks(g: Graph) {
  return Object.entries(g).flatMap(([id, n]) =>
    Object.entries(n.inputs)
      .filter(([, v]) => Array.isArray(v) && !(String(v[0]) in g))
      .map(([k, v]) => `${id}.${k} -> ${(v as unknown[])[0]}`),
  )
}

/** Each toggle on/off, every combination. */
const combos = () => {
  const ids = cfg.toggles.map((t) => t.id)
  return Array.from({ length: 1 << ids.length }, (_, mask) => Object.fromEntries(ids.map((id, i) => [`toggle.${id}`, Boolean(mask & (1 << i))])))
}

const EDIT: Values = {
  step: 'edit',
  edit_full: 'xianxia/tmp/e_full.png',
  edit_image: 'xianxia/tmp/e_crop.png',
  edit_mask: 'xianxia/tmp/e_mask.png',
  edit_x: 100,
  edit_y: 200,
  edit_cw: 512,
  edit_ch: 512,
  edit_w: 1024,
  edit_h: 1024,
  edit_prompt: '(a lotus:1.3)',
  edit_denoise: 0.8,
}
const UPSCALE: Values = { step: 'upscale', up_image: 'xianxia/tmp/up.png', up_model: '4x.pth', up_w: 2048, up_h: 3072, up_redraw: 0.3, up_ctx: true }
const VARY: Values = { step: 'vary', var_image: 'xianxia/tmp/var.png', var_w: 832, var_h: 1216, var_strength: 0.6 }

/** Params App sends for each mode (see App.finish / edit / upscale / vary); `force` wins over the combination. */
const MODES: { name: string; params: Values; force?: Values }[] = [
  { name: 'plain', params: {} },
  { name: 'draft finish', params: { draft_image: 'xianxia/tmp/draft.png' }, force: { 'toggle.hires': true, 'toggle.face': true } },
  { name: 'edit', params: EDIT },
  { name: 'edit, edit_ctx off', params: EDIT, force: { 'toggle.edit_ctx': false } },
  { name: 'upscale', params: UPSCALE, force: { 'toggle.hires': true } },
  { name: 'upscale, no redraw', params: { ...UPSCALE, up_redraw: 0 }, force: { 'toggle.hires': true } },
  { name: 'upscale outside image', params: { ...UPSCALE, up_ctx: false }, force: { 'toggle.hires': true } },
  { name: 'vary', params: VARY },
]

test.each(MODES)('$name: every toggle combination leaves no dangling link', ({ params, force }) => {
  for (const t of combos()) {
    const g = buildPrompt(cfg, { ...defaults(cfg), ...params, ...t, ...force })
    expect(danglingLinks(g), JSON.stringify(t)).toEqual([])
  }
})

// REVIEW #21: buildPrompt forces hires on for a draft, so hires off cannot leave its links dangling
test('draft with hires off leaves no dangling link', () => {
  for (const t of combos()) {
    const g = buildPrompt(cfg, { ...defaults(cfg), draft_image: 'xianxia/tmp/draft.png', ...t, 'toggle.hires': false })
    expect(danglingLinks(g), JSON.stringify(t)).toEqual([])
  }
})

// The minor guard runs on the finished graph, so it must hold for every path, including text that reaches a prompt
// without passing a form field (catalog, style node 94 behind tiles and outside images).
test.each([...MODES, { name: 'vary outside image', params: { ...VARY, outside: true } }])(
  '$name: no positive prompt reads a minor word, every negative carries the block',
  ({ params, force }: { params: Values; force?: Values }) => {
    const bad = 'loli, young girl, school uniform, 15 years old'
    const sneaky: AppConfig = structuredClone(cfg)
    sneaky.workflow['94'].inputs.value = `${sneaky.workflow['94'].inputs.value}, ${bad}`
    const typed = { character: bad, outfit: bad, scene: bad, edit_prompt: bad, prompt_override: bad, face_override: bad }
    for (const t of combos()) {
      const g = buildPrompt(sneaky, { ...defaults(sneaky), ...params, ...typed, ...t, ...force })
      const used = new Set(
        Object.values(g).flatMap((n) =>
          Object.values(n.inputs)
            .filter(Array.isArray)
            .map((v) => String(v[0])),
        ),
      )
      for (const [id, n] of Object.entries(g)) {
        const text = n.class_type === 'CLIPTextEncode' ? (used.has(id) ? n.inputs.text : null) : n.inputs.wildcard
        if (typeof text !== 'string') continue
        if (id === '5' || id === '64') expect(text, id).toContain(minorBlock())
        else expect(minorWordsIn(text), `${id} ${JSON.stringify(t)}`).toEqual([])
      }
    }
  },
)

test.each(['natural', 'anima'] as const)('Mô tả tự nhiên (%s) graph: every toggle combination leaves no dangling link, no SDXL node', (engine) => {
  const ts = cfg[engine]!.toggles ?? []
  for (let mask = 0; mask < 2 ** ts.length; mask++) {
    const on = Object.fromEntries(ts.map((t, i) => [`toggle.${t.id}`, !!(mask & (1 << i))]))
    const g = buildPrompt(cfg, { ...naturalDefaults(cfg, engine), ...on, prompt: 'A woman on a cliff' })
    expect(danglingLinks(g), JSON.stringify(on)).toEqual([])
    expect(Object.values(g).some((n) => n.class_type === 'CheckpointLoaderSimple')).toBe(false)
  }
})
