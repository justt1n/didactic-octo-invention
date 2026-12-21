import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  applyBuilder,
  aspectOf,
  applyStep,
  blankForm,
  buildPrompt,
  builderState,
  catalogState,
  compose,
  defaults,
  mergeStoredForm,
  naturalDefaults,
  editableFields,
  inRunOrder,
  withDefaults,
  withTags,
  withModelPrefs,
  stateFromRecord,
  type AppConfig,
  type Graph,
} from './graph'
import { minorBlock, revealOf } from './reveal'
import { promptsOf } from './prompt'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

function danglingLinks(g: Graph) {
  return Object.entries(g).flatMap(([id, n]) =>
    Object.entries(n.inputs)
      .filter(([, v]) => Array.isArray(v) && !(String(v[0]) in g))
      .map(([k, v]) => `${id}.${k} -> ${(v as unknown[])[0]}`),
  )
}

test('every toggle combination leaves no dangling link', () => {
  const ids = cfg.toggles.map((t) => t.id)
  for (let mask = 0; mask < 1 << ids.length; mask++)
    for (const draft_image of ['', 'xianxia/draft.png']) {
      const toggles = Object.fromEntries(ids.map((id, i) => [`toggle.${id}`, Boolean(mask & (1 << i))]))
      // a draft is only ever finished with hires on (see App.finish)
      if (draft_image && !toggles['toggle.hires']) continue
      const g = buildPrompt(cfg, { ...defaults(cfg), ...toggles, draft_image })
      expect(danglingLinks(g)).toEqual([])
    }
})

test('turbo off bypasses the speed LoRA', () => {
  expect(buildPrompt(cfg, defaults(cfg))['7'].inputs.model).toEqual(['40', 0])
  const plain = buildPrompt(cfg, { ...defaults(cfg), 'toggle.turbo': false })
  expect(plain['40']).toBeUndefined()
  expect([plain['7'].inputs.model, plain['12'].inputs.model]).toEqual([
    ['1', 0],
    ['1', 0],
  ])
})

test('turbo sampler settings override the advanced fields only while on', () => {
  const t = cfg.toggles.find((x) => x.id === 'turbo')!
  const on = buildPrompt(cfg, { ...defaults(cfg), steps: 40 })
  // edit-only nodes (85) are absent from a plain generate
  for (const [k, v] of Object.entries(t.on!.set)) if (on[k.split('.')[0]]) expect(on[k.split('.')[0]].inputs[k.split('.')[1]]).toEqual(v)
  expect(buildPrompt(cfg, { ...defaults(cfg), steps: 40, 'toggle.turbo': false })['7'].inputs.steps).toBe(40)
})

test('locked negative survives an emptied negative field', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), negative: '' })
  expect(g['5'].inputs.text).toContain('underage')
  const g2 = buildPrompt(cfg, defaults(cfg))
  expect(g2['5'].inputs.text).toContain('loli')
})

test('fields land on every target', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), seed: 42, level: 77, size: 'landscape' })
  expect([g['7'].inputs.seed, g['9'].inputs.seed, g['12'].inputs.seed]).toEqual([42, 42, 42])
  expect(g['20'].inputs.value).toBe(77)
  expect([g['6'].inputs.width, g['6'].inputs.height]).toEqual([1216, 832])
})

test('variation moves the layout seed but the face keeps the character seed', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), seed: 42, variation: 5 })
  expect([g['7'].inputs.seed, g['9'].inputs.seed, g['12'].inputs.seed]).toEqual([47, 47, 42])
})

test('character, outfit, reveal level and scene are separate inputs of the positive prompt', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), character: 'CHAR', outfit: 'OUTFIT', scene: 'SCENE' })
  expect([g['26'].inputs.value, g['29'].inputs.value, g['28'].inputs.value]).toEqual(['CHAR', 'OUTFIT', 'SCENE'])
  expect(g['25'].inputs.f_string).toMatch(/\{b\}, \{d\}, \{a\}$/) // outfit, then scene: the outfit stays in the first CLIP chunk
  expect([g['25'].inputs['values.a'], g['25'].inputs['values.b'], g['25'].inputs['values.d']]).toEqual([
    ['26', 0],
    ['29', 0],
    ['28', 0],
  ])
  // the reveal phrase goes last, at full weight for hires / face fix (4) and capped for the layout pass (63)
  expect([g['67'].inputs['values.a'], g['67'].inputs['values.b']]).toEqual([
    ['25', 0],
    ['27', 0],
  ])
  // the app fills the chain in itself (lib/prompt.ts flattenPrompts): ComfyUI gets plain text
  expect(String(g['4'].inputs.text)).toMatch(/OUTFIT, SCENE, CHAR$/)
  expect([g['62'].inputs['values.a'], g['62'].inputs['values.b'], g['7'].inputs.positive, g['7'].inputs.negative]).toEqual([
    ['25', 0],
    ['61', 0],
    ['63', 0],
    ['64', 0],
  ])
  // reveal phrase leads both passes: at the end of the long prompt it lands in a later CLIP chunk and fades
  expect([g['62'].inputs.f_string, g['67'].inputs.f_string]).toEqual(['{b}, {a}', '{b}, {a}'])
})

test('steps force their own values; the scene step keeps the form as is', () => {
  const v = { ...defaults(cfg), scene: 'MY SCENE', level: 77, 'toggle.hires': true }
  const c = applyStep(cfg, v, 'character')
  expect([c.scene, c['toggle.hires'], c.step]).toEqual([cfg.steps.character.values.scene, false, 'character'])
  const s = applyStep(cfg, v, 'scene')
  expect([s.scene, s.level, s['toggle.hires'], s.step]).toEqual(['MY SCENE', 77, true, 'scene'])
})

test('builders leave the default prompts exactly as before', () => {
  const v = defaults(cfg)
  for (const f of cfg.fields.filter((x) => x.id === 'character' || x.id === 'outfit')) expect(v[f.id]).toBe(f.default)
})

test('builder picks compose base + tags in attribute order + free text, and can be cleared', () => {
  const b = cfg.builders.outfit
  let v = applyBuilder(cfg.builders, 'outfit', defaults(cfg), { accessories: 'veil,hairpin', type: 'tang', extra: 'EXTRA' })
  expect(v.outfit).toBe(`${b.attrs[0].options.find((o) => o.id === 'tang')!.tags}, face veil, jade hairpin, EXTRA`)
  expect(builderState(cfg.builders, 'outfit', v)).toEqual({ type: 'tang', accessories: 'veil,hairpin', extra: 'EXTRA' })
  v = applyBuilder(cfg.builders, 'outfit', v, {})
  expect([v.outfit, v['b.outfit.type']]).toEqual(['', undefined])
  const ch = applyBuilder(cfg.builders, 'character', defaults(cfg), { bust: 'large' })
  expect(ch.character).toBe(`${cfg.builders.character.base}, large breasts`)
})

test('catalog items and old records load into builder state', () => {
  for (const item of cfg.builders.outfit.catalog!) expect(compose(cfg.builders.outfit, catalogState(item)).length).toBeGreaterThan(0)
  expect(stateFromRecord(cfg.builders.outfit, undefined, 'old prompt')).toEqual({ extra: 'old prompt' })
  const base = cfg.builders.character.base!
  expect(stateFromRecord(cfg.builders.character, undefined, `${base}, red eyes`)).toEqual({ extra: 'red eyes' })
  expect(stateFromRecord(cfg.builders.outfit, { type: 'fairy' }, 'ignored')).toEqual({ type: 'fairy' })
})

test('no builder option can smuggle in a tag the locked negative blocks', () => {
  const locked = revealOf(cfg)
    .lockText()
    .split(',')
    .map((s) => s.trim())
  const tags = Object.values(cfg.builders).flatMap((b) => b.attrs.flatMap((a) => a.options.map((o) => o.tags)))
  for (const t of tags) for (const l of locked) expect(t.split(',').map((s) => s.trim())).not.toContain(l)
})

test('stored form follows new app.json defaults only where the user never edited', () => {
  const d = defaults(cfg)
  const oldDefaults = { ...d, negative: 'OLD NEG', steps: 99 }
  // negative untouched (equal to old default) -> new default; steps edited by the user -> kept
  const m = mergeStoredForm(cfg, { ...oldDefaults, steps: 35 }, oldDefaults)
  expect([m.negative, m.steps]).toEqual([d.negative, 35])
  // forms saved before the snapshot existed: advanced textareas reset, the rest kept
  const legacy = mergeStoredForm(cfg, { negative: 'OLD NEG', scene: 'MY SCENE', level: 60 }, null)
  expect([legacy.negative, legacy.scene, legacy.level]).toEqual([d.negative, 'MY SCENE', 60])
})

test('steps, CFG and sampler are remembered per model', () => {
  const a = { ...defaults(cfg), model: 'A.safetensors', steps: 30, cfg: 5 }
  // tune A, then switch to B (never tuned): values carry over, A's are filed
  let [v, prefs] = withModelPrefs(a, { ...a, cfg: 3 }, {})
  ;[v, prefs] = withModelPrefs(v, { ...v, model: 'B.safetensors' }, prefs)
  expect([v.steps, v.cfg, prefs['A.safetensors']]).toMatchObject([30, 3, { steps: 30, cfg: 3 }])
  ;[v, prefs] = withModelPrefs(v, { ...v, steps: 16, cfg: 2.5 }, prefs)
  // back to A brings back A's, B's are kept for later
  ;[v, prefs] = withModelPrefs(v, { ...v, model: 'A.safetensors' }, prefs)
  expect([v.steps, v.cfg, prefs['B.safetensors']]).toMatchObject([30, 3, { steps: 16, cfg: 2.5 }])
  // reusing an image (model + values together) keeps the image's values
  ;[v] = withModelPrefs(v, { ...v, model: 'B.safetensors', steps: 40, cfg: 6 }, prefs)
  expect([v.steps, v.cfg]).toEqual([40, 6])
  // a model never tuned gets its shipped preset; a tuned one keeps the user's values
  const presets = [{ match: ['unholydesire'], values: { steps: 30, cfg: 6, sampler: 'euler_ancestral' } }]
  ;[v] = withModelPrefs(a, { ...a, model: 'UnholyDesireMix_V9.safetensors' }, {}, presets)
  expect([v.steps, v.cfg, v.sampler]).toEqual([30, 6, 'euler_ancestral'])
  ;[v] = withModelPrefs(a, { ...a, model: 'UnholyDesireMix_V9.safetensors' }, { 'UnholyDesireMix_V9.safetensors': { cfg: 7 } }, presets)
  expect([v.steps, v.cfg]).toEqual([30, 7])
})

test('aspect follows the size option', () => {
  expect(aspectOf(cfg, { ...defaults(cfg), size: 'landscape' })).toBeCloseTo(1216 / 832)
  expect(aspectOf(cfg, {})).toBeCloseTo(832 / 1216)
})

test('finishing a draft feeds its pixels to the hires pass and skips the base pass', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), draft_image: 'xianxia/draft_a.png' })
  expect(g['31'].inputs.image).toBe('xianxia/draft_a.png')
  expect(g['8'].inputs.samples).toEqual(['32', 0])
  expect(g['7']).toBeUndefined()
  const fresh = buildPrompt(cfg, defaults(cfg))
  expect([fresh['31'], fresh['32']]).toEqual([undefined, undefined])
  expect(fresh['8'].inputs.samples).toEqual(['7', 0])
})

test('model field picks the checkpoint', () => {
  expect(buildPrompt(cfg, defaults(cfg))['1'].inputs.ckpt_name).toBe('SemiRealMMv5.safetensors')
  expect(buildPrompt(cfg, { ...defaults(cfg), model: 'other.safetensors' })['1'].inputs.ckpt_name).toBe('other.safetensors')
})

test('Settings defaults reach a fresh form and the graph; locked or unfit values are ignored', () => {
  const o = {
    fields: { negative: 'MY NEG', cfg: 6, size: 'landscape', model: 'other.safetensors', seed: 1, steps: 999, level: 200 },
    toggles: { turbo: false, draft: false },
  }
  const c = withDefaults(cfg, o)
  const d = defaults(c)
  // editable ones apply (level is a free slider, so past its max is fine)
  expect([d.negative, d.cfg, d.size, d.level, d['toggle.turbo']]).toEqual(['MY NEG', 6, 'landscape', 200, false])
  // model, seeds and app-internal toggles stay; a number outside its range is dropped
  expect([d.model, d.seed, d.steps, d['toggle.draft']]).toEqual([defaults(cfg).model, defaults(cfg).seed, defaults(cfg).steps, true])
  expect(editableFields(cfg).map((f) => f.id)).not.toContain('model')
  // the locked negative is still appended after the edited default
  const g = buildPrompt(c, d)
  expect(String(g['5'].inputs.text).startsWith('MY NEG, ')).toBe(true)
  expect(String(g['5'].inputs.text)).toContain(revealOf(cfg).lockText())
  expect(revealOf(cfg).lockText()).toMatch(/underage/)
  expect(withDefaults(cfg, null)).toBe(cfg)
})

test('an open form follows changed defaults only where the user never typed', () => {
  const c = withDefaults(cfg, { fields: { negative: 'NEW NEG', cfg: 6 } })
  const open = { ...defaults(cfg), cfg: 7 }
  const m = mergeStoredForm(c, open, defaults(cfg))
  expect([m.negative, m.cfg]).toEqual(['NEW NEG', 7])
})

test('user LoRAs chain after the checkpoint and a VAE file replaces the baked one', () => {
  const g = buildPrompt(cfg, {
    ...defaults(cfg),
    loras: JSON.stringify([
      { name: 'a.safetensors', strength: 0.8 },
      { name: 'b.safetensors', strength: 0.5 },
    ]),
    vae: 'sdxl_vae.safetensors',
  })
  expect(g['900'].inputs).toMatchObject({ model: ['1', 0], clip: ['1', 1], lora_name: 'a.safetensors', strength_model: 0.8 })
  expect(g['901'].inputs).toMatchObject({ model: ['900', 0], clip: ['900', 1] })
  expect(g['40'].inputs.model).toEqual(['901', 0])
  for (const n of ['4', '5', '63', '64']) expect(g[n].inputs.clip).toEqual(['901', 1])
  expect(g['10'].inputs.vae).toEqual(['950', 0])
  expect(danglingLinks(g)).toEqual([])
  // nothing picked: graph untouched; turbo off still reaches the chain through the bypass
  expect(buildPrompt(cfg, defaults(cfg))['900']).toBeUndefined()
  const max = buildPrompt(cfg, { ...defaults(cfg), 'toggle.turbo': false, loras: '[{"name":"a.safetensors","strength":1}]' })
  expect(max['7'].inputs.model).toEqual(['900', 0])
})

test('editing inpaints only the painted area, whatever the source image toggles were', () => {
  const edit = {
    edit_full: 'xianxia/full.png',
    edit_image: 'xianxia/crop.png',
    edit_mask: 'xianxia/mask.png',
    edit_x: 800,
    edit_y: 0,
    edit_cw: 512,
    edit_ch: 512,
    edit_w: 1024,
    edit_h: 1024,
    edit_prompt: '(red hairpin:1.3)',
    edit_denoise: 0.6,
  }
  for (const hires of [true, false])
    for (const face of [true, false])
      for (const turbo of [true, false]) {
        const g = buildPrompt(cfg, { ...defaults(cfg), 'toggle.hires': hires, 'toggle.face': face, 'toggle.turbo': turbo, ...edit })
        expect(danglingLinks(g)).toEqual([])
        expect(['7', '9', '12', '31'].filter((n) => n in g)).toEqual([])
        expect(g['13'].inputs.images).toEqual(['86', 0])
        expect(g['85'].inputs.denoise).toBe(0.6)
        expect(g['85'].inputs.steps).toBe(turbo ? 8 : 30)
        expect(g['82'].inputs.value).toBe('(red hairpin:1.3)')
        // crop painted at 1024², scaled back to 512² and pasted at (800, 0) over the full image
        expect([g['89'].inputs.width, g['91'].inputs.height, g['93'].inputs.width, g['86'].inputs.x]).toEqual([1024, 1024, 512, 800])
        expect(g['86'].inputs.destination).toEqual(['88', 0])
        expect(g['83'].inputs['values.b']).toEqual(['67', 0])
      }
  // an image made outside the app: style tags instead of the character prompt
  const bare = buildPrompt(cfg, { ...defaults(cfg), ...edit, 'toggle.edit_ctx': false })
  expect(bare['83'].inputs['values.b']).toEqual(['94', 0])
  expect(danglingLinks(bare)).toEqual([])
  expect(Object.keys(buildPrompt(cfg, defaults(cfg))).filter((n) => Number(n) >= 80 && Number(n) < 100)).toEqual([])
})

test('upscaling replaces generation with ESRGAN (+ tiled redraw) and keeps the face fix optional', () => {
  const up = { up_image: 'xianxia/up.png', up_model: 'RealESRGAN_x4plus.pth', up_w: 2496, up_h: 3648 }
  for (const face of [true, false])
    for (const redraw of [0, 0.3]) {
      const g = buildPrompt(cfg, { ...defaults(cfg), 'toggle.face': face, ...up, up_redraw: redraw })
      expect(danglingLinks(g)).toEqual([])
      expect(['6', '7', '9', '10'].filter((n) => n in g)).toEqual([])
      const last = redraw ? ['115', 0] : ['113', 0]
      expect(face ? g['12'].inputs.image : g['13'].inputs.images).toEqual(last)
      expect(face ? g['13'].inputs.images : undefined).toEqual(face ? ['12', 0] : undefined)
      if (redraw) expect(g['115'].inputs.denoise).toBe(0.3)
      expect(g['113'].inputs.width).toBe(2496)
    }
  // LoRAs reach the redraw model too
  const g = buildPrompt(cfg, { ...defaults(cfg), ...up, up_redraw: 0.3, loras: JSON.stringify([{ name: 'x.safetensors', strength: 0.5 }]) })
  expect(g['116'].inputs.clip).toEqual(['900', 1])
  expect(buildPrompt(cfg, { ...defaults(cfg), ...up, up_ctx: false })['4'].inputs.text).not.toContain('xianxia cultivator')
})

test('a variation starts the base pass from the source image', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), var_image: 'xianxia/src.png', var_w: 832, var_h: 1216, var_strength: 0.55 })
  expect(danglingLinks(g)).toEqual([])
  expect(g['7'].inputs.latent_image).toEqual(['102', 0])
  expect(g['7'].inputs.denoise).toBe(0.55)
  expect(g['9']).toBeDefined() // hires still runs
  expect(buildPrompt(cfg, defaults(cfg))['100']).toBeUndefined()
})

test('stage labels follow the run order, not the numeric node ids', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), up_image: 'a.png', up_model: 'm.pth', up_w: 64, up_h: 64, up_redraw: 0.3 })
  expect(inRunOrder(g, ['12', '112', '115'])).toEqual(['112', '115', '12'])
  expect(inRunOrder(buildPrompt(cfg, defaults(cfg)), ['12', '9', '7'])).toEqual(['7', '9', '12'])
})

test('girl count: 1 is locked solo, 2–3 drop the "multiple girls" negative', () => {
  const run = (girls: string) => {
    const g = buildPrompt(cfg, { ...defaults(cfg), girls })
    return { pos: String(g['120'].inputs.value), neg: String(g['5'].inputs.text) }
  }
  expect(run('1').pos).toContain('solo')
  expect(run('1').neg).toContain('multiple girls')
  expect(run('2').pos).toContain('2girls')
  expect(run('2').neg).not.toContain('multiple girls')
  expect(run('3').neg).toContain('4girls')
  expect(run('3').neg).toContain('character sheet')
})

test('edited option tags and base text replace app.json in the composed prompt; other options untouched', () => {
  const edited = withTags(cfg, { tags: { 'character.skin.fair': 'light rosy skin' }, base: { character: 'xianxia heroine' } })
  const st = { skin: 'fair', style: 'cinematic', extra: 'jade hairpin' }
  const text = compose(edited.builders.character, st)
  expect(text.startsWith('xianxia heroine, ')).toBe(true)
  expect(text).toContain('light rosy skin')
  expect(text).not.toContain('rosy cheeks')
  expect(text).toContain(cfg.builders.character.attrs.find((a) => a.id === 'style')!.options.find((o) => o.id === 'cinematic')!.tags)
  expect(text.endsWith('jade hairpin')).toBe(true)
  // app.json's own config is not mutated
  expect(compose(cfg.builders.character, st)).toContain('rosy cheeks')
})

test('blankForm empties every prompt and puts the default negative back, keeping model and seeds', () => {
  const d = defaults(cfg)
  const used = { ...d, characterName: 'A', outfitName: 'B', negative: 'x', prompt_override: 'hand', 'b.scene.place': 'lake', seed: 7, variation: 3 }
  const v = blankForm(cfg, used)
  for (const bd of Object.values(cfg.builders)) expect(v[bd.target]).toBe('')
  // the base stays off when something is picked or typed afterwards
  const picked = applyBuilder(cfg.builders, 'character', v, { ...builderState(cfg.builders, 'character', v), extra: 'red eyes' })
  expect(picked.character).toBe('red eyes')
  expect(v).toMatchObject({ characterName: '', outfitName: '', prompt_override: '', negative: d.negative, seed: 7, variation: 3, model: d.model })
  // no reveal tags in the prompt sent
  const pos = promptsOf(buildPrompt(cfg, v))
    .positive.map((u) => u.text)
    .join(' | ')
  expect(pos).not.toMatch(/bare shoulders|collarbone/)
})

test('quality tags follow the model branch: auto by file name, Illustrious text unchanged for unknown names', () => {
  const pos = (v: Record<string, unknown>) => promptsOf(buildPrompt(cfg, { ...defaults(cfg), ...v })).positive.map((u) => u.text)
  const neg = (v: Record<string, unknown>) =>
    promptsOf(buildPrompt(cfg, { ...defaults(cfg), ...v }))
      .negative.map((u) => u.text)
      .join(' | ')
  const [main, face] = pos({})
  expect(main).toContain('masterpiece, newest, absurdres, best quality, amazing quality, very aesthetic, semi-realistic')
  expect(face).toMatch(/^masterpiece, best quality, semi-realistic/)
  const pony = pos({ model: 'cyberRealisticPony_v14.safetensors' })
  expect(pony[0]).toContain('score_9, score_8_up, score_7_up, semi-realistic')
  expect(pony[0]).not.toContain('absurdres')
  expect(pony[1]).toMatch(/^score_9, score_8_up, semi-realistic/)
  // the negative's adult-word filter reads danbooru `_` as spaces (reveal.ts plain)
  expect(neg({ model: 'cyberRealisticPony_v14.safetensors' })).toMatch(/score.4, score.5, score.6/)
  expect(pos({ model: 'juggernautXL_v9.safetensors' })[0]).toContain('masterpiece, best quality, highly detailed, sharp focus, semi-realistic')
  // picked by hand wins over the file name
  expect(pos({ model: 'juggernautXL_v9.safetensors', quality: 'illustrious' })[0]).toContain('absurdres')
  // candid face fix keeps the branch tags
  expect(pos({ model: 'x_pony.safetensors', 'toggle.candid': true })[1]).toMatch(/^score_9, score_8_up/)
})

test('Mô tả tự nhiên fills the Z-Image graph, appends the adult sentence and strips minor words', () => {
  const v = { ...naturalDefaults(cfg), prompt: 'A woman on a misty cliff', seed: 5, size: 'square', steps: 10 }
  const g = buildPrompt(cfg, v)
  expect(g['203'].inputs.text).toBe('A woman on a misty cliff. Every person in the image is an adult.')
  expect(g['208'].inputs).toMatchObject({ seed: 5, steps: 10, cfg: 1, sampler_name: 'euler' })
  // hires and face fix on by default: save <- face fix <- hires decode, all on the same seed
  expect(g['210'].inputs.images).toEqual(['214', 0])
  expect(g['214'].inputs).toMatchObject({ image: ['213', 0], seed: 5 })
  expect(g['212'].inputs.seed).toBe(5)
  const plain = buildPrompt(cfg, { ...v, 'toggle.hires': false, 'toggle.face': false, sampler: 'res_multistep' })
  expect(plain['210'].inputs.images).toEqual(['209', 0])
  expect(plain['208'].inputs.sampler_name).toBe('res_multistep')
  expect(buildPrompt(cfg, { ...v, 'toggle.hires': false })['214'].inputs.image).toEqual(['209', 0])
  expect(g['205'].inputs).toMatchObject({ width: 1024, height: 1024 })
  expect(g['201'].inputs.unet_name).toBe('z_image_turbo_bf16.safetensors')
  expect(String(buildPrompt(cfg, { ...v, prompt: 'A loli on a cliff.' })['203'].inputs.text)).not.toMatch(/loli/i)
  // an SDXL form is untouched by the natural section
  expect(buildPrompt(cfg, defaults(cfg))['201']).toBeUndefined()
})

test('Mô tả tự nhiên LoRAs sit between the Z-Image loaders and every reader', () => {
  const loras = JSON.stringify([
    { name: 'a.safetensors', strength: 0.3 },
    { name: 'b.safetensors', strength: 0.6 },
  ])
  const g = buildPrompt(cfg, { ...naturalDefaults(cfg), prompt: 'A woman', loras })
  expect(g['930'].inputs).toMatchObject({ model: ['201', 0], clip: ['202', 0], lora_name: 'a.safetensors', strength_model: 0.3, strength_clip: 0.3 })
  expect(g['931'].inputs).toMatchObject({ model: ['930', 0], clip: ['930', 1], strength_model: 0.6 })
  expect(g['207'].inputs.model).toEqual(['931', 0])
  expect(g['203'].inputs.clip).toEqual(['931', 1])
  expect(g['214'].inputs).toMatchObject({ clip: ['931', 1] })
  expect(buildPrompt(cfg, { ...naturalDefaults(cfg), prompt: 'A woman' })['930']).toBeUndefined()
})

test('Mô tả tự nhiên on Anima: own files, real negative with the locked and minor blocks, its LoRAs on the UNET', () => {
  const v = { ...naturalDefaults(cfg, 'anima'), prompt: '1girl, a woman in a white hanfu on a cliff', seed: 7, cfg: 5 }
  const g = buildPrompt(cfg, v)
  expect(g['202'].inputs).toMatchObject({ clip_name: 'qwen_3_06b_base.safetensors', type: 'stable_diffusion' })
  expect(g['206'].inputs.vae_name).toBe('qwen_image_vae.safetensors')
  expect(g['208'].inputs).toMatchObject({ model: ['201', 0], seed: 7, steps: 30, cfg: 5, sampler_name: 'er_sde', negative: ['204', 0] })
  expect(g['203'].inputs.text).toBe('1girl, a woman in a white hanfu on a cliff. Every person in the image is an adult.')
  const neg = String(g['204'].inputs.text)
  expect(neg).toMatch(/^worst quality, low quality, score_1/)
  expect(neg).toContain(cfg.negative_locked.text)
  expect(neg).toContain(minorBlock())
  // hires off by default on Anima (30 steps already); face fix on
  expect(g['211']).toBeUndefined()
  expect(g['214'].inputs).toMatchObject({ image: ['209', 0], negative: ['204', 0] })
  const l = buildPrompt(cfg, { ...v, loras: JSON.stringify([{ name: 'a.safetensors', strength: 0.5 }]) })
  expect(l['208'].inputs.model).toEqual(['930', 0])
  // a Z-Image form keeps its own graph: no negative text, no Anima files
  expect(buildPrompt(cfg, { ...naturalDefaults(cfg), prompt: 'A woman' })['204'].class_type).toBe('ConditioningZeroOut')
})
