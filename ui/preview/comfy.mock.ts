// Stand-in for src/lib/comfy.ts used only by the design-preview build (preview/vite.config.ts).
// No ComfyUI server: characters, gallery and generation are simulated; images are drawn placeholders.
import appConfig from '../../app.json'
import minorWords from '../../config/minor_words.json'
import type { Graph, Values } from '../src/lib/graph'

document.documentElement.classList.add('dark')

// screenshots of the preview: ?ui=<json> seeds the stored UI state, ?click=<css>|<css> clicks those in turn after load
const shot = new URLSearchParams(location.search)
if (shot.get('ui')) localStorage.setItem('xianxia.ui', shot.get('ui')!)
shot
  .get('click')
  ?.split('|')
  .forEach((sel, i) => setTimeout(() => document.querySelector<HTMLElement>(sel)?.click(), 1500 + i * 500))
// ?type=<text>[&typeAt=<css>]: fill that textarea (default the first) as if typed, for screenshots of the description box
const typed = shot.get('type')
if (typed)
  setTimeout(() => {
    const ta = document.querySelector<HTMLTextAreaElement>(shot.get('typeAt') ?? 'textarea')
    if (!ta) return
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, typed)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }, 2500)

// the app fetches its config from the ComfyUI route; answer it from the bundled copy
const realFetch = window.fetch.bind(window)
const bundled: Record<string, unknown> = { '/xianxia/app.json': appConfig, '/xianxia/minor_words.json': minorWords }
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const hit = Object.keys(bundled).find((k) => String(input).endsWith(k))
  return hit ? Promise.resolve(new Response(JSON.stringify(bundled[hit]), { headers: { 'Content-Type': 'application/json' } })) : realFetch(input, init)
}) as typeof fetch

export const clientId = 'preview'
export type ImageRef = { filename: string; subfolder: string; type: string }
export type ComfyEvent =
  | { type: 'status'; queueRemaining: number }
  | { type: 'start'; promptId: string }
  | { type: 'node'; promptId: string; node: string | null }
  | { type: 'progress'; promptId: string; node: string; value: number; max: number }
  | { type: 'images'; promptId: string; images: ImageRef[] }
  | { type: 'done'; promptId: string }
  | { type: 'interrupted'; promptId: string }
  | { type: 'error'; promptId: string; node: string; nodeType: string; message: string }
  | { type: 'preview'; url: string }
export class ComfyError extends Error {}
export type Outfit = { name: string; prompt: string; attrs?: Record<string, string>; level?: number }
export type Character = { name: string; character: string; seed: number; portrait?: string; attrs?: Record<string, string>; outfits: Outfit[] }

const HUES = [168, 42, 350, 205, 280, 120]
function placeholder(label: string, hue: number, blur = false) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="416" height="608" viewBox="0 0 416 608">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="hsl(${hue},45%,34%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},35%,10%)"/></linearGradient>
<filter id="b"><feGaussianBlur stdDeviation="${blur ? 18 : 0}"/></filter></defs>
<rect width="416" height="608" fill="url(#g)"/>
<g filter="url(#b)" fill="hsl(${hue},30%,70%)" opacity="0.55"><circle cx="208" cy="190" r="62"/><path d="M96 608 C110 380 306 380 320 608Z"/></g>
<text x="208" y="560" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#fff" opacity="0.8">${label}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
const hueOf = (s: string) => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length]

let outputs = Array.from({ length: 7 }, (_, i) => `xianxia_app_${String(7 - i).padStart(5, '0')}_.png`)
const params = new Map<string, Values>()
let chars: Character[] = [
  {
    name: 'Tiên tử Lam Nguyệt',
    character: 'beautiful xianxia cultivator, elegant Chinese facial features, long flowing black hair, jade hairpin',
    seed: 888001,
    portrait: 'xianxia/lam-nguyet.png',
    outfits: [
      { name: 'Lam y lụa mỏng', prompt: 'off-shoulder hanfu, sheer silk robe, see-through sleeves' },
      { name: 'Bạch y tông môn', prompt: 'white sect robe, silver embroidery, wide sleeves, jade belt' },
    ],
  },
  { name: 'Ma nữ Huyết Liên', character: 'demonic cultivator, crimson eyes, silver hair, lotus tattoo', seed: 4242, outfits: [] },
]

export const viewUrl = (filename: string, thumb = false) => placeholder(filename.replace(/_\.png$/, '').slice(-5), hueOf(filename), !thumb && false)
// uploaded blobs (Ảnh ngoài) show themselves; anything else is a drawn portrait
export const viewInputUrl = (path: string) => blobs.get(path) ?? placeholder('chân dung', hueOf(path))

export async function loadCharacters() {
  return structuredClone(chars)
}
export async function saveCharacters(next: Character[]) {
  chars = structuredClone(next)
}
export type HistoryItem = { id: string; file: string; params: Values; at: number }
export const HISTORY_LIMIT = 500
let history: HistoryItem[] = []
export async function loadHistory() {
  return structuredClone(history)
}
export async function saveHistory(items: HistoryItem[]) {
  history = structuredClone(items.slice(0, HISTORY_LIMIT))
}
export async function uploadToInput(_file: string, name: string) {
  return `xianxia/${name}`
}
export type PngMeta = Record<string, { params: Values | null; at: number }>
export const listMeta = async (): Promise<PngMeta> => ({})
export const restoreLocal = async () => {}
export const mirrorLocal = () => {}
export async function listOutputs(prefix: string) {
  return outputs.filter((o) => o.startsWith(prefix))
}
export async function readPngParams(filename: string): Promise<Values | null> {
  return params.get(filename) ?? null
}

type Listener = (e: ComfyEvent) => void
const listeners = new Set<Listener>()
const emit = (e: ComfyEvent) => listeners.forEach((l) => l(e))
const queue: { id: string; stages: string[]; params: Values }[] = []
let running: string | null = null
let cancelRunning = false

async function runQueue() {
  if (running) return
  const job = queue.shift()
  if (!job) return
  running = job.id
  cancelRunning = false
  emit({ type: 'start', promptId: job.id })
  const tick = (ms: number) => new Promise((r) => setTimeout(r, ms))
  await tick(700)
  for (const node of job.stages) {
    emit({ type: 'node', promptId: job.id, node })
    const max = node === '12' ? 10 : 16
    for (let v = 1; v <= max; v++) {
      if (cancelRunning) {
        emit({ type: 'interrupted', promptId: job.id })
        running = null
        return void runQueue()
      }
      await tick(160)
      emit({ type: 'progress', promptId: job.id, node, value: v, max })
      emit({ type: 'preview', url: placeholder(`${Math.round((100 * v) / max)}%`, hueOf(job.id), true) })
    }
  }
  const name = `xianxia_app_${String(outputs.length + 1).padStart(5, '0')}_.png`
  outputs = [name, ...outputs]
  params.set(name, job.params)
  emit({ type: 'images', promptId: job.id, images: [{ filename: name, subfolder: '', type: 'output' }] })
  emit({ type: 'done', promptId: job.id })
  running = null
  runQueue()
}

export async function queuePrompt(prompt: Graph, p: Values): Promise<string> {
  const id = crypto.randomUUID()
  queue.push({ id, params: p, stages: ['7', '9', '12'].filter((n) => n in prompt) })
  setTimeout(runQueue, 50)
  return id
}
export const interrupt = async () => {
  cancelRunning = true
  return new Response()
}
export const cancelJob = async (id: string) => {
  const i = queue.findIndex((q) => q.id === id)
  if (i >= 0) queue.splice(i, 1)
  return new Response()
}
export function connect(onEvent: Listener) {
  listeners.add(onEvent)
  return () => listeners.delete(onEvent)
}

// ---- stubs for the rest of comfy.ts: settings and lists live in memory for the session
export type JobState = { status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'; images: string[]; error?: string }
export type OtherJob = { id: string; running: boolean; prompt: Graph; params?: Values; node?: string | null; value?: number; max?: number }
export type ModelInfo = { name: string; arch: string; size?: number }
export type Settings = { colabUrl: string; useColab: boolean }
export type Scene = { name: string; prompt: string; attrs?: Record<string, string>; thumb?: string }
export type RevealOverride = { tiers: import('../src/lib/reveal').RevealTier[] }
export type ExternalImage = { path: string; name: string; at: number }
export const TMP = 'xianxia/tmp'
export const EXTERNAL = 'xianxia/external'
const store = new Map<string, unknown>()
const reader =
  <T>(k: string, fallback: T) =>
  async (): Promise<T> =>
    structuredClone((store.get(k) as T) ?? fallback)
const writer =
  <T>(k: string) =>
  async (v: T) =>
    void store.set(k, structuredClone(v))
const remover = (k: string) => async () => void store.delete(k)
export const loadReveal = reader<RevealOverride | null>('reveal', null)
export const saveReveal = writer<RevealOverride>('reveal')
export const resetReveal = remover('reveal')
export const loadTags = reader<import('../src/lib/graph').TagsOverride | null>('tags', null)
export const saveTags = writer<import('../src/lib/graph').TagsOverride>('tags')
export const loadDefaults = reader<import('../src/lib/graph').DefaultsOverride | null>('defaults', null)
export const saveDefaults = writer<import('../src/lib/graph').DefaultsOverride>('defaults')
export const resetDefaults = remover('defaults')
export const loadSettings = reader<Settings>('settings', { colabUrl: '', useColab: false })
export const saveSettings = writer<Settings>('settings')
export const loadScenes = reader<Scene[]>('scenes', [])
export const saveScenes = writer<Scene[]>('scenes')
export const loadFavorites = reader<string[]>('favorites', [])
export const saveFavorites = writer<string[]>('favorites')
export const loadPresets = reader<Record<string, Values>>('presets', {})
export const savePresets = writer<Record<string, Values>>('presets')
export const loadExternal = reader<ExternalImage[]>('external', [])
export const saveExternal = writer<ExternalImage[]>('external')
export const mergeHistory = (ours: HistoryItem[]) => ours
export const jobState = async (): Promise<JobState | null> => null
export const otherJobs = async (): Promise<OtherJob[]> => []
export const probe = async (): Promise<string | null> => null
export const pushInput = async () => {}
export const listModels = async (): Promise<ModelInfo[]> => [{ name: 'SemiRealMM_v5.safetensors', arch: 'sdxl' }]
export const revealOutput = async () => {}
export const writeTags = async (text: string) => `sitting by lotus pond, playing flute, sunset (từ: ${text})`
export async function deleteOutputs(files: string[]) {
  outputs = outputs.filter((o) => !files.includes(o))
  return files
}
export const fetchBlob = async (url: string) => (await fetch(url)).blob()
const blobs = new Map<string, string>()
export async function uploadBlob(blob: Blob, name: string, subfolder = 'xianxia') {
  const path = `${subfolder}/${name}`
  blobs.set(path, URL.createObjectURL(blob))
  return path
}
export const thumbUrl = (t: string) => (t.includes('/') ? viewInputUrl(t) : viewUrl(t, true))
