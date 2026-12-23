import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { applyBuilder, buildPrompt, builderState, defaults, type AppConfig } from './graph'
import { promptsOf } from './prompt'
import {
  ANY_GIRLS,
  ANY_MIX,
  ANY_THEME,
  CLASHES,
  composeTheme,
  parseParts,
  parseThemes,
  partsErrors,
  themeErrors,
  withTheme,
  clashesOf,
  diversify,
  fixedForm,
  randomForm,
  undrawn,
} from './random'
import { minorWordsIn } from './reveal'

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8'))
// the 18+ dictionary is its own file, merged in at page load (App.tsx)
const cfg: AppConfig = {
  ...read('app.json'),
  adult_themes: parseThemes(read('config/adult_themes.json')),
  adult_parts: parseParts(read('config/adult_themes.json')),
}
// deterministic rng
const seeded = (s: number) => () => (s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32

test('random forms vary, keep the user reveal level and extra prompt, and honour the picked gaze', () => {
  const forms = Array.from({ length: 200 }, (_, i) => randomForm(cfg, { level: 33, reveal_gain: 0.5, extra: 'red umbrella' }, seeded(i + 1)))
  expect(forms.every((f) => String(f.scene).endsWith(', red umbrella'))).toBe(true)
  expect(forms.every((f) => /\([^()]+:1\.2\)/.test(String(f.scene)))).toBe(true) // action weighted
  expect(new Set(forms.map((f) => f.scene)).size).toBeGreaterThan(150)
  expect(forms.every((f) => f.level === 33 && f.step === 'random' && !String(f.outfit).includes('cleavage cutout'))).toBe(true)
  expect(forms.every((f) => String(f.character).includes('2.5d cg'))).toBe(true)
  const human = forms.filter((f) => f['b.character.race'] === 'human').length
  expect(human).toBeGreaterThan(120) // ~70%
  expect(human).toBeLessThan(165)
  const candid = forms.filter((f) => f['toggle.candid'])
  // every gaze equally likely, eye contact included
  expect(candid.length).toBeGreaterThan(140)
  expect(candid.length).toBeLessThan(195)
  for (const f of candid) {
    expect(String(f.scene)).not.toContain('looking at viewer')
    expect(String(f.negative)).toContain('eye contact')
    const g = buildPrompt(cfg, f)
    expect(String(g['30'].inputs.f_string)).not.toContain('looking at viewer')
  }
  for (const f of forms.filter((f) => !f['toggle.candid'])) expect(String(buildPrompt(cfg, f)['30'].inputs.f_string)).toContain('looking at viewer')
})

test('random picks avoid contradicting pairs, and an extra asking for eye contact turns candid off', () => {
  const forms = Array.from({ length: 200 }, (_, i) => randomForm(cfg, { extra: 'Looking at viewer, smiling' }, seeded(i + 1)))
  expect(forms.some((f) => f['b.scene.pose'])).toBe(false)
  expect(forms.filter((f) => ['closeup', 'behind'].includes(String(f['b.scene.shot'])))).toEqual([])
  expect(forms.filter((f) => ['closed', 'wink'].includes(String(f['b.character.expression'])))).toEqual([])
  expect(new Set(forms.map((f) => f['b.scene.shot'])).size).toBeGreaterThan(5)
  expect(forms.every((f) => !f['toggle.candid'] && !String(f.negative).includes('eye contact'))).toBe(true)
})

test('random images use hires ×1.3; reusing one in Tạo ảnh restores the default scale', async () => {
  const { reuseForm, defaults } = await import('./graph')
  const f = randomForm(cfg, { level: 20 }, seeded(7))
  expect(f.hires_scale).toBe(1.3)
  expect(buildPrompt(cfg, f)['8'].inputs.scale_by).toBe(1.3)
  expect(reuseForm(cfg, f).hires_scale).toBe(defaults(cfg).hires_scale)
})

test('a frame picked on the page is kept, portrait included for 2 girls; an unknown one is drawn', () => {
  const forms = Array.from({ length: 30 }, (_, i) => randomForm(cfg, { girls: '2', size: 'portrait' }, seeded(i + 1)))
  expect(forms.every((f) => f.size === 'portrait')).toBe(true)
  const drawn = Array.from({ length: 30 }, (_, i) => randomForm(cfg, { size: '' }, seeded(i + 1)))
  expect(new Set(drawn.map((f) => f.size)).size).toBeGreaterThan(1)
})

test('girl count: picked or random per image, more than one never in a portrait frame', () => {
  expect(randomForm(cfg, { girls: '2' }, seeded(1)).girls).toBe('2')
  const any = Array.from({ length: 60 }, (_, i) => randomForm(cfg, { girls: 'random' }, seeded(i + 1)))
  expect(new Set(any.map((f) => f.girls))).toEqual(new Set(['1', '2', '3']))
  for (const f of any.filter((f) => f.girls !== '1')) {
    expect(f.size).not.toBe('portrait')
    expect(String(f.random_caption)).toMatch(/^[23] cô/)
  }
})

test('the fixed part of a random form has the template and pinned style but nothing drawn', () => {
  const v = fixedForm(cfg, { level: 33, extra: 'red umbrella' })
  const text = promptsOf(buildPrompt(cfg, v)).positive[0].text
  expect(text).toContain('masterpiece')
  expect(text).toContain('2.5d cg')
  expect(text).not.toContain('red umbrella')
  expect(v.scene).toBe('')
  expect(v.level).toBe(33)
})

test('diversify redraws camera, pose/action, light and expression, keeps the rest and drops clashing typed tags', () => {
  const base = { ...defaults(cfg), 'b.scene.place': 'lake', 'b.scene.extra': 'from below, cowboy shot, moonlight, hand on railing' }
  const forms = Array.from({ length: 40 }, (_, i) => diversify(cfg, base, seeded(i + 1)))
  for (const f of forms) {
    expect(f.outfit).toBe(base.outfit)
    expect(f['b.scene.place']).toBe('lake')
    expect(f['b.scene.extra']).toBe('hand on railing')
    expect(!!f['b.scene.pose'] && !!f['b.scene.action']).toBe(false)
    expect(String(f.negative).split('eye contact').length).toBeLessThanOrEqual(2)
  }
  expect(new Set(forms.map((f) => f.scene)).size).toBeGreaterThan(30)
})

test('every clash names a real option', () => {
  const real = new Set(Object.entries(cfg.builders).flatMap(([b, bd]) => bd.attrs.flatMap((a) => a.options.map((o) => `${b}.${a.id}.${o.id}`))))
  expect([...CLASHES.keys()].filter((k) => !real.has(k))).toEqual([])
})

test('clashes are only warned about: draws still make them, clashesOf names them', () => {
  expect(Array.from({ length: 300 }, (_, i) => clashesOf(cfg, randomForm(cfg, {}, seeded(i + 1)))).some((c) => c.length)).toBe(true)
  expect(clashesOf(cfg, { ...defaults(cfg), 'b.scene.time': 'day', 'b.scene.extra': 'moonlight' })).toEqual(['Ban ngày ↔ Ánh trăng'])
})

test('typed text takes its attribute: no second time of day, gaze or hair length against it', () => {
  const forms = (extra: string) => Array.from({ length: 200 }, (_, i) => randomForm(cfg, { extra }, seeded(i + 1)))
  expect(forms('night').filter((f) => f['b.scene.time'])).toEqual([])
  expect(forms('looking at viewer').filter((f) => f['b.scene.gaze'])).toEqual([])
  expect(forms('short hair').filter((f) => f['b.character.hairlen'])).toEqual([])
  expect(forms('').filter((f) => f['b.character.race'] === 'ghost')).toEqual([])
})

test('semi-random warns only about picks that stay: a redrawn gaze never clashes with the vibe', () => {
  const d = defaults(cfg)
  const v = applyBuilder(cfg.builders, 'character', d, { ...builderState(cfg.builders, 'character', d), vibe: 'seductive' })
  const dreamy = applyBuilder(cfg.builders, 'scene', v, { ...builderState(cfg.builders, 'scene', v), gaze: 'dreamy' })
  expect(clashesOf(cfg, dreamy).length).toBeGreaterThan(0)
  expect(clashesOf(cfg, undrawn(cfg, dreamy))).toEqual([])
})

test('18+ themes lead the scene, replace what they describe, turn the reveal tags off, and stay adult-only', () => {
  const themes = cfg.adult_themes ?? []
  expect(themes.length).toBeGreaterThan(10)
  for (const t of themes) {
    expect(minorWordsIn(t.tags)).toEqual([])
    expect(t.tags).not.toMatch(/\b(?:school|student|teen|young|petite|flat chest)/i)
  }
  // seeds spread out: this LCG's first draw (the theme) barely moves for neighbouring seeds
  const forms = Array.from({ length: 100 }, (_, i) => randomForm(cfg, { theme: ANY_THEME, extra: 'red umbrella' }, seeded(i * 7919 + 1)))
  expect(new Set(forms.map((f) => String(f.random_caption).split(' · ')[0])).size).toBeGreaterThan(8)
  for (const f of forms) {
    const t = themes.find((x) => String(f.scene).startsWith(x.tags))!
    expect(t).toBeDefined()
    expect(String(f.scene).endsWith(', red umbrella')).toBe(true)
    expect(f['toggle.reveal']).toBe(false)
    for (const r of t.replaces ?? []) {
      if (r === 'outfit') expect(f.outfit).toBe('')
      else expect(f[`b.${r}`] ?? '').toBe('')
    }
    expect(String(buildPrompt(cfg, f)['30'].inputs.f_string)).toMatch(/adult woman/)
  }
  // no theme: as before
  expect(randomForm(cfg, {}, seeded(1)).scene).toBe(randomForm(cfg, { theme: '' }, seeded(1)).scene)
})

test('an edited 18+ theme list is refused with a minor word, an empty name or tag, or a repeated id', () => {
  const themes = cfg.adult_themes ?? []
  expect(themeErrors(themes)).toEqual([])
  const t = { id: 'x', label: 'X', tags: 'nude' }
  expect(themeErrors([{ ...t, tags: 'nude, schoolgirl' }])[0]).toContain('schoolgirl')
  expect(themeErrors([{ ...t, label: ' ' }])).toHaveLength(1)
  expect(themeErrors([{ ...t, tags: '' }])).toHaveLength(1)
  expect(themeErrors([t, t])).toHaveLength(1)
})

test('the theme file: replaces presets expand, reveal defaults off, a bad file is refused', () => {
  const file = read('config/adult_themes.json')
  const t = parseThemes(file)
  expect(t).toEqual(cfg.adult_themes)
  expect(t.every((x) => x.replaces!.length > 0 && x.reveal === false)).toBe(true)
  expect(parseThemes({ themes: [{ id: 'a', label: 'A', tags: 'nude', reveal: true }] })[0].reveal).toBeUndefined()
  expect(() => parseThemes({ themes: [{ id: 'a', label: 'A', tags: 'nude', replaces: 'nope' }] })).toThrow('nope')
  expect(() => parseThemes({ themes: [{ id: 'a', label: 'A', tags: 'nude, schoolgirl' }] })).toThrow('schoolgirl')
  expect(() => parseThemes({})).toThrow('themes')
})

test('a theme put on the Tạo ảnh form clears what it replaces and leads the scene text', () => {
  const themes = cfg.adult_themes!
  const sceneB = Object.keys(cfg.builders).find((id) => cfg.builders[id].target === 'scene')!
  const typed = (v: typeof form) => builderState(cfg.builders, sceneB, v).extra ?? ''
  const form = applyBuilder(cfg.builders, sceneB, { ...defaults(cfg), outfitName: 'X' }, { place: 'palace', pose: 'standing', extra: 'red umbrella' })
  const onsen = withTheme(
    cfg,
    form,
    themes.find((t) => t.id === 'onsen')!,
  )
  expect(typed(onsen)).toBe(themes.find((t) => t.id === 'onsen')!.tags) // place theme: the typed scene goes
  expect(onsen['b.scene.place'] ?? '').toBe('')
  expect(onsen['b.scene.pose'] ?? '').toBe('')
  expect(onsen.outfitName).toBe('')
  expect(onsen['toggle.reveal']).toBe(false)
  // pose-only themes keep the place and the typed text, and replace each other
  const lift = themes.find((t) => t.id === 'lift')!
  const pull = themes.find((t) => t.id === 'pull')!
  const a = withTheme(cfg, form, lift)
  expect(a['b.scene.place']).toBe('palace')
  expect(a.outfitName).toBe('X')
  expect(typed(a)).toBe(`${lift.tags}, red umbrella`)
  expect(typed(withTheme(cfg, a, pull))).toBe(`${pull.tags}, red umbrella`)
})

test('Tự ghép: one state, place, fitting pose and 0-2 details per image, never a pose that needs another kind of place', () => {
  const parts = cfg.adult_parts!
  expect(partsErrors(parts)).toEqual([])
  const forms = Array.from({ length: 300 }, (_, i) => randomForm(cfg, { theme: ANY_MIX }, seeded(i * 7919 + 1)))
  expect(new Set(forms.map((f) => f.random_caption)).size).toBeGreaterThan(250)
  for (const f of forms) {
    const [state, place, pose, ...details] = String(f.random_caption).split(' · ')
    const pl = parts.place.find((p) => p.label === place)!
    const fit = (g: keyof typeof parts, label: string) => {
      const p = parts[g].find((x) => x.label === label)!
      expect(p).toBeDefined()
      if (p.on) expect(p.on.some((k) => pl.kind!.includes(k))).toBe(true)
    }
    fit('state', state)
    fit('pose', pose)
    // details then the drawn gaze/place captions may follow; only dictionary details are checked
    for (const d of details) if (parts.detail.some((x) => x.label === d)) fit('detail', d)
    expect(f['toggle.reveal']).toBe(false)
    expect(f.outfit).toBe('')
    expect(String(f.scene).startsWith(parts.state.find((x) => x.label === state)!.tags)).toBe(true)
  }
  // no place without a fitting pose: none drawn
  expect(composeTheme({ ...parts, place: [{ id: 'x', label: 'X', tags: 'x', kind: ['nowhere'] }] })).toBeUndefined()
  expect(partsErrors({ ...parts, place: [...parts.place, { id: 'x', label: 'X', tags: 'x', kind: ['nowhere'] }] })[0]).toContain('X')
  expect(partsErrors({ ...parts, detail: [{ id: 'y', label: 'Y', tags: 'schoolgirl' }] })[0]).toContain('schoolgirl')
  expect(parseParts({}).place).toEqual([])
})

test('a theme that needs a partner sets the head count over the picked one; any-count never draws the couple', () => {
  const t = { id: 'p', label: 'P', tags: 'cowgirl position', replaces: ['outfit', 'scene.pose', 'scene.action'], reveal: false, girls: 'couple' }
  const c: AppConfig = { ...cfg, adult_themes: [t] }
  const f = randomForm(c, { theme: 'p', girls: '1' }, seeded(3))
  expect(f.girls).toBe('couple')
  expect(String(buildPrompt(c, f)['120'].inputs.value)).toContain('1boy')
  expect(withTheme(c, defaults(c), t).girls).toBe('couple')
  const any = Array.from({ length: 200 }, (_, i) => randomForm(cfg, { girls: ANY_GIRLS }, seeded(i * 7919 + 1)).girls)
  expect(new Set(any)).toEqual(new Set(['1', '2', '3']))
  expect(parseThemes({ themes: [{ ...t, replaces: undefined }] })[0].girls).toBe('couple')
})

test('with men in the frame the face fix gets the neutral prompt (candid on or off), and the frame is never portrait', () => {
  for (const girls of ['couple', '1g2b', '1gmb', '2g1b'])
    for (const candid of [true, false]) {
      const g = buildPrompt(cfg, { ...defaults(cfg), girls, 'toggle.candid': candid })
      const face = String(g['12'].inputs.wildcard)
      expect(face).not.toMatch(/female|woman|eyeliner|lips/)
      expect(String(g['120'].inputs.value)).toMatch(/boy/)
    }
  expect(String(buildPrompt(cfg, { ...defaults(cfg), girls: '2' })['12'].inputs.wildcard)).toContain('adult woman')
  const forms = Array.from({ length: 60 }, (_, i) => randomForm(cfg, { girls: '1g2b' }, seeded(i * 7919 + 1)))
  expect(forms.every((f) => f.size !== 'portrait' && String(f.random_caption).startsWith('1 cô + 2 nam'))).toBe(true)
})
