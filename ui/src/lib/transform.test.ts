import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { buildPrompt, defaults, type AppConfig } from './graph'
import { STYLE_PROMPT } from './transform'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))
const up = (up_ctx: boolean) => buildPrompt(cfg, { ...defaults(cfg), up_image: 'x.png', up_model: 'm.pth', up_w: 2048, up_h: 3072, up_redraw: 0.3, up_ctx })

test('one style prompt: tiles and outside images use node 94, with cinematic lighting and the adult anchors', () => {
  expect(STYLE_PROMPT).toBe(cfg.workflow['94'].inputs.value)
  expect(STYLE_PROMPT).toMatch(/cinematic lighting.*mature female, adult woman/)
  expect(up(true)['116'].inputs.text).toBe(STYLE_PROMPT)
})

test('outside image: no default character and no forced gaze in the face fix', () => {
  const g = up(false)
  expect(g['4'].inputs.text).toBe(STYLE_PROMPT)
  expect(g['26'].inputs.value).toBe('')
  const face = String(g['30'].inputs.f_string)
  expect(face).not.toMatch(/seductive gaze|looking at viewer/)
  expect(face).toMatch(/mature female, adult woman.*glossy lips, \{a\}$/)
  // an app image keeps its own prompt and character
  expect(up(true)['26'].inputs.value).toBe(cfg.workflow['26'].inputs.value)
})

test('vary on an outside image: user text + style tags, no scene prompt (1girl) or reveal tags; the text still passes the minor filter', () => {
  const vary = (extra: object) => buildPrompt(cfg, { ...defaults(cfg), var_image: 'x.png', var_w: 1024, var_h: 1024, var_strength: 0.6, ...extra })
  const g = vary({ outside: true, character: '', outfit: '', scene: 'misty mountain lake, loli' })
  expect(String(g['4'].inputs.text)).toMatch(/^misty mountain lake, masterpiece/)
  expect(g['63'].inputs.text).toBe(g['4'].inputs.text)
  expect(g['103'].inputs.f_string).toBe(`{a}, ${STYLE_PROMPT}`)
  expect(String(g['28'].inputs.value)).not.toMatch(/loli/)
  expect(String(g['30'].inputs.f_string)).not.toMatch(/looking at viewer/)
  // an app image keeps the normal prompt chain
  expect(vary({})['63'].inputs.text).toBe(buildPrompt(cfg, defaults(cfg))['63'].inputs.text)
  expect(vary({})['103']).toBeUndefined()
})

test('hires colour match: the hires image is matched to the image it started from, before face fix and save', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), 'toggle.hires': true, 'toggle.face': true })
  expect(g['141'].inputs).toMatchObject({ image_target: ['10', 0], image_ref: ['140', 0], method: 'reinhard_lab' })
  expect(g['140'].inputs.samples).toEqual(['7', 0])
  expect(g['12'].inputs.image).toEqual(['141', 0])
  expect(buildPrompt(cfg, { ...defaults(cfg), 'toggle.hires': true, 'toggle.face': false })['13'].inputs.images).toEqual(['141', 0])
  // finishing a draft: matched to the draft
  expect(buildPrompt(cfg, { ...defaults(cfg), draft_image: 'd.png' })['140'].inputs.samples).toEqual(['32', 0])
  // no hires pass, no match
  const off = buildPrompt(cfg, { ...defaults(cfg), 'toggle.hires': false })
  expect(off['141']).toBeUndefined()
  expect(off['140']).toBeUndefined()
})
