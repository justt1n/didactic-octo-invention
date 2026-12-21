import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { aiForm, buildPrompt, defaults, type AppConfig } from './graph'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

test('Tạo bằng AI: the head count goes to Số người, the rest is the whole scene text', () => {
  const v = aiForm(cfg, { ...defaults(cfg), characterName: 'Lan', model: 'x.safetensors' }, '2girls, long black hair, drinking tea, pavilion')
  expect(v).toMatchObject({ girls: '2', scene: 'long black hair, drinking tea, pavilion', step: 'ai', characterName: '', model: 'x.safetensors' })
  const text = String(buildPrompt(cfg, v)['4'].inputs.text)
  expect(text).toContain('(2girls:1.2)')
  expect(text.endsWith('long black hair, drinking tea, pavilion')).toBe(true)
  expect(aiForm(cfg, defaults(cfg), '1girl, solo, white hanfu')).toMatchObject({ girls: '1', scene: 'white hanfu' })
  // whatever the model writes, the banned (minor) words never reach the graph
  const banned = String(buildPrompt(cfg, aiForm(cfg, defaults(cfg), '1girl, solo, loli, nude, hot spring'))['4'].inputs.text)
  expect(banned).not.toMatch(/loli/i)
  expect(banned).toContain('nude, hot spring')
})
