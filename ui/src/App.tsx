import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Bot, Brush, Dices, Heart, ImageUp, Images, Maximize, PanelLeftClose, Shuffle, Settings2, Sparkles, UsersRound, Workflow } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Toaster } from '@/components/ui/sonner'
import { CharactersComposer } from '@/components/CharactersComposer'
import { useClashConfirm } from '@/components/ClashConfirm'
import { PreviewContext, TagEditContext, type Previews, type TagEdit } from '@/components/BuilderPanel'
import { ComfyPage } from '@/components/ComfyPage'
import { EditPage, type EditSource } from '@/components/EditPage'
import { randomVariation } from '@/components/FieldRenderer'
import { AiPage } from '@/components/AiPage'
import { RandomPage } from '@/components/RandomPage'
import { ExternalImages, SourceChoices, SourceInPanel, type ImageSource } from '@/components/SourcePicker'
import { ExternalDrop, ExternalGrid, type ExternalTool } from '@/components/ExternalPage'
import { UpscalePage, type UpscaleRequest } from '@/components/UpscalePage'
import { VaryPage, type VaryRequest } from '@/components/VaryPage'
import { ANY_MODEL, dictErrors, fixedForm, parseDict, randomForm } from '@/lib/random'
import { ok as okModel } from '@/components/ModelPanel'
import { promptsOf, tagSet } from '@/lib/prompt'
import type { EditRequest } from '@/components/EditPanel'
import { Gallery, type LibraryFilter } from '@/components/Gallery'
import { LiveBar, type Job } from '@/components/LiveBar'
import { ResultGrid, type GridSize } from '@/components/ResultGrid'
import { SettingsPage, type Layout } from '@/components/SettingsPage'
import { StudioComposer } from '@/components/StudioComposer'
import {
  cancelJob,
  ComfyError,
  connect,
  deleteOutputs,
  EXTERNAL,
  fetchBlob,
  jobState,
  listMeta,
  listModels,
  listOutputs,
  loadCharacters,
  loadFavorites,
  loadHistory,
  loadDefaults,
  loadExternal,
  loadTags,
  loadThemes,
  loadReveal,
  saveReveal,
  saveTags,
  loadSettings,
  clientId,
  queueJobs,
  probe,
  pushInput,
  queuePrompt,
  saveCharacters,
  saveExternal,
  saveFavorites,
  saveHistory,
  TMP,
  uploadBlob,
  uploadToInput,
  viewInputUrl,
  viewUrl,
  type Character,
  type ExternalImage,
  type PngMeta,
  type OtherJob,
  type ComfyEvent,
  type Settings,
} from '@/lib/comfy'
import {
  applyBuilder,
  applyStep,
  buildPrompt,
  AI,
  blankForm,
  NATURAL,
  builderState,
  compose,
  defaults,
  mergeStoredForm,
  withModelPrefs,
  type ModelPrefs,
  outsideParams,
  reuseForm,
  withDefaults,
  withTags,
  withoutCandid,
  stateFromRecord,
  inRunOrder,
  withCharacter,
  type AdultDict,
  type AppConfig,
  type DefaultsOverride,
  type TagsOverride,
  type SetValues,
  type StepId,
  type Values,
} from '@/lib/graph'
import { PREVIEW_PREFIX, previewFiles, previewKey, previewPrompt } from '@/lib/preview'
import { importWebPrompt, parseWebPrompt } from '@/lib/webprompt'
import { levelMaxOf, revealErrors, setMinorWords, type RevealTier } from '@/lib/reveal'

/** Hidden fields naming input images (draft to finish, image + mask to edit); a fresh generate clears them all. */
const INPUT_IMAGES = ['draft_image', 'edit_full', 'edit_image', 'edit_mask', 'up_image', 'var_image'] as const
const NO_INPUTS: Values = {
  draft_image: '',
  edit_full: '',
  edit_image: '',
  edit_mask: '',
  edit_prompt: '',
  up_image: '',
  var_image: '',
  aspect: 0,
}

// v3: outfit got its own box and the tiers became reveal levels on top of it
const FORM_KEY = 'xianxia.form.v3'
// presentation only
const UI_KEY = 'xianxia.ui'
type View = 'studio' | 'ai' | 'random' | 'characters' | 'edit' | 'upscale' | 'vary' | 'external' | 'library' | 'settings' | 'comfy'
type Ui = {
  view: View
  layout?: Layout
  charTab: 'face' | 'wardrobe'
  grid: GridSize
  random?: Values
  /** Tạo bằng AI's form: description, the AI-written tags, model and sampling settings */
  ai?: Values
  library?: LibraryFilter
}

function readUi(): Ui {
  const fallback: Ui = { view: 'studio', charTab: 'face', grid: 'm' }
  try {
    const ui: Ui = { ...fallback, ...JSON.parse(localStorage.getItem(UI_KEY) ?? '{}') }
    // Mô tả tự nhiên's slot is Tạo bằng AI now
    return (ui.view as string) === 'natural' ? { ...ui, view: 'ai' } : ui
  } catch {
    return fallback
  }
}

// defaults the stored form was saved against: a field still equal to its old default was never
// edited, so it follows app.json changes instead of pinning a stale value (e.g. the reveal tiers)
const DEFAULTS_KEY = 'xianxia.form.defaults'
// steps, CFG, sampler, scheduler last used with each checkpoint (lib/graph.ts withModelPrefs); mirrored to userdata like every xianxia.* key
const MODEL_PREFS_KEY = 'xianxia.model.prefs'

function readModelPrefs(): ModelPrefs {
  try {
    return JSON.parse(localStorage.getItem(MODEL_PREFS_KEY) ?? '{}')
  } catch {
    return {} // unreadable: start over
  }
}

function restoreForm(cfg: AppConfig): Values {
  const fresh = defaults(cfg)
  let v: Values
  try {
    const stored: Values = JSON.parse(localStorage.getItem(FORM_KEY) ?? '{}')
    const prev: Values | null = JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? 'null')
    // forms reused from a random image before reuse cleaned them carry its hidden candid settings
    v = reconcileBuilders(cfg, withoutCandid(cfg, mergeStoredForm(cfg, stored, prev)))
    // both, or the next load diffs this merged form against defaults it was not saved with
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(fresh))
    localStorage.setItem(FORM_KEY, JSON.stringify(v))
  } catch {
    return fresh
  }
  return v
}

/** An image tab's source: one whose params say it came from outside the app is treated as such (params null). */
// a Z-Image (Mô tả tự nhiên) image has no SDXL prompt: the image tools treat it like one from outside
const inside = <T extends ImageSource | null>(s: T): T => (s?.params?.outside || s?.params?.step === NATURAL ? ({ ...s, params: null } as T) : s)

/** Seconds per random image by mode (measured on the M1 Pro, REVIEW.md section 5), for the batch estimate. */
// Ngẫu nhiên tab ETA per image, measured on the M1 Pro with --use-pytorch-cross-attention and the random hires ×1.3
// (2026-12-21); max is an estimate (old 8 min scaled by the same gains)
const MODE_SECONDS: Record<string, number> = { fast: 60, hq: 110, max: 330 }

// a builder whose prompt text no longer matches its picks: with picks saved, the text is rebuilt from them (an option's
// tags were edited in app.json or in the app); with none (form saved before builders existed) the text becomes free
// text instead of being lost on the first pick
function reconcileBuilders(cfg: AppConfig, values: Values): Values {
  let v = values
  for (const [b, bd] of Object.entries(cfg.builders)) {
    const stored = String(v[bd.target] ?? '')
    const st = builderState(cfg.builders, b, v)
    if (compose(bd, st) !== stored) v = applyBuilder(cfg.builders, b, v, Object.keys(st).length ? st : stateFromRecord(bd, undefined, stored))
  }
  return v
}

export default function App() {
  // app.json as shipped, and the reveal tiers edited in Settings (null: app.json's own)
  const [base, setBase] = useState<AppConfig | null>(null)
  const [tiers, setTiers] = useState<RevealTier[] | null>(null)
  const [overrides, setOverrides] = useState<DefaultsOverride | null>(null)
  // option tags / base text of the builders edited in the app (null: app.json's own)
  const [tags, setTags] = useState<TagsOverride | null>(null)
  // 18+ dictionary edited in Settings (null: config/adult_themes.json's own)
  const [dict, setDict] = useState<AdultDict | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    const json = (name: string) => fetch(`/xianxia/${name}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${name}: HTTP ${r.status}`))))
    const app = json('app.json')
    // required: without the minor word list the app does not start (setMinorWords throws on a broken file)
    const minor = json('minor_words.json').then(setMinorWords)
    const edited = loadReveal().catch(() => null)
    const defs = loadDefaults().catch(() => null)
    const tagsEdited = loadTags().catch(() => null)
    const themesEdited = loadThemes().catch(() => null)
    // the 18+ dictionary: a missing or broken file only turns the themes off
    const themesFile = json('adult_themes.json')
      .then(parseDict)
      .catch((e: Error) => (toast.warning(`Không nạp được từ điển chủ đề 18+. ${e.message}`), null))
    Promise.all([app, edited, defs, tagsEdited, minor, themesEdited, themesFile])
      .then(([c, r, d, t, , th, file]: [AppConfig, Awaited<typeof edited>, DefaultsOverride | null, TagsOverride | null, void, Awaited<typeof themesEdited>, AdultDict | null]) => {
        setBase({ ...c, adult_themes: file?.themes ?? [], adult_parts: file?.parts })
        setOverrides(d)
        setTags(t)
        // an edited list that no longer passes (e.g. a word added to the minor list since) is set aside
        // (an edit saved before Tự ghép existed has no parts: the file's own are kept)
        const stored = th && { themes: th.themes ?? [], parts: th.parts ?? file?.parts ?? { state: [], place: [], pose: [], detail: [] } }
        if (stored && !dictErrors(stored).length) setDict(stored)
        else if (th) toast.warning('Chủ đề 18+ đã sửa không còn hợp lệ, đang dùng mặc định. Mở Cài đặt để sửa lại.')
        // an edited list that no longer fits app.json (e.g. the scale got shorter) is set aside, not fatal
        if (r && !revealErrors(r.tiers, levelMaxOf(c)).length) setTiers(r.tiers)
        else if (r) toast.warning('Bậc độ gợi cảm đã sửa không còn hợp lệ, đang dùng mặc định. Mở Cài đặt để sửa lại.')
      })
      .catch((e) => setLoadError(String(e)))
  }, [])
  const cfg = useMemo(
    () =>
      base &&
      withDefaults(withTags({ ...base, ...(tiers ? { reveal: { ...base.reveal, tiers } } : {}), ...(dict ? { adult_themes: dict.themes, adult_parts: dict.parts } : {}) }, tags), overrides),
    [base, tiers, overrides, tags, dict],
  )

  if (loadError) return <p className="text-destructive p-8">Không đọc được cấu hình. {loadError}</p>
  if (!cfg || !base) return null
  return (
    <Studio
      cfg={cfg}
      reveal={{
        defaultTiers: base.reveal.tiers,
        edited: tiers !== null,
        onTiers: setTiers,
      }}
      defaults={{ base, edited: overrides !== null, onDefaults: setOverrides }}
      tags={{ defaults: base.builders, override: tags, onTags: setTags }}
      themes={{
        defaults: { themes: base.adult_themes ?? [], parts: base.adult_parts ?? { state: [], place: [], pose: [], detail: [] } },
        edited: dict !== null,
        onSave: setDict,
      }}
    />
  )
}

type RevealProps = {
  defaultTiers: RevealTier[]
  edited: boolean
  onTiers: (t: RevealTier[] | null) => void
}
type DefaultsProps = {
  base: AppConfig
  edited: boolean
  onDefaults: (o: DefaultsOverride | null) => void
}

type ThemesProps = {
  defaults: AdultDict
  edited: boolean
  onSave: (d: AdultDict | null) => void
}

type TagsProps = {
  defaults: AppConfig['builders']
  override: TagsOverride | null
  onTags: (t: TagsOverride) => void
}

function Studio({
  cfg,
  reveal,
  defaults: defaultsEdit,
  tags,
  themes,
}: {
  cfg: AppConfig
  reveal: RevealProps
  defaults: DefaultsProps
  tags: TagsProps
  themes: ThemesProps
}) {
  // a reveal tier's tags edited from a page's Độ hở menu: saved like the Settings editor saves the whole list
  const editTier = async (i: number, tags: string) => {
    const tiers = cfg.reveal.tiers.map((t, j) => (j === i ? { ...t, tags } : t))
    await saveReveal({ tiers })
    reveal.onTiers(tiers)
  }
  const [values, setValuesRaw] = useState(() => restoreForm(cfg))
  const [jobs, setJobs] = useState<Job[]>([])
  const [preview, setPreview] = useState<string | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [pngMeta, setPngMeta] = useState<PngMeta>({})
  // when the current `files` listing was requested: a done job older than that whose file is missing was deleted outside the app
  const [filesAt, setFilesAt] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [chars, setChars] = useState<Character[]>([])
  const [ui, setUiRaw] = useState(readUi)
  const setUi = (p: Partial<Ui>) =>
    setUiRaw((u) => {
      const next = { ...u, ...p }
      try {
        localStorage.setItem(UI_KEY, JSON.stringify(next))
      } catch {
        /* not remembered */
      }
      return next
    })
  const { view } = ui
  const layout: Layout = ui.layout ?? 'pro'
  // the Pro theme's tokens hang off <html class="pro"> (index.css), so portals (dialogs, popovers) get them too
  useEffect(() => void document.documentElement.classList.toggle('pro', layout === 'pro'), [layout])
  // the ComfyUI editor is heavy: mount it on first visit, then keep it so edits there survive tab switches
  const [comfySeen, setComfySeen] = useState(ui.view === 'comfy')
  const setView = (v: View) => {
    setUi({ view: v })
    if (v === 'comfy') setComfySeen(true)
    // images queued from the ComfyUI editor send no events here
    if (v === 'library') void refreshGallery()
  }
  const [settings, setSettings] = useState<Settings>({
    colabUrl: '',
    useColab: false,
  })
  const colab = settings.useColab ? settings.colabUrl : ''
  const jobsRef = useRef<Job[]>([])
  jobsRef.current = jobs
  const [picked, setPicked] = useState<{
    file: string
    seed: number
    params: Values
  } | null>(null)
  useEffect(() => {
    loadSettings()
      .then(setSettings)
      .catch((e) => toast.error((e as Error).message))
  }, [])

  useEffect(() => {
    loadCharacters()
      .then(setChars)
      .catch((e) => toast.error((e as Error).message))
  }, [])

  // finished jobs persist to user/default/xianxia_history.json so step grids survive a reload
  const [historyLoaded, setHistoryLoaded] = useState(false)
  useEffect(() => {
    loadHistory()
      .then((items) => {
        setJobs((js) => [
          ...js,
          ...items
            .filter((h) => !js.some((j) => j.id === h.id))
            .map((h): Job => ({
              id: h.id,
              params: h.params,
              stageNodes: [],
              status: 'done',
              images: [h.file],
              endedAt: h.at,
            })),
        ])
        // only after a successful read: saving on a failed read would overwrite the file with this session alone
        setHistoryLoaded(true)
      })
      .catch((e) => toast.error(`${(e as Error).message}. Ảnh mới trong phiên này sẽ không được ghi vào lịch sử.`))
  }, [])
  const doneJobs = jobs.filter((j) => j.status === 'done' && j.images[0])
  const doneKey = doneJobs.map((j) => j.id).join()
  // files deleted in this tab, so the merge with the stored history (another tab's items) does not bring them back
  const removed = useRef(new Set<string>())
  // bumped when params change without the done set changing (character renamed)
  const [historyRev, setHistoryRev] = useState(0)
  const clashAsk = useClashConfirm(cfg)
  useEffect(() => {
    if (!historyLoaded) return
    saveHistory(
      doneJobs.map((j) => ({
        id: j.id,
        file: j.images[0],
        params: j.params,
        at: j.endedAt ?? Date.now(),
      })),
      removed.current,
    ).catch((e) => toast.error((e as Error).message))
    // doneKey + historyRev capture exactly when the persisted set changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLoaded, doneKey, historyRev])

  const [favorites, setFavorites] = useState<string[]>([])
  useEffect(() => {
    loadFavorites()
      .then(setFavorites)
      .catch((e) => toast.error((e as Error).message))
  }, [])
  /** star (on) or unstar several images at once; newest stars first */
  const favoriteMany = (fs: string[], on: boolean) => {
    const next = on ? [...fs.filter((f) => !favorites.includes(f)), ...favorites] : favorites.filter((x) => !fs.includes(x))
    setFavorites(next)
    saveFavorites(next).catch((e) => toast.error((e as Error).message))
  }
  const toggleFavorite = (f: string) => favoriteMany([f], !favorites.includes(f))

  // params and finish time per output file, so the library can filter by step / character, group by day and offer "finish"
  const meta: Record<string, Values> = {}
  const times: Record<string, number> = {}
  for (const j of jobs)
    for (const f of j.images) {
      meta[f] ??= j.params
      if (j.endedAt) times[f] ??= j.endedAt
    }
  // images the history no longer holds (or copied in from another machine): what their PNG says
  for (const [f, m] of Object.entries(pngMeta)) {
    if (m.params) meta[f] ??= m.params
    times[f] ??= m.at
  }

  const deleteImages = async (fs: string[]) => {
    try {
      const gone = await deleteOutputs(fs)
      // drop them from history too (the persist effect rewrites the file), and from favorites
      for (const f of gone) removed.current.add(f)
      setJobs((js) => js.filter((j) => !j.images.some((f) => gone.includes(f))))
      if (gone.some((f) => favorites.includes(f))) favoriteMany(gone, false)
      setFiles((all) => all.filter((x) => !gone.includes(x)))
      setPicked((p) => (p && gone.includes(p.file) ? null : p))
      toast.success(gone.length > 1 ? `Đã xoá ${gone.length} ảnh` : 'Đã xoá ảnh')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const deleteImage = (f: string) => deleteImages([f])

  const renameInHistory = (from: string, to: string) => {
    setJobs((js) => js.map((j) => (j.params.characterName === from ? { ...j, params: { ...j.params, characterName: to } } : j)))
    setHistoryRev((r) => r + 1)
  }

  const saveChars = async (next: Character[], msg: string) => {
    try {
      await saveCharacters(next)
      setChars(next)
      toast.success(msg)
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    }
  }

  // an updater applies to the form as it is then, not as it was before an await (typing meanwhile is kept)
  const setValues: SetValues = (v) =>
    setValuesRaw((prev) => {
      const prefs = readModelPrefs()
      const [next, nextPrefs] = withModelPrefs(prev, typeof v === 'function' ? v(prev) : v, prefs, cfg.model_presets)
      try {
        if (nextPrefs !== prefs) localStorage.setItem(MODEL_PREFS_KEY, JSON.stringify(nextPrefs))
        localStorage.setItem(FORM_KEY, JSON.stringify(next))
      } catch {
        /* private mode: form just won't be remembered */
      }
      return next
    })

  // defaults edited in Settings reach the open form, except in boxes the user changed themselves
  const prevCfg = useRef(cfg)
  useEffect(() => {
    const prev = prevCfg.current
    prevCfg.current = cfg
    if (prev === cfg) return
    setValues(reconcileBuilders(cfg, mergeStoredForm(cfg, values, defaults(prev))))
    try {
      localStorage.setItem(DEFAULTS_KEY, JSON.stringify(defaults(cfg)))
    } catch {
      /* not remembered */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg])

  const refreshGallery = useCallback(() => {
    const at = Date.now()
    return Promise.all([listOutputs(cfg.output_prefix), listMeta().catch(() => ({}))])
      .then(([fs, m]) => {
        setFiles(fs)
        setPngMeta(m)
        setFilesAt(at)
      })
      .catch(() => toast.error('Không tải được thư viện ảnh'))
  }, [cfg.output_prefix])
  useEffect(() => {
    refreshGallery()
  }, [refreshGallery])

  const onEvent = useCallback(
    (e: ComfyEvent) => {
      const patch = (id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)))
      switch (e.type) {
        case 'preview':
          return setPreview(e.url)
        case 'start':
          setPreview(null)
          return patch(e.promptId, {
            status: 'running',
            startedAt: Date.now(),
          })
        case 'node':
          return patch(e.promptId, { node: e.node, value: 0, max: 0 })
        case 'progress':
          return patch(e.promptId, {
            node: e.node,
            value: e.value,
            max: e.max,
          })
        case 'images':
          return setJobs((js) =>
            js.map((j) =>
              j.id === e.promptId
                ? {
                    ...j,
                    images: [...j.images, ...e.images.filter((i) => i.type === 'output').map((i) => i.filename)],
                  }
                : j,
            ),
          )
        case 'done':
          patch(e.promptId, { status: 'done', endedAt: Date.now() })
          toast.success('Xong một ảnh')
          // jobs take minutes: tell the user even when this tab is in the background
          if (document.hidden && 'Notification' in window && Notification.permission === 'granted')
            new Notification(cfg.title, {
              body: 'Xong một ảnh',
              icon: '/favicon.ico',
            })
          return void refreshGallery()
        case 'interrupted':
          return patch(e.promptId, { status: 'cancelled' })
        case 'error':
          toast.error(`Lỗi ở node ${e.node} (${e.nodeType})`, {
            description: e.message,
          })
          return patch(e.promptId, {
            status: 'error',
            error: `${e.nodeType}: ${e.message}`,
          })
      }
    },
    [refreshGallery, cfg.title],
  )
  // ids being POSTed: listed before the server knows them, so a resync meanwhile must not call them lost
  const posting = useRef(new Set<string>())
  // events sent while the socket was down (or before a ComfyUI restart) are lost: ask the server where each open job stands
  const resync = useCallback(
    async (base: string, only?: Job[]) => {
      const open = (only ?? jobsRef.current).filter(
        (j) => (j.base ?? '') === base && (j.status === 'queued' || j.status === 'running') && !posting.current.has(j.id),
      )
      let finished = false
      for (const j of open) {
        try {
          const st = await jobState(j.id, base)
          const p: Partial<Job> = st
            ? {
                status: st.status,
                error: st.error,
                ...(st.status === 'done' && {
                  images: st.images,
                  endedAt: Date.now(),
                }),
              }
            : {
                status: 'error',
                error: 'ComfyUI không còn job này (đã khởi động lại?)',
              }
          finished ||= st?.status === 'done'
          if (st?.status !== j.status) setJobs((js) => js.map((x) => (x.id === j.id ? { ...x, ...p } : x)))
        } catch {
          /* server unreachable: the next reconnect tries again */
        }
      }
      if (finished) void refreshGallery()
    },
    [refreshGallery],
  )
  useEffect(() => connect(onEvent, '', undefined, () => void resync('')), [onEvent, resync])

  // jobs on this machine queued elsewhere (ComfyUI editor, scripts, another tab) send no events here: poll the queue
  const [others, setOthers] = useState<OtherJob[]>([])
  // when each one was first seen running, for its timer
  const otherStart = useRef(new Map<string, number>())
  useEffect(() => {
    let last = new Set<string>()
    const poll = () =>
      queueJobs()
        .then((all) => {
          // a job the app queued (it carries app_params) is the app's, whichever tab sent it: after a reload this tab
          // takes it back. Only the sending tab's socket gets its events; for the others the poll is the progress.
          const mine = all.filter((j) => j.params)
          if (mine.length)
            setJobs((old) => {
              const add = mine
                .filter((j) => !old.some((x) => x.id === j.id))
                .map(
                  (j): Job => ({
                    id: j.id,
                    params: j.params!,
                    stageNodes: inRunOrder(j.prompt, Object.keys(cfg.stages).filter((n) => n in j.prompt)),
                    status: j.running ? 'running' : 'queued',
                    images: [],
                    ...(j.running && { startedAt: Date.now() }),
                  }),
                )
              // running for another tab: no events here, so the polled step is all this tab learns
              const step = mine.find((j) => j.running && j.client !== clientId && old.some((x) => x.id === j.id))
              if (!add.length && !step) return old
              const next = step
                ? old.map((x) =>
                    x.id === step.id ? { ...x, status: 'running' as const, startedAt: x.startedAt ?? Date.now(), node: step.node ?? x.node, value: step.value, max: step.max } : x,
                  )
                : old
              return [...add, ...next]
            })
          // ours, open, no longer queued and not being posted: finished or dropped without an event reaching this tab
          const gone = jobsRef.current.filter(
            (j) => !j.base && (j.status === 'queued' || j.status === 'running') && !posting.current.has(j.id) && !all.some((q) => q.id === j.id),
          )
          if (gone.length) void resync('', gone)
          const js = all.filter((j) => !j.params && !posting.current.has(j.id) && !jobsRef.current.some((x) => x.id === j.id && !x.base))
          const now = new Set(js.map((j) => j.id))
          // one finished: its image may be in the library now
          if ([...last].some((id) => !now.has(id))) void refreshGallery()
          last = now
          for (const j of js) if (j.running && !otherStart.current.has(j.id)) otherStart.current.set(j.id, Date.now())
          for (const id of otherStart.current.keys()) if (!now.has(id)) otherStart.current.delete(id)
          setOthers((old) => (old.length || js.length ? js : old))
        })
        .catch(() => {
          /* server down: the next poll tries again */
        })
    poll()
    const t = setInterval(poll, 2000)
    return () => clearInterval(t)
  }, [refreshGallery, cfg.stages, resync])

  // images already copied to a remote GPU this session ("base|path")
  const pushed = useRef(new Set<string>())

  // Colab socket dropped: if the runtime is really gone (quota hit, disconnected), rerun its unfinished jobs here.
  // ponytail: a job Colab was running when a short tunnel blip fooled probe() could run twice; harmless, just wasted GPU.
  useEffect(() => {
    if (!colab) return
    let busy = false
    const onDrop = async () => {
      // a restarted runtime behind the same URL has none of the files pushed before
      pushed.current.clear()
      // set before the probe (up to 3 s): the socket retries every 1.5 s and would rerun the same jobs again
      if (busy) return
      busy = true
      try {
        const stranded = jobsRef.current.filter((j) => j.base === colab && (j.status === 'queued' || j.status === 'running'))
        if (!stranded.length || (await probe(colab))) return
        toast.warning(`Mất kết nối Colab, chạy lại ${stranded.length} ảnh trên máy`)
        for (const j of stranded) {
          const id = crypto.randomUUID()
          setJobs((js) => js.map((x) => (x.id === j.id ? { ...x, id, base: undefined, status: 'queued', node: null } : x)))
          posting.current.add(id)
          try {
            await queuePrompt(buildPrompt(cfg, j.params), j.params, '', { id })
          } catch (err) {
            setJobs((js) => js.map((x) => (x.id === id ? { ...x, status: 'error', error: String(err) } : x)))
          } finally {
            posting.current.delete(id)
          }
        }
      } finally {
        busy = false
      }
    }
    return connect(onEvent, colab, onDrop, () => void resync(colab))
  }, [colab, onEvent, cfg, resync])

  /** Queue fully-resolved params (step rules already applied). `front`: interactive jobs skip ahead of waiting batches. */
  const enqueue = async (batch: Values[], front = false) => {
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    // Colab first when enabled and alive, otherwise this machine
    const base = colab && (await probe(colab)) ? colab : ''
    if (colab && !base) toast.info('Colab không phản hồi, chạy trên máy')
    for (const params of batch) {
      const prompt = buildPrompt(cfg, params)
      try {
        for (const k of INPUT_IMAGES) {
          const path = String(params[k] ?? '')
          if (base && path && !pushed.current.has(`${base}|${path}`)) {
            await pushInput(base, path)
            pushed.current.add(`${base}|${path}`)
          }
        }
        // listed before the POST: its first events can arrive before the POST returns (empty queue, all cached)
        const id = crypto.randomUUID()
        const stageNodes = inRunOrder(
          prompt,
          Object.keys(cfg.stages).filter((n) => n in prompt),
        )
        setJobs((js) => [
          {
            id,
            params,
            stageNodes,
            status: 'queued',
            images: [],
            base: base || undefined,
          },
          ...js,
        ])
        posting.current.add(id)
        try {
          await queuePrompt(prompt, params, base, { id, front })
        } catch (err) {
          setJobs((js) => js.filter((j) => j.id !== id))
          throw err
        } finally {
          posting.current.delete(id)
        }
      } catch (err) {
        toast.error('ComfyUI từ chối job', {
          description: err instanceof ComfyError ? err.message : String(err),
        })
        return
      }
    }
    if (batch.length > 1) toast.info(`Đã xếp ${batch.length} ảnh vào hàng đợi`)
  }

  // a fresh generate never starts from a draft, even when the form was reused from a finished image.
  // With a saved character picked, its face (seed + description) is re-applied: picking another candidate
  // meanwhile changed the seed under the name shown. Nhân vật > Gương mặt makes new faces, so not there.
  const toSend = (raw: Values) => {
    const c = step !== 'character' && chars.find((x) => x.name === raw.characterName)
    const v = c ? { ...withCharacter(cfg, raw, c), variation: raw.variation } : raw
    return applyStep(cfg, { ...v, ...NO_INPUTS }, step)
  }
  const generate = (batch: Values[]) => enqueue(batch.map(toSend))

  // hires + face fix straight on the draft's pixels, so the base pass is not paid twice. An edited image keeps
  // its edit text in the prompt (else the hires pass paints the edit back out) and its own aspect.
  const finishParams = async (params: Values, file: string): Promise<Values> => ({
    ...params,
    ...NO_INPUTS,
    scene: [params.scene, params.edit_prompt].filter(Boolean).join(', '),
    aspect: params.aspect ?? 0,
    'toggle.hires': true,
    'toggle.face': true,
    draft_image: await uploadToInput(file, `draft_${file}`, TMP),
  })
  const finish = async (params: Values, file: string) => {
    try {
      await enqueue([await finishParams(params, file)], true)
      toast.info('Đang hoàn thiện ảnh nháp (hires + sửa mặt)')
    } catch (err) {
      toast.error('Không hoàn thiện được ảnh', { description: String(err) })
    }
  }

  // inpaint the painted area: the crop around it is painted at ~1 MP and pasted back, the rest keeps its pixels
  // every setter goes through inside(): an image flagged outside the app stays params-null in every tab
  const [editSrc, setEditSrcRaw] = useState<EditSource | null>(null)
  const [upSrc, setUpSrcRaw] = useState<ImageSource | null>(null)
  const [varSrc, setVarSrcRaw] = useState<ImageSource | null>(null)
  const setEditSrc = (s: EditSource | null) => setEditSrcRaw(inside(s))
  const setUpSrc = (s: ImageSource | null) => setUpSrcRaw(inside(s))
  const setVarSrc = (s: ImageSource | null) => setVarSrcRaw(inside(s))
  /** open an image in the Sửa ảnh / Phóng to / Biến thể tab */
  const openIn = (tab: 'edit' | 'upscale' | 'vary', params: Values | null, file: string) => {
    const src = { src: viewUrl(file), params, name: file }
    ;({ edit: setEditSrc, upscale: setUpSrc, vary: setVarSrc })[tab](src)
    setOpen(null)
    setView(tab)
  }
  // ---- Ảnh ngoài: pictures brought in from this computer, kept in input/xianxia/external/ for the image tools
  const [external, setExternal] = useState<ExternalImage[]>([])
  useEffect(() => {
    loadExternal()
      .then(setExternal)
      .catch((e) => toast.error((e as Error).message))
  }, [])
  const storeExternal = (change: (list: ExternalImage[]) => ExternalImage[]) =>
    setExternal((prev) => {
      const next = change(prev)
      saveExternal(next).catch((e) => toast.error((e as Error).message))
      return next
    })
  const addExternal = async (fs: File[]) => {
    try {
      const stamp = Date.now()
      const added: ExternalImage[] = []
      for (const [i, f] of fs.entries()) {
        const safe = f.name.replace(/[^\w.-]+/g, '_').slice(-80)
        added.push({ path: await uploadBlob(f, `${stamp}_${i}_${safe}`, EXTERNAL), name: f.name, at: stamp })
      }
      storeExternal((list) => [...added, ...list])
      toast.success(added.length > 1 ? `Đã thêm ${added.length} ảnh` : 'Đã thêm ảnh')
    } catch (err) {
      toast.error('Không thêm được ảnh', { description: String(err) })
    }
  }
  // the file stays in input/xianxia/external/; only the list forgets it
  const removeExternal = (x: ExternalImage) => storeExternal((list) => list.filter((y) => y.path !== x.path))
  const openExternal = (tool: ExternalTool, x: ExternalImage) => {
    ;({ edit: setEditSrc, upscale: setUpSrc, vary: setVarSrc })[tool]({ src: viewInputUrl(x.path, true), params: null, name: x.name })
    setView(tool)
  }

  /** the source image's bytes in input/xianxia/tmp/, for LoadImage */
  const toInput = async (s: ImageSource, name: string) => uploadBlob(await fetchBlob(s.src), name, TMP)

  // ESRGAN to the target size, optional tiled redraw, optional face fix; the source keeps its own model/prompt
  const upscale = async (r: UpscaleRequest) => {
    if (!upSrc) return
    try {
      const up_image = await toInput(upSrc, `up_${Date.now()}.png`)
      await enqueue(
        [
          {
            ...(upSrc.params ?? outsideParams(cfg)),
            ...NO_INPUTS,
            step: 'upscale',
            up_image,
            up_model: r.model,
            up_w: r.w,
            up_h: r.h,
            up_redraw: r.redraw,
            up_ctx: !!upSrc.params,
            aspect: r.w / r.h,
            'toggle.face': r.face,
            'toggle.hires': true, // a finished image, not a draft to finish
          },
        ],
        true,
      )
      toast.info(`Đang phóng to lên ${r.w}×${r.h}`)
    } catch (err) {
      toast.error('Không phóng to được ảnh', { description: String(err) })
    }
  }

  // new images from the source's pixels: its own prompt (+ extra) or, for outside images, the typed description
  const vary = async (r: VaryRequest) => {
    if (!varSrc) return
    const p = varSrc.params
    const base: Values = p ? { ...p, scene: [p.scene, r.prompt].filter(Boolean).join(', ') } : { ...outsideParams(cfg), scene: r.prompt }
    const toggles = Object.fromEntries(Object.entries(cfg.modes.find((m) => m.id === r.mode)?.toggles ?? {}).map(([t, on]) => [`toggle.${t}`, on]))
    try {
      const var_image = await toInput(varSrc, `var_${Date.now()}.png`)
      await enqueue(
        Array.from({ length: r.count }, () => ({
          ...base,
          ...NO_INPUTS,
          ...toggles,
          step: 'vary',
          var_image,
          var_w: r.w,
          var_h: r.h,
          var_strength: r.strength,
          aspect: r.w / r.h,
          variation: randomVariation(), // the face seed stays, only the base pass differs
        })),
        true,
      )
    } catch (err) {
      toast.error('Không tạo được biến thể', { description: String(err) })
    }
  }
  const edit = async (r: EditRequest) => {
    const base = editSrc?.params ?? outsideParams(cfg)
    // the image's own prompt only fits a crop that is the whole image: on a close-up crop it paints the
    // character/outfit into the spot (a lotus became sheer fabric). Else, and for outside images: edit text + style tags.
    const ctx = !!editSrc?.params && r.whole
    try {
      const stamp = Date.now()
      const [edit_full, edit_image, edit_mask] = await Promise.all([
        uploadBlob(r.full, `edit_${stamp}_full.png`, TMP),
        uploadBlob(r.crop, `edit_${stamp}_crop.png`, TMP),
        uploadBlob(r.mask, `edit_${stamp}_mask.png`, TMP),
      ])
      await enqueue(
        [
          {
            ...base,
            ...NO_INPUTS,
            step: 'edit',
            'toggle.edit_ctx': ctx,
            edit_full,
            edit_image,
            edit_mask,
            edit_x: r.x,
            edit_y: r.y,
            edit_cw: r.cw,
            edit_ch: r.ch,
            edit_w: r.w,
            edit_h: r.h,
            aspect: r.aspect,
            edit_prompt: r.prompt ? `(${r.prompt}:1.3)` : '',
            edit_denoise: r.strength,
            variation: stamp % 1_000_000, // each retry paints something different
          },
        ],
        true,
      )
      toast.info(`Đang sửa vùng tô (vẽ ở ${r.w}×${r.h})`)
    } catch (err) {
      toast.error('Không sửa được ảnh', { description: String(err) })
    }
  }

  // by id only: a global interrupt would stop whatever runs on :8188, another session's job included
  const cancel = async (job: Job) => {
    try {
      const live = await cancelJob(job.id, job.base, job.status === 'running')
      // a running job reports 'interrupted' itself; one the server no longer has means our status is stale
      if (job.status === 'queued') setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, status: 'cancelled' } : j)))
      else if (!live) void resync(job.base ?? '', [job])
    } catch (err) {
      toast.error('Không huỷ được', { description: String(err) })
    }
  }

  const current = chars.find((c) => c.name === values.characterName)
  // which generation rules apply: Tạo ảnh composes scenes, Nhân vật makes faces / outfit trials
  const step: StepId = view !== 'characters' ? 'scene' : ui.charTab === 'wardrobe' && current ? 'wardrobe' : 'character'
  const queue = jobs.filter((j) => j.status === 'queued' || j.status === 'running').length
  const have = new Set(files)
  // cancelled jobs, and finished ones whose file was deleted outside the app since
  const shown = (j: Job) => j.status !== 'cancelled' && !(j.status === 'done' && j.images[0] && (j.endedAt ?? 0) < filesAt && !have.has(j.images[0]))
  const favs = favorites.filter((f) => have.has(f))
  const candidates = jobs.filter((j) => j.params.step === 'character' && shown(j))
  const trials = jobs.filter((j) => j.params.step === 'wardrobe' && j.params.characterName === values.characterName && shown(j))
  const scenes = jobs.filter((j) => j.params.step === 'scene' && shown(j))
  const edits = jobs.filter((j) => j.params.step === 'edit' && shown(j))
  const randoms = jobs.filter((j) => j.params.step === 'random' && shown(j))
  const upscales = jobs.filter((j) => j.params.step === 'upscale' && shown(j))
  const variations = jobs.filter((j) => j.params.step === 'vary' && shown(j))
  const ais = jobs.filter((j) => j.params.step === AI && shown(j))
  // starts from Tạo ảnh's model and sampling settings, emptied of character, outfit and scene
  const aiVals: Values = ui.ai ?? { ...blankForm(cfg, values), count: 1 }
  // the Ngẫu nhiên tab keeps its own reveal settings + count, starting from the studio's
  const randomVals: Values = ui.random ?? {
    level: values.level,
    reveal_gain: values.reveal_gain,
    count: 4,
  }
  // drafts by default: finish only the ones worth it (REVIEW.md F1)
  const randomMode = cfg.modes.find((m) => m.id === (randomVals.mode ?? 'fast')) ?? cfg.modes[0]
  // what every random image's prompt holds whatever is drawn, for the repeat marks in Prompt bổ sung
  const randomChar = chars.find((x) => x.name === randomVals.char)
  const randomFixed = fixedForm(cfg, randomVals)
  const randomSettled = tagSet(promptsOf(buildPrompt(cfg, randomChar ? withCharacter(cfg, randomFixed, randomChar) : randomFixed)).positive[0]?.text ?? '')
  const generateRandom = async (n: number) => {
    const c = chars.find((x) => x.name === randomVals.char)
    const toggles = Object.fromEntries(Object.entries(randomMode?.toggles ?? {}).map(([t, on]) => [`toggle.${t}`, on]))
    // Model "Ngẫu nhiên": each image draws one of the SDXL checkpoints
    const models = randomVals.model === ANY_MODEL ? (await listModels()).filter((m) => okModel(m)).map((m) => m.name) : []
    const one = () => {
      const drawn = randomForm(cfg, randomVals)
      const model = models.length ? models[Math.floor(Math.random() * models.length)] : randomVals.model === ANY_MODEL ? '' : randomVals.model
      // a model picked on the page brings its own steps / CFG / sampler, like switching it in Tạo ảnh
      const v = model ? withModelPrefs(drawn, { ...drawn, model }, readModelPrefs(), cfg.model_presets)[0] : drawn
      // a saved character keeps its face (seed + description); only the layout varies
      const form = c
        ? {
            ...withCharacter(cfg, v, c),
            variation: randomVariation(),
            random_caption: `${c.name} · ${v.random_caption}`,
          }
        : v
      return { ...form, ...toggles, ...NO_INPUTS }
    }
    // a drawn clashing pair asks first: send anyway, redraw those images, or cancel
    const batch = await clashAsk.ask(Array.from({ length: n }, one), one)
    if (batch) await enqueue(batch)
  }
  // favourite random drafts not finished (or being finished) yet
  const finishing = new Set(
    jobs.filter((j) => j.params.draft_image && j.status !== 'error' && j.status !== 'cancelled').map((j) => String(j.params.draft_image).split('/').pop()),
  )
  const favDrafts = randoms.filter(
    (j) => j.status === 'done' && j.images[0] && j.params['toggle.hires'] === false && favs.includes(j.images[0]) && !finishing.has(`draft_${j.images[0]}`),
  )
  /** queue hires + face fix for several draft images at once */
  const finishMany = async (items: [Values, string][]) => {
    try {
      await enqueue(await Promise.all(items.map(([params, file]) => finishParams(params, file))), true)
      toast.info(`Đang hoàn thiện ${items.length} ảnh nháp`)
    } catch (err) {
      toast.error('Không hoàn thiện được ảnh', { description: String(err) })
    }
  }
  const finishFavorites = () => finishMany(favDrafts.map((j) => [j.params, j.images[0]]))
  const dismiss = (job: Job) => setJobs((js) => js.filter((j) => j.id !== job.id))
  // "Dùng lại" lands on the page that makes this kind of image, with the form it will really send
  /** a prompt pasted from Civitai / A1111 / Forge, into the Tạo ảnh form. false: nothing usable */
  const importPrompt = async (text: string) => {
    const w = parseWebPrompt(text)
    if (!w.prompt) return (toast.error('Không thấy prompt trong đoạn dán'), false)
    const names = (folder: string) =>
      listModels(folder)
        .then((ms) => ms.map((m) => m.name))
        .catch(() => [] as string[])
    const [checkpoints, loras] = await Promise.all([names('checkpoints'), names('loras')])
    const r = importWebPrompt(cfg, w, { checkpoints, loras })
    setValues({ ...values, ...r.values })
    setUi({ view: 'studio' })
    toast.success('Đã nạp prompt vào Tạo ảnh (Prompt tổng, sửa tay)', { description: r.notes.join('\n') || undefined, duration: r.notes.length ? 12000 : 4000 })
    return true
  }
  const reuse = (p: Values) => {
    // an old Mô tả tự nhiên image (Z-Image / Anima, gone): its sentence becomes the description
    if (p.step === AI || p.step === NATURAL) {
      const desc = String(p.step === AI ? (p.ai_prompt ?? '') : (p.prompt ?? ''))
      setUi({
        view: 'ai',
        ai: p.step === AI ? { ...aiVals, ...reuseForm(cfg, p), ai_from: desc, count: aiVals.count } : { ...aiVals, ai_prompt: desc, ai_tags: '' },
      })
      return toast.success('Đã nạp vào Tạo bằng AI')
    }
    setValues(reuseForm(cfg, p))
    const face = p.step === 'character'
    if (face || p.step === 'wardrobe') setUi({ view: 'characters', charTab: face ? 'face' : 'wardrobe' })
    else setView('studio')
    toast.success(face || p.step === 'wardrobe' ? 'Đã nạp thông số vào Nhân vật' : 'Đã nạp thông số vào Tạo ảnh')
  }
  const trialOf = (v: Values) => trials.find((j) => j.images[0] && j.params.outfit === v.outfit && j.params.level === v.level)

  // bring back the exact description that made this face, so the commit saves matching prompt + portrait
  const pickCandidate = (j: Job) => {
    const seed = Number(j.params.seed)
    const design = Object.fromEntries(Object.entries(j.params).filter(([k]) => k.startsWith('b.character.')))
    const rest = Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith('b.character.')))
    setPicked({ file: j.images[0], seed, params: j.params })
    setValues({ ...rest, ...design, character: j.params.character, seed })
  }
  // bring back exactly the outfit design (builder picks, prompt, reveal level) that made this trial
  const loadTrial = (j: Job) => {
    const p = j.params
    const design = Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('b.outfit.')))
    const rest = Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith('b.outfit.')))
    setValues({
      ...rest,
      ...design,
      outfit: p.outfit,
      level: p.level,
      outfitName: p.outfitName ?? '',
    })
  }

  const grid = {
    cfg,
    preview,
    size: ui.grid,
    favorites: favs,
    onCancel: cancel,
    onDismiss: dismiss,
    onFavorite: toggleFavorite,
    onDelete: deleteImage,
  }
  const caption = (j: Job) => [j.params.characterName, j.params.outfitName].filter(Boolean).join(' · ')

  const icon = 'size-5 shrink-0 p-0.5'
  // every page, in nav order; settings sits apart at the bottom
  type NavEntry = [View, React.ReactNode, string, React.ReactNode?]
  const nav: NavEntry[] = [
    ['studio', <Sparkles className={icon} aria-hidden />, 'Tạo ảnh', queue > 0 ? `${queue} chờ` : undefined],
    ['ai', <Bot className={icon} aria-hidden />, 'Tạo bằng AI'],
    ['random', <Dices className={icon} aria-hidden />, 'Ngẫu nhiên'],
    ['characters', <UsersRound className={icon} aria-hidden />, 'Nhân vật', chars.length],
    ['edit', <Brush className={icon} aria-hidden />, 'Sửa ảnh'],
    ['upscale', <Maximize className={icon} aria-hidden />, 'Phóng to'],
    ['vary', <Shuffle className={icon} aria-hidden />, 'Biến thể'],
    ['external', <ImageUp className={icon} aria-hidden />, 'Ảnh ngoài', external.length || undefined],
    ['library', <Images className={icon} aria-hidden />, 'Thư viện', files.length],
    ['comfy', <Workflow className={icon} aria-hidden />, 'ComfyUI'],
  ]
  const settingsNav: NavEntry = ['settings', <Settings2 className={icon} aria-hidden />, 'Cài đặt', colab ? 'Colab' : undefined]
  const navItem = ([id, icon, title, extra]: NavEntry) => (
    <button
      key={id}
      onClick={() => setView(id)}
      aria-current={view === id ? 'page' : undefined}
      className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm outline-none transition focus-visible:ring-3 focus-visible:ring-ring/50 ${
        view === id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
      }`}
    >
      {icon}
      <span className="whitespace-nowrap">{title}</span>
      {extra !== undefined && <span className="text-muted-foreground ml-auto text-xs tabular-nums">{extra}</span>}
    </button>
  )
  // Pro layout: icon over a short label
  const railItem = ([id, icon, title, extra]: NavEntry) => (
    <button
      key={id}
      onClick={() => setView(id)}
      aria-current={view === id ? 'page' : undefined}
      title={title}
      className={`flex w-16 shrink-0 flex-col items-center gap-1 rounded-md px-0.5 py-2 text-[10px] leading-tight outline-none transition focus-visible:ring-2 focus-visible:ring-ring ${
        view === id ? 'bg-secondary text-foreground [&_svg]:text-primary' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
      }`}
    >
      {icon}
      <span className="w-full truncate text-center">{title}</span>
      {extra !== undefined && <span className="text-primary -mt-0.5 text-[9px] tabular-nums">{extra}</span>}
    </button>
  )

  const sizePicker = (
    <Tabs value={ui.grid} onValueChange={(g) => setUi({ grid: g as GridSize })}>
      <TabsList aria-label="Cỡ ảnh">
        <TabsTrigger value="s">Nhỏ</TabsTrigger>
        <TabsTrigger value="m">Vừa</TabsTrigger>
        <TabsTrigger value="l">To</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  const liveBar = <LiveBar cfg={cfg} jobs={jobs} others={others} otherStart={otherStart.current} onCancel={cancel} />
  const page = (title: string, body: React.ReactNode, results: React.ReactNode, resultsTitle = 'Kết quả') => (
    <div className="mx-auto max-w-6xl space-y-5 px-5 py-6 lg:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {body}
      {liveBar}
      <div className="flex items-center justify-between gap-3 pt-2">
        <h2 className="text-muted-foreground text-sm font-medium">{resultsTitle}</h2>
        {sizePicker}
      </div>
      {results}
    </div>
  )

  // an option's prompt text edited in a builder panel: saved for every page, and the form's prompt is rebuilt from its
  // picks with the new text (saved characters and outfits rebuild theirs when loaded)
  const tagEdit: TagEdit = {
    defaults: tags.defaults,
    override: tags.override,
    save: async (next) => {
      await saveTags(next)
      tags.onTags(next)
      const fresh = withTags({ ...cfg, builders: tags.defaults }, next)
      setValues((v) => reconcileBuilders(fresh, v))
    },
  }

  // ---- option illustrations (hover in the builder panels): own preview images, else a library image using the option
  const [pvFiles, setPvFiles] = useState<Record<string, string>>({})
  const [pvPending, setPvPending] = useState<string[]>([])
  const refreshPreviews = useCallback(
    () =>
      listOutputs(PREVIEW_PREFIX)
        .then((fs) => setPvFiles(previewFiles(fs)))
        .catch(() => {}),
    [],
  )
  useEffect(() => {
    void refreshPreviews()
  }, [refreshPreviews])
  // queued illustrations are not tracked as jobs: poll the listing and the queue until they are all done
  useEffect(() => {
    if (!pvPending.length) return
    const t = setInterval(async () => {
      void refreshPreviews()
      try {
        const q: { queue_running: unknown[][]; queue_pending: unknown[][] } = await (await fetch('/queue')).json()
        const waiting = new Set([...q.queue_running, ...q.queue_pending].map((x) => String(x[1])))
        setPvPending((ids) => ids.filter((id) => waiting.has(id)))
      } catch {
        /* next tick */
      }
    }, 10_000)
    return () => clearInterval(t)
  }, [pvPending.length, refreshPreviews])
  const libraryUse: Record<string, string> = {}
  for (const f of files)
    for (const [k, v] of Object.entries(meta[f] ?? {}))
      if (k.startsWith('b.') && v)
        for (const opt of String(v).split(',')) {
          const [, b, attr] = k.split('.')
          libraryUse[previewKey(b, attr, opt)] ??= f
        }
  const previews: Previews = {
    of: (b, attr, opt) => {
      const own = pvFiles[previewKey(b, attr, opt)]
      if (own) return { url: viewUrl(own, true), own: true }
      const lib = libraryUse[previewKey(b, attr, opt)]
      return lib ? { url: viewUrl(lib, true), own: false } : null
    },
    generate: async (b, attr, onlyMissing) => {
      const a = cfg.builders[b]?.attrs.find((x) => x.id === attr)
      if (!a) return
      const opts = a.options.filter((o) => !onlyMissing || !pvFiles[previewKey(b, attr, o.id)])
      try {
        const ids: string[] = []
        for (const o of opts) {
          const { graph, values } = previewPrompt(cfg, b, attr, o.id)
          ids.push(await queuePrompt(graph, values))
        }
        setPvPending((p) => [...p, ...ids])
        toast.info(`Đã xếp ${ids.length} ảnh minh hoạ "${a.label}", khoảng ${Math.max(1, Math.round(ids.length * 0.8))} phút`)
      } catch (e) {
        toast.error('Không tạo được ảnh minh hoạ', { description: String(e) })
      }
    },
    pending: pvPending.length,
  }

  // what each page shows, laid out by either layout: controls (form) and results (the jobs it made).
  // source: an image tool, whose picker moves to the side panel in the Pro layout
  type PageDef = {
    title: string
    /** Pro: controls across the top of the main column (as in the classic layout) instead of the side panel */
    wide?: boolean
    controls: React.ReactNode
    results: React.ReactNode
    resultsTitle?: string
    source?: { source: ImageSource | null; setSource: (s: ImageSource | null) => void }
  }
  const pages: Partial<Record<View, PageDef>> = {
    studio: {
      title: 'Tạo ảnh',
      wide: true,
      controls: (
        <StudioComposer
          editTier={editTier}
          cfg={cfg}
          values={values}
          setValues={setValues}
          onGenerate={generate}
          chars={chars}
          onManage={() => setView('characters')}
          graphOf={(v) => buildPrompt(cfg, toSend(v))}
          sceneFile={scenes.find((j) => j.images[0] && j.params.scene === values.scene)?.images[0]}
          onImport={importPrompt}
        />
      ),
      results: (
        <ResultGrid
          {...grid}
          jobs={scenes}
          caption={caption}
          onOpen={(j) => setOpen(j.images[0])}
          onFinish={(j) => finish(j.params, j.images[0])}
          onReuse={(j) => reuse(j.params)}
          empty="Chưa có ảnh nào. Gõ mô tả ở trên rồi bấm Tạo ảnh. Rê chuột lên ảnh để hoàn thiện, dùng lại hoặc yêu thích."
        />
      ),
    },
    ai: {
      title: 'Tạo bằng AI',
      controls: (
        <AiPage cfg={cfg} values={aiVals} setValues={(v) => setUi({ ai: v })} onGenerate={(b) => void enqueue(b.map((v) => ({ ...v, ...NO_INPUTS })))} />
      ),
      results: (
        <ResultGrid
          {...grid}
          jobs={ais}
          caption={(j) => String(j.params.ai_prompt ?? '').slice(0, 80)}
          onOpen={(j) => setOpen(j.images[0])}
          onFinish={(j) => finish(j.params, j.images[0])}
          onReuse={(j) => reuse(j.params)}
          empty="Chưa có ảnh nào. Tả bức ảnh ở trên rồi bấm Tạo ảnh."
        />
      ),
    },
    characters: {
      title: 'Nhân vật',
      controls: (
        <CharactersComposer
          editTier={editTier}
          cfg={cfg}
          values={values}
          setValues={setValues}
          chars={chars}
          tab={step === 'wardrobe' ? 'wardrobe' : 'face'}
          setTab={(t) => setUi({ charTab: t })}
          picked={picked}
          setPicked={setPicked}
          saveChars={saveChars}
          onGenerate={generate}
          onRenamed={renameInHistory}
          trialFile={trialOf(values)?.images[0]}
        />
      ),
      results:
        step === 'wardrobe' ? (
          <ResultGrid
            {...grid}
            jobs={trials}
            selected={trialOf(values)?.images[0]}
            caption={(j) => String(j.params.outfitName || '')}
            onOpen={loadTrial}
            onZoom={setOpen}
            empty="Chọn mẫu hoặc mô tả một bộ đồ rồi bấm Thử bộ đồ. Bấm một ảnh thử để nạp lại thiết kế đó."
          />
        ) : (
          <ResultGrid
            {...grid}
            jobs={candidates}
            selected={picked?.file}
            caption={(j) => `seed ${String(j.params.seed)}`}
            onOpen={pickCandidate}
            onZoom={setOpen}
            empty="Chưa có gương mặt nào. Mô tả ở trên rồi bấm Tạo gương mặt."
          />
        ),
    },
    random: {
      title: 'Ngẫu nhiên',
      controls: (
        <>
          {clashAsk.dialog}
          <RandomPage
            themesEdit={themes}
            editTier={editTier}
            cfg={cfg}
            chars={chars}
            values={randomVals}
            setValues={(v) => setUi({ random: v })}
            onGenerate={generateRandom}
            secondsPerImage={MODE_SECONDS[randomMode?.id ?? ''] ?? 0}
            favDrafts={favDrafts.length}
            onFinishFavorites={finishFavorites}
            settled={randomSettled}
          />
        </>
      ),
      results: (
        <ResultGrid
          {...grid}
          jobs={randoms}
          caption={(j) => String(j.params.random_caption ?? '')}
          onOpen={(j) => setOpen(j.images[0])}
          onFinish={(j) => finish(j.params, j.images[0])}
          onReuse={(j) => reuse(j.params)}
          empty="Chưa có ảnh ngẫu nhiên. Chọn độ gợi cảm rồi bấm Tạo."
        />
      ),
    },
    edit: {
      title: 'Sửa ảnh',
      source: { source: editSrc, setSource: setEditSrc },
      controls: <EditPage files={files} meta={meta} source={editSrc} setSource={setEditSrc} onSubmit={edit} />,
      results: (
        <ResultGrid
          {...grid}
          jobs={edits}
          caption={(j) => String(j.params.edit_prompt ?? '').replace(/^\(|:1\.3\)$/g, '') || 'vẽ lại'}
          onOpen={(j) =>
            setEditSrc({
              src: viewUrl(j.images[0]),
              params: j.params,
              name: j.images[0],
            })
          }
          onZoom={setOpen}
          empty="Chưa sửa ảnh nào. Tô vùng cần đổi ở trên rồi bấm Sửa vùng tô. Bấm một kết quả để sửa tiếp trên ảnh đó."
        />
      ),
    },
    upscale: {
      title: 'Phóng to',
      source: { source: upSrc, setSource: setUpSrc },
      controls: <UpscalePage files={files} meta={meta} source={upSrc} setSource={setUpSrc} onSubmit={upscale} />,
      results: (
        <ResultGrid
          {...grid}
          jobs={upscales}
          caption={(j) => `${j.params.up_w}×${j.params.up_h}${Number(j.params.up_redraw) ? ` · chi tiết ${j.params.up_redraw}` : ''}`}
          onOpen={(j) => setOpen(j.images[0])}
          empty="Chọn một ảnh ở trên, chọn mức phóng rồi bấm Phóng to."
        />
      ),
    },
    vary: {
      title: 'Biến thể',
      source: { source: varSrc, setSource: setVarSrc },
      controls: <VaryPage cfg={cfg} files={files} meta={meta} source={varSrc} setSource={setVarSrc} onSubmit={vary} />,
      results: (
        <ResultGrid
          {...grid}
          jobs={variations}
          caption={(j) => `mức ${j.params.var_strength}`}
          onOpen={(j) => setOpen(j.images[0])}
          onFinish={(j) => finish(j.params, j.images[0])}
          onReuse={(j) =>
            setVarSrc({
              src: viewUrl(j.images[0]),
              params: j.params,
              name: j.images[0],
            })
          }
          reuseLabel="Lấy ảnh này làm ảnh gốc mới"
          empty="Chọn ảnh gốc ở trên rồi bấm Tạo biến thể. Nút Dùng lại trên một kết quả lấy nó làm ảnh gốc mới."
        />
      ),
    },
    external: {
      title: 'Ảnh ngoài',
      resultsTitle: `Ảnh đã thêm · ${external.length}`,
      controls: <ExternalDrop onAdd={addExternal} />,
      results: <ExternalGrid items={external} onOpen={openExternal} onRemove={removeExternal} />,
    },
  }
  const def = pages[view]
  const comfyPage = comfySeen && <ComfyPage visible={view === 'comfy'} prompt={() => buildPrompt(cfg, applyStep(cfg, { ...values, ...NO_INPUTS }, 'scene'))} />
  const settingsPage = view === 'settings' && (
    <SettingsPage
      settings={settings}
      onSaved={setSettings}
      cfg={cfg}
      reveal={reveal}
      defaults={defaultsEdit}
      themes={themes}
      layout={layout}
      onLayout={(l) => setUi({ layout: l })}
    />
  )
  const libraryPage = view === 'library' && (
    <div className="space-y-6 px-5 py-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Thư viện</h1>
        <p className="text-muted-foreground text-sm tabular-nums">{files.length} ảnh. Bấm để xem; tích ô góc trái để chọn nhiều ảnh (Shift để chọn một dải).</p>
      </header>
      <Gallery
        cfg={cfg}
        files={files}
        meta={meta}
        bytes={Object.fromEntries(Object.entries(pngMeta).map(([f, m]) => [f, m.bytes ?? 0]))}
        favorites={favs}
        onFavorite={toggleFavorite}
        onFavoriteMany={favoriteMany}
        onDelete={deleteImages}
        times={times}
        open={open}
        setOpen={setOpen}
        onReuse={reuse}
        onFinish={finish}
        onFinishMany={finishMany}
        onOpenIn={openIn}
        filter={ui.library}
        setFilter={(library) => setUi({ library })}
      />
    </div>
  )
  // the full-size viewer of every page but the library (which has its own grid)
  const viewer = view !== 'library' && (
    <Gallery
      cfg={cfg}
      grid={false}
      files={files}
      meta={meta}
      favorites={favs}
      onFavorite={toggleFavorite}
      onFavoriteMany={favoriteMany}
      onDelete={deleteImages}
      times={times}
      open={open}
      setOpen={setOpen}
      onReuse={reuse}
      onFinish={finish}
      onOpenIn={openIn}
    />
  )

  const classic = (
    <div className="text-foreground flex min-h-svh flex-col lg:grid lg:h-svh lg:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="bg-sidebar flex flex-col gap-6 border-b px-3 py-4 lg:border-r lg:border-b-0">
        <div className="flex items-center gap-2.5 px-1.5">
          <span className="brand-mark" aria-hidden>
            仙
          </span>
          <span className="text-[0.95rem] font-semibold tracking-tight">{cfg.title}</span>
        </div>
        <nav aria-label="Trang" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {nav.map(navItem)}
        </nav>
        <div className="mt-auto">{navItem(settingsNav)}</div>
      </aside>

      <main className="min-w-0 lg:overflow-y-auto">
        {comfyPage}
        {def && page(def.title, def.controls, def.results, def.resultsTitle)}
        {settingsPage}
        {libraryPage}
      </main>
      {viewer}
    </div>
  )

  // Pro: icon rail | control panel (the page's form, or an image tool's source picker) | results
  const panel = def && !def.wide && (def.source ? <SourceChoices compact files={files} meta={meta} {...def.source} /> : def.controls)
  const pro = (
    <div
      className={`text-foreground flex min-h-svh flex-col lg:grid lg:h-svh ${panel ? 'lg:grid-cols-[72px_380px_minmax(0,1fr)]' : 'lg:grid-cols-[72px_minmax(0,1fr)]'}`}
    >
      <nav
        aria-label="Trang"
        className="bg-sidebar flex items-center gap-1 overflow-x-auto border-b px-2 py-2 lg:flex-col lg:overflow-visible lg:border-r lg:border-b-0 lg:px-1 lg:py-3"
      >
        {/* TODO(logo): placeholder mark until the app has a logo */}
        <span className="bg-secondary text-primary mb-0 grid size-9 shrink-0 place-items-center rounded-md lg:mb-3" title={cfg.title}>
          <Heart className="size-4 fill-current" aria-hidden />
        </span>
        {nav.map(railItem)}
        <div className="flex gap-1 lg:mt-auto lg:flex-col">
          {railItem(settingsNav)}
          <button
            onClick={() => setUi({ layout: 'classic' })}
            title="Về giao diện cũ (đổi lại trong Cài đặt)"
            className="text-muted-foreground hover:bg-secondary/60 hover:text-foreground flex w-16 shrink-0 flex-col items-center gap-1 rounded-md py-2 text-[10px] leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftClose className={icon} aria-hidden />
            Giao diện cũ
          </button>
        </div>
      </nav>

      {panel && def && (
        <aside aria-label={def.title} className="bg-card min-w-0 space-y-4 border-b p-4 lg:overflow-y-auto lg:border-r lg:border-b-0">
          <h1 className="pro-label">{def.title}</h1>
          {panel}
        </aside>
      )}

      <main className="min-w-0 lg:overflow-y-auto">
        {comfyPage}
        {def && (
          <div className="space-y-4 px-5 pb-8 lg:px-6">
            <div className="bg-background/90 sticky top-0 z-10 -mx-5 px-5 pt-4 pb-2 backdrop-blur lg:-mx-6 lg:px-6">{liveBar}</div>
            {def.wide && (
              <>
                <h1 className="pro-label">{def.title}</h1>
                {def.controls}
              </>
            )}
            {def.source && <SourceInPanel.Provider value>{def.controls}</SourceInPanel.Provider>}
            <div className="flex items-center justify-between gap-3">
              <h2 className="pro-label">{def.resultsTitle ?? 'Kết quả'}</h2>
              {sizePicker}
            </div>
            {def.results}
          </div>
        )}
        {settingsPage}
        {libraryPage}
      </main>
      {viewer}
    </div>
  )

  return (
    <PreviewContext.Provider value={previews}>
      <TagEditContext.Provider value={tagEdit}>
        <ExternalImages.Provider value={external}>
          {layout === 'pro' ? pro : classic}
          <Toaster richColors position="bottom-center" />
        </ExternalImages.Provider>
      </TagEditContext.Provider>
    </PreviewContext.Provider>
  )
}
