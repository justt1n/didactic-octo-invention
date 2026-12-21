import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { mergeHistory, type HistoryItem } from './comfy'
import { applyStep, builderState, compose, defaults, outsideParams, reuseForm, withoutCandid, type AppConfig } from './graph'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

test('reusing a random image drops its hidden candid settings (#7)', () => {
  // what lib/random.ts makes for a gaze away from the camera
  const r = { ...defaults(cfg), step: 'random', 'toggle.candid': true, negative: `${defaults(cfg).negative}, looking at viewer, eye contact` }
  const v = reuseForm(cfg, r)
  expect(v['toggle.candid']).toBe(false)
  expect(v.negative).toBe(defaults(cfg).negative)
  // and every step forces it off anyway
  for (const s of ['character', 'wardrobe', 'scene'] as const) expect(applyStep(cfg, r, s)['toggle.candid']).toBe(false)
})

test('withoutCandid leaves a negative without the suffix alone', () => {
  expect(withoutCandid(cfg, { negative: 'blurry, looking at viewer' }).negative).toBe('blurry, looking at viewer')
})

test('reusing a face candidate does not carry its forced portrait values (#19)', () => {
  const form = { ...defaults(cfg), 'b.scene.extra': 'on a cliff at dawn', 'b.outfit.extra': 'red silk hanfu', level: 80 }
  const sent = applyStep(cfg, form, 'character')
  expect(sent.scene).toBe(cfg.steps.character.values.scene)
  const v = reuseForm(cfg, sent)
  expect(v.scene).toBe(compose(cfg.builders.scene, builderState(cfg.builders, 'scene', form)))
  expect(v.outfit).toContain('red silk hanfu')
  expect(v.level).toBe(defaults(cfg).level)
  expect(v['toggle.hires']).toBe(defaults(cfg)['toggle.hires'])
  // a scene image comes back as it was
  const scene = applyStep(cfg, form, 'scene')
  expect(reuseForm(cfg, scene).scene).toBe(scene.scene)
})

test('outside params carry no app prompt and stay flagged (#8)', () => {
  const p = outsideParams(cfg)
  expect([p.character, p.outfit, p.scene, p.outside]).toEqual(['', '', '', true])
  expect(p.level).toBe(cfg.fields.find((f) => f.id === 'level')!.min)
})

test('history merge keeps the other tab, drops what this tab deleted (#24)', () => {
  const it = (id: string, at: number, file = `${id}.png`): HistoryItem => ({ id, file, params: { characterName: id }, at })
  const ours = [{ ...it('a', 3), params: { characterName: 'renamed' } }, it('b', 1)]
  const stored = [it('a', 3), it('c', 2), it('d', 4)]
  const merged = mergeHistory(ours, stored, new Set(['d.png']))
  expect(merged.map((i) => i.id)).toEqual(['a', 'c', 'b'])
  expect(merged[0].params.characterName).toBe('renamed')
})
