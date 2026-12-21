// scripts/env.sh, pc/setup.ps1 and the Colab notebook each pin ComfyUI and the Impact extensions; app.json's nodes are
// only known to work at those commits, so the three copies must not drift apart.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

test('ComfyUI / Impact-Pack / Impact-Subpack are pinned to the same commits everywhere', () => {
  const files = ['scripts/env.sh', 'pc/setup.ps1', 'colab/xianxia_colab.ipynb']
  for (const name of ['COMFY', 'IMPACT', 'SUBPACK']) {
    const pins = files.map((f) => new RegExp(`\\b\\$?${name}(?:_COMMIT)?\\s*=\\s*['"]?([0-9a-f]{40})`).exec(read(f))?.[1])
    expect(pins.every(Boolean), `${name} pinned in ${files.join(', ')}`).toBe(true)
    expect(new Set(pins).size, `${name}: ${pins.join(' / ')}`).toBe(1)
  }
})
