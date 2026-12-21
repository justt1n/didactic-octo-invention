// Manual: dump graphs built by the real buildPrompt for experiment scripts.
// DUMP=/path/sets.json npx vitest run src/lib/dump.e2e.test.ts   -> writes sets.out.json
import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { applyStep, buildPrompt, defaults, type AppConfig, type StepId, type Values } from './graph'

test.skipIf(!process.env.DUMP)('dump graphs', () => {
  const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))
  const sets: { name: string; step?: StepId; values: Values }[] = JSON.parse(readFileSync(process.env.DUMP!, 'utf8'))
  const out = sets.map((s) => {
    const v = { ...defaults(cfg), ...s.values }
    const params = s.step ? applyStep(cfg, v, s.step) : v
    return { name: s.name, params, prompt: buildPrompt(cfg, params) }
  })
  writeFileSync(process.env.DUMP!.replace(/\.json$/, '.out.json'), JSON.stringify(out))
})
