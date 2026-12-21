import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { applyStep, buildPrompt, defaults, type AppConfig } from './graph'
import { dedupeTags, promptsOf } from './prompt'
import { revealOf } from './reveal'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

test('prompts are filled the way ComfyUI runs the string nodes', () => {
  const v = { ...defaults(cfg), level: 40, scene: 'moonlit lake' }
  const { positive, negative } = promptsOf(buildPrompt(cfg, v))
  const s = revealOf(cfg)
  const tier = s.tiers[s.tierOf(40)].tags
  const hires = positive.find((u) => u.passes.includes('Hires'))!.text
  expect(hires.startsWith(`(${tier}:${s.weight(40)})`)).toBe(true)
  expect(hires).toContain('moonlit lake')
  expect(hires).not.toMatch(/\{\w+\}/)
  expect(positive.find((u) => u.passes.includes('Sửa mặt'))!.text).toMatch(/^masterpiece/)
  for (const u of negative) expect(u.text).toContain('underage')
})

test('a hand-written prompt replaces the composed one, minus minor words, only in the studio step', () => {
  const v = { ...defaults(cfg), prompt_override: 'red silk, loli, lake', face_override: 'calm face' }
  const { positive } = promptsOf(buildPrompt(cfg, applyStep(cfg, v, 'scene')))
  expect(positive.map((u) => u.text)).toEqual(['red silk, lake', 'calm face'])
  expect(positive[0].passes).toEqual(['Pass đầu', 'Hires'])
  const portrait = promptsOf(buildPrompt(cfg, applyStep(cfg, v, 'character'))).positive
  expect(portrait.some((u) => u.text.includes('red silk') || u.text === 'calm face')).toBe(false)
})

test('a tag picked twice goes once, weighted groups stay whole', () => {
  expect(dedupeTags('masterpiece, Mature  female, (1girl, solo:1.2), mature female, solo, red dress, (solo:1.3)')).toBe(
    'masterpiece, Mature  female, (1girl, solo:1.2), red dress',
  )
  // a weak reveal phrase does not swallow the outfit's own tag
  expect(dedupeTags('(high collar, modest:0.8), high collar')).toBe('(high collar, modest:0.8), high collar')
})

test('the built prompt is plain text, outfit before scene, each tag once; reveal off drops the tier tags', () => {
  const v = { ...defaults(cfg), level: 40, character: 'mature female, black hair', outfit: 'red dress, black hair', scene: 'lake' }
  const text = String(buildPrompt(cfg, v)['4'].inputs.text)
  const tier = revealOf(cfg).tiers[revealOf(cfg).tierOf(40)].tags
  expect(text.startsWith(`(${tier}:`)).toBe(true)
  expect(text.match(/mature female/g)).toHaveLength(1)
  expect(text.match(/black hair/g)).toHaveLength(1)
  expect(text.indexOf('red dress')).toBeLessThan(text.indexOf('lake'))
  const off = buildPrompt(cfg, { ...v, 'toggle.reveal': false })
  for (const n of ['4', '63']) expect(String(off[n].inputs.text)).not.toContain(tier)
  expect(String(off['4'].inputs.text)).toMatch(/^masterpiece/)
})
