import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { AppConfig } from './graph'
import { PREVIEW_PREFIX, previewFiles, previewPrompt } from './preview'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))
const texts = (g: Record<string, { class_type: string; inputs: Record<string, unknown> }>) =>
  Object.values(g)
    .flatMap((n) => Object.values(n.inputs))
    .filter((x): x is string => typeof x === 'string')
    .join(' | ')

test('an option illustration saves under its own name and carries only that pick', () => {
  for (const [b, attr, opt] of [
    ['character', 'skin', 'fair'],
    ['outfit', 'color', 'white'],
    ['scene', 'place', cfg.builders.scene.attrs.find((a) => a.id === 'place')!.options[0].id],
  ]) {
    const { graph, values } = previewPrompt(cfg, b, attr, opt)
    const saves = Object.values(graph).filter((n) => n.class_type === 'SaveImage')
    expect(saves.length).toBeGreaterThan(0)
    for (const s of saves) expect(s.inputs.filename_prefix).toBe(`${PREVIEW_PREFIX}${b}.${attr}.${opt}`)
    const tags = cfg.builders[b].attrs.find((a) => a.id === attr)!.options.find((o) => o.id === opt)!.tags
    expect(texts(graph)).toContain(tags)
    expect(values[`b.${b}.${attr}`]).toBe(opt)
    expect(values['toggle.hires']).toBe(false)
  }
})

test('the newest illustration of an option wins; other outputs are ignored', () => {
  expect(
    previewFiles([
      'xianxia_app_00001_.png',
      'xianxia_pv.character.skin.fair_00002_.png',
      'xianxia_pv.character.skin.fair_00001_.png',
      'xianxia_pv.outfit.color.white_00001_.png',
    ]),
  ).toEqual({ 'character.skin.fair': 'xianxia_pv.character.skin.fair_00002_.png', 'outfit.color.white': 'xianxia_pv.outfit.color.white_00001_.png' })
})
