// Thin client for the ComfyUI HTTP + websocket API (same origin, see ../../__init__.py).
import type { AdultTheme, DefaultsOverride, Graph, TagsOverride, Values } from './graph'
import type { RevealTier } from './reveal'

// kept per tab across reloads: ComfyUI sends a job's progress only to the client that queued it, and the jobs this tab
// queued before a reload are taken back (App.tsx) instead of showing as Ngoài app.
// ponytail: a duplicated tab copies sessionStorage and shares the id; ComfyUI then sends events to the newer socket only
export const clientId = (() => {
  try {
    const id = sessionStorage.getItem('xianxia.clientId') ?? crypto.randomUUID()
    sessionStorage.setItem('xianxia.clientId', id)
    return id
  } catch {
    return crypto.randomUUID()
  }
})()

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

// App data lives server-side in user/default/ via ComfyUI's userdata API (atomic write, survives browser resets).
async function readUser<T>(name: string, fallback: T, what: string): Promise<T> {
  const res = await fetch(`/api/userdata/${name}`)
  if (res.status === 404) return fallback
  if (!res.ok) throw new ComfyError(`Không đọc được ${what} (HTTP ${res.status})`)
  return res.json()
}

async function writeUser(name: string, data: unknown, what: string): Promise<void> {
  const res = await fetch(`/api/userdata/${name}`, { method: 'POST', body: JSON.stringify(data, null, 2) })
  if (!res.ok) throw new ComfyError(`Không lưu được ${what} (HTTP ${res.status})`)
}

async function deleteUser(name: string, what: string): Promise<void> {
  const res = await fetch(`/api/userdata/${name}`, { method: 'DELETE' })
  if (!res.ok && res.status !== 404) throw new ComfyError(`Không xoá được ${what} (HTTP ${res.status})`)
}

/**
 * This browser's own state (localStorage `xianxia.*`: open page, layout, filters, the form being written) mirrored into
 * userdata, so a data folder copied to another machine opens the same. Restore fills only keys this browser lacks.
 */
const LOCAL_FILE = 'xianxia_local.json'
export async function restoreLocal() {
  try {
    const saved = await readUser<Record<string, string>>(LOCAL_FILE, {}, 'trạng thái giao diện')
    for (const [k, v] of Object.entries(saved)) if (k.startsWith('xianxia.') && localStorage.getItem(k) === null) localStorage.setItem(k, v)
  } catch {
    /* start from this browser's own state */
  }
}
export function mirrorLocal(every = 5000) {
  let last = ''
  const tick = () => {
    const keys = Object.keys(localStorage)
      .filter((k) => k.startsWith('xianxia.'))
      .sort()
    const snap = JSON.stringify(Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])))
    if (snap === last) return
    last = snap
    writeUser(LOCAL_FILE, JSON.parse(snap), 'trạng thái giao diện').catch(() => (last = ''))
  }
  setInterval(tick, every)
  addEventListener('pagehide', tick)
}

/** Reveal tiers edited in Settings; they replace app.json's reveal.tiers. null: use app.json's own. */
export type RevealOverride = { tiers: RevealTier[] }
export const loadReveal = () => readUser<RevealOverride | null>('xianxia_reveal.json', null, 'bậc độ gợi cảm')
export const saveReveal = (r: RevealOverride) => writeUser('xianxia_reveal.json', r, 'bậc độ gợi cảm')
export const resetReveal = () => deleteUser('xianxia_reveal.json', 'bậc độ gợi cảm')

/** 18+ themes of the random tab edited in Settings; they replace app.json's adult_themes. null: app.json's own. */
export const loadThemes = () => readUser<{ themes: AdultTheme[] } | null>('xianxia_themes.json', null, 'chủ đề 18+')
export const saveThemes = (themes: AdultTheme[]) => writeUser('xianxia_themes.json', { themes }, 'chủ đề 18+')
export const resetThemes = () => deleteUser('xianxia_themes.json', 'chủ đề 18+')

/** Option tags / base text of the builders edited in the app. null: app.json's own. */
export const loadTags = () => readUser<TagsOverride | null>('xianxia_tags.json', null, 'prompt ẩn')
export const saveTags = (o: TagsOverride) => writeUser('xianxia_tags.json', o, 'prompt ẩn')

/** Form defaults edited in Settings (only what differs from app.json). null: app.json's own. */
export const loadDefaults = () => readUser<DefaultsOverride | null>('xianxia_defaults.json', null, 'giá trị mặc định')
export const saveDefaults = (o: DefaultsOverride) => writeUser('xianxia_defaults.json', o, 'giá trị mặc định')
export const resetDefaults = () => deleteUser('xianxia_defaults.json', 'giá trị mặc định')

/**
 * `base` is '' for this machine, or a remote ComfyUI origin such as the Colab tunnel URL.
 * `id`: our own prompt_id (a UUID), so the job can be tracked before the POST returns. `front`: run before the waiting jobs.
 */
export async function queuePrompt(prompt: Graph, params: Values, base = '', opts: { id?: string; front?: boolean } = {}): Promise<string> {
  const res = await fetch(`${base}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      prompt_id: opts.id,
      front: opts.front || undefined,
      client_id: clientId,
      extra_data: { extra_pnginfo: { app_params: params } },
    }),
  })
  // a proxy / tunnel error page is HTML, not JSON: show its text, not "Unexpected token <"
  if (!res.headers.get('content-type')?.includes('json')) throw new ComfyError(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const body = await res.json()
  if (!res.ok) {
    const nodeErrs = Object.entries(body.node_errors ?? {})
      .map(([id, e]) => `node ${id}: ${(e as { errors: { details: string }[] }).errors.map((x) => x.details).join('; ')}`)
      .join('\n')
    throw new ComfyError(`${body.error?.message ?? res.statusText}${nodeErrs ? `\n${nodeErrs}` : ''}`)
  }
  return body.prompt_id
}

/**
 * Cancel this job only, waiting or running (never whatever else runs on the server). false: the server had no
 * live job by that id (already finished, or lost in a restart).
 */
export async function cancelJob(id: string, base = '', running = false): Promise<boolean> {
  const res = await fetch(`${base}/api/jobs/${id}/cancel`, { method: 'POST' })
  if (res.ok) return (await res.json()).cancelled
  // servers before /api/jobs: interrupt by prompt_id (ignored by very old ones), or drop it from the queue
  const [path, body] = running ? ['interrupt', { prompt_id: id }] : ['queue', { delete: [id] }]
  await fetch(`${base}/${path}`, { method: 'POST', body: JSON.stringify(body) })
  return true
}

export type JobState = { status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'; images: string[]; error?: string }

/** Where a job stands on the server, for jobs whose websocket events were missed. null: the server does not know it (restarted). */
export async function jobState(id: string, base = ''): Promise<JobState | null> {
  const get = async (path: string) => {
    const res = await fetch(`${base}${path}`)
    if (!res.ok) throw new ComfyError(`HTTP ${res.status}`)
    return res.json()
  }
  // queue before history: a job finishing in between is then found in history, not lost
  const q: { queue_running: unknown[][]; queue_pending: unknown[][] } = await get('/queue')
  if (q.queue_running.some((x) => x[1] === id)) return { status: 'running', images: [] }
  if (q.queue_pending.some((x) => x[1] === id)) return { status: 'queued', images: [] }
  const h = (await get(`/history/${id}`))[id]
  if (!h) return null
  const msgs: [string, Record<string, string>][] = h.status?.messages ?? []
  if (h.status?.status_str !== 'success') {
    if (msgs.some(([m]) => m === 'execution_interrupted')) return { status: 'cancelled', images: [] }
    const err = msgs.find(([m]) => m === 'execution_error')?.[1]
    return { status: 'error', images: [], error: err ? `${err.node_type}: ${err.exception_message}` : 'Lỗi không rõ' }
  }
  const outs = (Object.values(h.outputs ?? {}) as { images?: ImageRef[] }[]).flatMap((o) => o.images ?? []).filter((i) => i.type === 'output')
  const images = base ? await Promise.all(outs.map((i) => pullOutput(base, i))) : outs
  return { status: 'done', images: images.map((i) => i.filename) }
}

/**
 * A job on this machine's queue that this tab did not queue (ComfyUI editor, scripts, another tab). ComfyUI sends a
 * job's events only to the client that queued it, so these are polled: /queue, plus /xianxia/progress for the step.
 */
export type OtherJob = {
  id: string
  running: boolean
  prompt: Graph
  params?: Values
  /** client (tab) that queued it */
  client?: string
  node?: string | null
  value?: number
  max?: number
}

/** Everything in ComfyUI's queue, running one first, with its step when the route answers. */
export async function queueJobs(): Promise<OtherJob[]> {
  const res = await fetch('/queue')
  if (!res.ok) throw new ComfyError(`HTTP ${res.status}`)
  const q: { queue_running: unknown[][]; queue_pending: unknown[][] } = await res.json()
  const item = (x: unknown[], running: boolean): OtherJob => {
    const extra = x[3] as { client_id?: string; extra_pnginfo?: { app_params?: Values } } | undefined
    return { id: String(x[1]), running, prompt: x[2] as Graph, params: extra?.extra_pnginfo?.app_params, client: extra?.client_id }
  }
  const jobs = [...q.queue_running.map((x) => item(x, true)), ...q.queue_pending.map((x) => item(x, false))]
  const run = jobs.find((j) => j.running)
  if (run) {
    // older server code without the route: no step, the job still shows
    const p = await fetch('/xianxia/progress')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
    if (p?.prompt_id === run.id) Object.assign(run, { node: p.node, value: p.value, max: p.max })
  }
  return jobs
}

/** GPU name if the remote ComfyUI answers within 3 s, else null. */
export async function probe(base: string): Promise<string | null> {
  try {
    const res = await fetch(`${base}/system_stats`, { signal: AbortSignal.timeout(3000) })
    if (!res.ok) return null
    const body = await res.json()
    return body.devices?.[0]?.name ?? 'ok'
  } catch {
    return null
  }
}

export type Settings = { colabUrl: string; useColab: boolean }
export const loadSettings = () => readUser<Settings>('xianxia_settings.json', { colabUrl: '', useColab: false }, 'cài đặt')
export const saveSettings = (s: Settings) => writeUser('xianxia_settings.json', s, 'cài đặt')

/** Copy a remote output into this machine's output/ so gallery, history and PNG params stay local. */
async function pullOutput(base: string, img: ImageRef): Promise<ImageRef> {
  const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder, type: img.type })
  const src = await fetch(`${base}/view?${q}`)
  if (!src.ok) throw new ComfyError(`Không tải được ảnh từ Colab (HTTP ${src.status})`)
  const form = new FormData()
  form.append('image', await src.blob(), img.filename)
  form.append('subfolder', img.subfolder)
  form.append('type', 'output')
  const res = await fetch('/upload/image', { method: 'POST', body: form })
  if (!res.ok) throw new ComfyError(`Không lưu được ảnh từ Colab (HTTP ${res.status})`)
  const body = await res.json()
  return { filename: body.name, subfolder: body.subfolder, type: 'output' }
}

/** Copy a local input image (e.g. a draft to finish) to a remote ComfyUI so its LoadImage finds it. */
export async function pushInput(base: string, path: string): Promise<void> {
  const i = path.lastIndexOf('/')
  const q = new URLSearchParams({ filename: path.slice(i + 1), subfolder: i < 0 ? '' : path.slice(0, i), type: 'input' })
  const src = await fetch(`/view?${q}`)
  if (!src.ok) throw new ComfyError(`Không đọc được ảnh ${path} (HTTP ${src.status})`)
  const form = new FormData()
  form.append('image', await src.blob(), path.slice(i + 1))
  form.append('subfolder', i < 0 ? '' : path.slice(0, i))
  form.append('type', 'input')
  form.append('overwrite', 'true')
  const res = await fetch(`${base}/upload/image`, { method: 'POST', body: form })
  if (!res.ok) throw new ComfyError(`Không gửi được ảnh lên máy GPU (HTTP ${res.status})`)
}

/** Delete app outputs (server route in ../../__init__.py); returns the names actually removed. */
export type ModelInfo = { name: string; arch: string; size?: number }
/** Files of a models folder with their family; before the server is restarted with /xianxia/models, names only. */
export async function listModels(folder = 'checkpoints'): Promise<ModelInfo[]> {
  const res = await fetch(`/xianxia/models?folder=${folder}`)
  if (res.ok) return res.json()
  const names: string[] = await (await fetch(`/models/${folder}`)).json()
  return names.map((name) => ({ name, arch: 'unknown' }))
}

/** Show an app image in Finder / Explorer / the file manager of the machine running ComfyUI. */
export async function revealOutput(file: string): Promise<void> {
  const res = await fetch('/xianxia/reveal', { method: 'POST', body: JSON.stringify({ file }) })
  if (!res.ok) throw new ComfyError(`Không mở được thư mục ảnh (HTTP ${res.status})`)
}

/** Show one of the app's editable files in Finder / Explorer: the shipped 18+ dictionary, or the copy edited in Settings. */
export async function revealConfig(config: 'adult_themes' | 'themes_user'): Promise<void> {
  const res = await fetch('/xianxia/reveal', { method: 'POST', body: JSON.stringify({ config }) })
  if (res.status === 400) throw new ComfyError('Khởi động lại ComfyUI để dùng nút này')
  if (!res.ok) throw new ComfyError(`Không mở được file (HTTP ${res.status})`)
}

/**
 * A Vietnamese (or mixed) description → English tags, written by a small LLM on the machine running ComfyUI: the scene
 * only (Tạo ảnh's box), or 'full', the whole image (Tạo bằng AI).
 */
export async function writeTags(text: string, mode: 'scene' | 'full' = 'scene'): Promise<string> {
  const res = await fetch('/xianxia/tags', { method: 'POST', body: JSON.stringify({ text, mode }) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.tags) throw new ComfyError(body.error ?? `Không viết được tag (HTTP ${res.status})`)
  return body.tags
}

export async function deleteOutputs(files: string[]): Promise<string[]> {
  const res = await fetch('/xianxia/delete', { method: 'POST', body: JSON.stringify({ files }) })
  if (!res.ok) throw new ComfyError(`Không xoá được ảnh (HTTP ${res.status})`)
  return (await res.json()).deleted
}

/** Params and file time (ms) of every app PNG, read from the PNGs by the server: covers images the history no longer holds. */
export type PngMeta = Record<string, { params: Values | null; at: number; bytes?: number }>
export async function listMeta(): Promise<PngMeta> {
  const res = await fetch('/xianxia/meta')
  if (!res.ok) throw new ComfyError(`Không đọc được metadata ảnh (HTTP ${res.status})`)
  return res.json()
}

export async function listOutputs(prefix: string): Promise<string[]> {
  const res = await fetch('/internal/files/output')
  const names: string[] = await res.json()
  return names.map((n) => n.replace(/ \[output\]$/, '')).filter((n) => n.startsWith(prefix) && n.endsWith('.png'))
}

/** thumb: output filename of a trial image wearing it */
export type Outfit = { name: string; prompt: string; attrs?: Record<string, string>; level?: number; thumb?: string }
export type Character = {
  name: string
  character: string
  seed: number
  /** input-relative path of the face reference, e.g. "xianxia/lam-nguyet.png" */
  portrait?: string
  /** builder selections that produced `character` */
  attrs?: Record<string, string>
  outfits: Outfit[]
}
export async function loadCharacters(): Promise<Character[]> {
  const list = await readUser<Character[]>('xianxia_characters.json', [], 'thư viện nhân vật')
  return list.map((c) => ({ ...c, outfits: c.outfits ?? [] }))
}
export const saveCharacters = (chars: Character[]) => writeUser('xianxia_characters.json', chars, 'thư viện nhân vật')

// Finished generations, so step grids (candidates, outfit trials, recent) survive a reload.
export type HistoryItem = { id: string; file: string; params: Values; at: number }
export const HISTORY_LIMIT = 500
export const loadHistory = () => readUser<HistoryItem[]>('xianxia_history.json', [], 'lịch sử tạo ảnh')
/** Ours over the stored list: items only there (another tab's) are kept, except files this tab removed; newest first. */
export function mergeHistory(ours: HistoryItem[], stored: HistoryItem[], removed: ReadonlySet<string>): HistoryItem[] {
  const ids = new Set(ours.map((i) => i.id))
  return [...ours, ...stored.filter((i) => !ids.has(i.id) && !removed.has(i.file))].sort((a, b) => b.at - a.at).slice(0, HISTORY_LIMIT)
}
/** Re-read before writing, so two open tabs do not wipe each other's images. */
export const saveHistory = async (items: HistoryItem[], removed: ReadonlySet<string> = new Set()) =>
  writeUser('xianxia_history.json', mergeHistory(items, await loadHistory(), removed), 'lịch sử tạo ảnh')

/** A reusable backdrop: scene builder picks + the prompt they compose, with a sample image. */
export type Scene = { name: string; prompt: string; attrs?: Record<string, string>; thumb?: string }
export const loadScenes = () => readUser<Scene[]>('xianxia_scenes.json', [], 'bối cảnh đã lưu')
export const saveScenes = (list: Scene[]) => writeUser('xianxia_scenes.json', list, 'bối cảnh đã lưu')

/** Output filenames starred in the library. */
export const loadFavorites = () => readUser<string[]>('xianxia_favorites.json', [], 'ảnh yêu thích')
export const saveFavorites = (list: string[]) => writeUser('xianxia_favorites.json', list, 'ảnh yêu thích')

/** Named full-form snapshots (Pro). */
export const loadPresets = () => readUser<Record<string, Values>>('xianxia_presets.json', {}, 'preset')
export const savePresets = (p: Record<string, Values>) => writeUser('xianxia_presets.json', p, 'preset')

/** Images brought in from outside the app (Ảnh ngoài tab): copies in input/xianxia/external/, newest first. */
export type ExternalImage = { path: string; name: string; at: number }
export const EXTERNAL = 'xianxia/external'
export const loadExternal = () => readUser<ExternalImage[]>('xianxia_external.json', [], 'ảnh ngoài')
export const saveExternal = (list: ExternalImage[]) => writeUser('xianxia_external.json', list, 'ảnh ngoài')

/** Input subfolder for throwaway job inputs (drafts, edit masks, upscale/vary copies); the server prunes it after 7 days. */
export const TMP = 'xianxia/tmp'

/** An image's bytes; throws on a missing file instead of returning the 404 page as an "image". */
export async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url)
  if (!res.ok) throw new ComfyError(`Không đọc được ảnh (HTTP ${res.status})`)
  return res.blob()
}

/** Copy an output image into an input subfolder so LoadImage can use it; returns the path LoadImage expects. */
export async function uploadToInput(outputFilename: string, name: string, subfolder = 'xianxia'): Promise<string> {
  return uploadBlob(await fetchBlob(viewUrl(outputFilename)), name, subfolder)
}

/** Upload a blob (e.g. an edit mask) into input/<subfolder>/: `xianxia` keeps it, TMP for one job; returns the path LoadImage expects. */
export async function uploadBlob(blob: Blob, name: string, subfolder = 'xianxia'): Promise<string> {
  const form = new FormData()
  form.append('image', blob, name)
  form.append('subfolder', subfolder)
  form.append('type', 'input')
  form.append('overwrite', 'true')
  const res = await fetch('/upload/image', { method: 'POST', body: form })
  if (!res.ok) throw new ComfyError(`Không lưu được ảnh vào input (HTTP ${res.status})`)
  const body = await res.json()
  return body.subfolder ? `${body.subfolder}/${body.name}` : body.name
}

/** Saved outfit/scene thumbnail: a copy in input/xianxia/ ("xianxia/…"), or an output file for ones saved before. */
export const thumbUrl = (t: string) => (t.includes('/') ? viewInputUrl(t) : viewUrl(t, true))

export const viewUrl = (filename: string, thumb = false) => `/view?filename=${encodeURIComponent(filename)}&type=output${thumb ? '&preview=webp;60' : ''}`

/** "xianxia/a.png" in the input folder; `full`: the original bytes, not the webp thumbnail */
export const viewInputUrl = (path: string, full = false) => {
  const i = path.lastIndexOf('/')
  const q =
    i < 0 ? `filename=${encodeURIComponent(path)}` : `filename=${encodeURIComponent(path.slice(i + 1))}&subfolder=${encodeURIComponent(path.slice(0, i))}`
  return `/view?${q}&type=input${full ? '' : '&preview=webp;60'}`
}

/** Read the app_params that SaveImage wrote into the PNG tEXt chunk. */
export async function readPngParams(filename: string): Promise<Values | null> {
  const buf = new DataView(await (await fetch(viewUrl(filename))).arrayBuffer())
  const dec = new TextDecoder('latin1')
  for (let pos = 8; pos + 8 <= buf.byteLength;) {
    const len = buf.getUint32(pos)
    const kind = dec.decode(new Uint8Array(buf.buffer, pos + 4, 4))
    if (kind === 'IEND') break
    if (kind === 'tEXt') {
      const data = new Uint8Array(buf.buffer, pos + 8, len)
      const sep = data.indexOf(0)
      if (dec.decode(data.subarray(0, sep)) === 'app_params') return JSON.parse(new TextDecoder().decode(data.subarray(sep + 1)))
    }
    pos += 12 + len
  }
  return null
}

/**
 * Open the websocket and forward normalized events; reconnects on close. Returns a closer.
 * With a remote `base`, output images are copied to this machine before their event (and the
 * following 'done') is forwarded, and `onDrop` fires each time the socket closes.
 * `onOpen` fires on every (re)connect: events sent while the socket was down are lost, so resync then.
 */
export function connect(onEvent: (e: ComfyEvent) => void, base = '', onDrop?: () => void, onOpen?: () => void): () => void {
  let ws: WebSocket
  let closed = false
  let lastPreview = ''
  let pending = Promise.resolve()
  // jobs whose image copy failed: their 'done' must not follow the error
  const failed = new Set<string>()
  const open = () => {
    const origin = base ? new URL(base) : location
    ws = new WebSocket(`${origin.protocol === 'https:' ? 'wss' : 'ws'}://${origin.host}/ws?clientId=${clientId}`)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => onOpen?.()
    ws.onmessage = (m) => {
      if (m.data instanceof ArrayBuffer) {
        const view = new DataView(m.data)
        const kind = view.getUint32(0)
        // 1: [event][image type][jpeg]   4: [event][meta len][meta json][image]
        const start = kind === 1 ? 8 : kind === 4 ? 8 + view.getUint32(4) : -1
        if (start < 0) return
        if (lastPreview) URL.revokeObjectURL(lastPreview)
        lastPreview = URL.createObjectURL(new Blob([m.data.slice(start)], { type: 'image/jpeg' }))
        onEvent({ type: 'preview', url: lastPreview })
        return
      }
      const { type, data } = JSON.parse(m.data)
      const promptId = data?.prompt_id
      switch (type) {
        case 'status':
          onEvent({ type: 'status', queueRemaining: data.status.exec_info.queue_remaining })
          break
        case 'execution_start':
          onEvent({ type: 'start', promptId })
          break
        case 'executing':
          onEvent({ type: 'node', promptId, node: data.node })
          break
        case 'progress':
          onEvent({ type: 'progress', promptId, node: data.node, value: data.value, max: data.max })
          break
        case 'executed':
          if (!data.output?.images) break
          if (!base) onEvent({ type: 'images', promptId, images: data.output.images })
          else {
            const outs = (data.output.images as ImageRef[]).filter((i) => i.type === 'output')
            pending = pending
              .then(() => Promise.all(outs.map((i) => pullOutput(base, i))))
              .then((images) => onEvent({ type: 'images', promptId, images }))
              .catch((e) => {
                failed.add(promptId)
                onEvent({ type: 'error', promptId, node: data.node, nodeType: 'Colab', message: String(e) })
              })
          }
          break
        case 'execution_success':
          // after any image copy still in flight, so a job is never 'done' without its file
          pending = pending.then(() => void (failed.has(promptId) || onEvent({ type: 'done', promptId })))
          break
        case 'execution_interrupted':
          onEvent({ type: 'interrupted', promptId })
          break
        case 'execution_error':
          onEvent({ type: 'error', promptId, node: data.node_id, nodeType: data.node_type, message: data.exception_message })
          break
      }
    }
    ws.onclose = () => {
      if (closed) return
      onDrop?.()
      setTimeout(open, 1500)
    }
  }
  open()
  return () => {
    closed = true
    ws.close()
  }
}
