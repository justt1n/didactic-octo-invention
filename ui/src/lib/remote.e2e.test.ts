// Manual e2e: needs local ComfyUI on 8188 and a CORS-enabled one on 8189 (stand-in for Colab).
// E2E=1 npx vitest run src/lib/remote.e2e.test.ts      (E2E_DROP=1 additionally expects you to kill 8189)
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { connect, probe, queuePrompt, readPngParams, type ComfyEvent } from './comfy'
import { buildPrompt, defaults, type AppConfig } from './graph'

const LOCAL = 'http://127.0.0.1:8188'
const REMOTE = 'http://127.0.0.1:8189'
const realFetch = globalThis.fetch
globalThis.fetch = (u, init) => realFetch(typeof u === 'string' && u.startsWith('/') ? LOCAL + u : u, init)

test.skipIf(!process.env.E2E || process.env.E2E_DROP)('remote job lands in local output with its params', async () => {
  const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))
  expect(await probe(REMOTE)).toBeTruthy()
  expect(await probe('http://127.0.0.1:1')).toBeNull()
  const params = { ...defaults(cfg), steps: 6, 'toggle.hires': false, 'toggle.face': false, seed: 4242 }
  const events: ComfyEvent[] = []
  let drops = 0
  const t0 = Date.now()
  const done = new Promise<void>((resolve) => {
    const close = connect(
      (e) => {
        if (e.type !== 'preview' && e.type !== 'progress') events.push(e)
        if (e.type === 'done' || e.type === 'error') { close(); resolve() }
      },
      REMOTE,
      () => drops++,
    )
  })
  await new Promise((r) => setTimeout(r, 500))
  const id = await queuePrompt(buildPrompt(cfg, params), params, REMOTE)
  await done
  console.log('seconds', (Date.now() - t0) / 1000, events.map((e) => e.type).join(','))
  const imgs = events.find((e) => e.type === 'images' && e.promptId === id)
  expect(events.at(-1)).toMatchObject({ type: 'done', promptId: id })
  const file = (imgs as { images: { filename: string }[] }).images[0].filename
  console.log('local file', file)
  expect((await readPngParams(file))?.seed).toBe(4242)
  expect(drops).toBe(0)
}, 600_000)

test.skipIf(!process.env.E2E_DROP)('dropped remote socket is reported and probe fails', async () => {
  let drops = 0
  const close = connect(() => {}, REMOTE, () => drops++)
  await new Promise((r) => setTimeout(r, 1000))
  await realFetch(`${LOCAL}/system_stats`) // keep local alive check trivial
  await new Promise((r) => setTimeout(r, 8000)) // kill 8189 during this window
  close()
  expect(drops).toBeGreaterThan(0)
  expect(await probe(REMOTE)).toBeNull()
}, 30_000)
