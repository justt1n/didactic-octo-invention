import { Brush, Check, ChevronLeft, ChevronRight, Download, FolderOpen, Info, Maximize, RotateCcw, Search, Shuffle, Star, Trash2, Wand2, X } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { toast } from 'sonner'
import { MetaPanel } from '@/components/MetaPanel'
import type { GridSize } from '@/components/ResultGrid'
import { useImageSize } from '@/components/SourcePicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { readPngParams, revealOutput, viewUrl } from '@/lib/comfy'
import { aspectOf, type AppConfig, type Values } from '@/lib/graph'

/** the file manager's name on this OS (ComfyUI runs on this machine) */
const REVEAL = /Mac/.test(navigator.platform) ? 'Mở trong Finder' : /Win/.test(navigator.platform) ? 'Mở trong Explorer' : 'Mở thư mục'

type Props = {
  cfg: AppConfig
  files: string[]
  /** params per output file, from the generation history (older files have none) */
  meta: Record<string, Values>
  /** when each file was made (ms), from the history; older files have none */
  times: Record<string, number>
  /** file sizes on disk, from the server's PNG scan (images newer than the last scan have none yet) */
  bytes?: Record<string, number>
  favorites: string[]
  onFavorite: (file: string) => void
  /** star (on) or unstar several images */
  onFavoriteMany: (files: string[], on: boolean) => void
  onDelete: (files: string[]) => void
  open: string | null
  setOpen: (f: string | null) => void
  onReuse: (v: Values) => void
  /** hires + face fix on top of this draft image */
  onFinish: (v: Values, file: string) => void
  /** finish several drafts (library selection) */
  onFinishMany?: (items: [Values, string][]) => void
  /** open this image in the Sửa ảnh / Phóng to / Biến thể page (params null: made outside the app) */
  onOpenIn: (tab: 'edit' | 'upscale' | 'vary', v: Values | null, file: string) => void
  /** false: only host the viewer dialog (the studio canvas opens images through it) */
  grid?: boolean
  /** filters and view choices, kept by the caller so they survive leaving the page */
  filter?: LibraryFilter
  setFilter?: (f: LibraryFilter) => void
}

export type LibraryFilter = { step: string; who: string; model?: string; size?: GridSize; sort?: 'new' | 'old' }

const STEP_FILTERS = [
  ['all', 'Tất cả'],
  ['fav', 'Yêu thích'],
  ['character', 'Nhân vật'],
  ['wardrobe', 'Tủ đồ'],
  ['scene', 'Phối cảnh'],
  ['random', 'Ngẫu nhiên'],
  ['ai', 'Tạo bằng AI'],
  ['natural', 'Mô tả tự nhiên'],
  ['upscale', 'Phóng to'],
  ['vary', 'Biến thể'],
  ['edit', 'Đã sửa'],
] as const
type StepFilter = (typeof STEP_FILTERS)[number][0]
const STEP_LABEL: Record<string, string> = Object.fromEntries(STEP_FILTERS)
const ANY = '__any__'
/** row height per size: rows are justified, every image keeps its own ratio (no crop) */
const ROW: Record<GridSize, number> = { s: 130, m: 190, l: 290 }
/** 1 234 567 890 → "1,1 GB" */
const fmtBytes = (n: number) => {
  const [v, unit] = n >= 1024 ** 3 ? [n / 1024 ** 3, 'GB'] : [n / 1024 ** 2, 'MB']
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ${unit}`
}

const SIZES: [GridSize, string][] = [
  ['s', 'Nhỏ'],
  ['m', 'Vừa'],
  ['l', 'To'],
]
/** prompt parts searched by the search box */
const SEARCHED = ['characterName', 'outfitName', 'character', 'outfit', 'scene', 'random_caption', 'edit_prompt']

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
function dayLabel(t: number | undefined) {
  if (!t) return 'Ảnh cũ hơn'
  const d = new Date(t)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days === 0) return 'Hôm nay'
  if (days === 1) return 'Hôm qua'
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: days > 300 ? 'numeric' : undefined })
}

export function Gallery(p: Props) {
  const { cfg, files, meta, times, bytes, favorites, onFavorite, onFavoriteMany, onDelete, setOpen, grid = true, filter, setFilter } = p
  // a server older than the size field sends none: no total rather than "0 MB"
  const total = files.reduce((sum, f) => sum + (bytes?.[f] ?? 0), 0)
  const step = (STEP_FILTERS.some(([id]) => id === filter?.step) ? filter!.step : 'all') as StepFilter
  const names = [
    ...new Set(
      files
        .map((f) => meta[f]?.characterName)
        .filter(Boolean)
        .map(String),
    ),
  ]
  // a remembered character with no image left shows everything instead of nothing
  const who = filter?.who && names.includes(filter.who) ? filter.who : ANY
  // checkpoint files the images were made with, most used first
  const modelCount = new Map<string, number>()
  for (const f of files) {
    const m = meta[f]?.model
    if (m) modelCount.set(String(m), (modelCount.get(String(m)) ?? 0) + 1)
  }
  const models = [...modelCount].sort((a, b) => b[1] - a[1])
  const model = filter?.model && modelCount.has(filter.model) ? filter.model : ANY
  const size = filter?.size ?? 'm'
  const sort = filter?.sort ?? 'new'
  const update = (f: Partial<LibraryFilter>) => setFilter?.({ step, who, model, size, sort, ...f })
  const [query, setQuery] = useState('')

  // newest first by finish time; files without one (made before the history kept it) by their running number
  const sorted = [...files].sort((a, b) => (times[b] ?? 0) - (times[a] ?? 0) || b.localeCompare(a))
  if (sort === 'old') sorted.reverse()
  const q = query.trim().toLowerCase()
  const base = sorted.filter(
    (f) =>
      (who === ANY || meta[f]?.characterName === who) &&
      (model === ANY || meta[f]?.model === model) &&
      (!q ||
        f.toLowerCase().includes(q) ||
        SEARCHED.some((k) =>
          String(meta[f]?.[k] ?? '')
            .toLowerCase()
            .includes(q),
        )),
  )
  const inStep = (f: string, s: StepFilter) => s === 'all' || (s === 'fav' ? favorites.includes(f) : meta[f]?.step === s)
  const shown = base.filter((f) => inStep(f, step))
  const groups: { label: string; files: string[] }[] = []
  for (const f of shown) {
    const label = dayLabel(times[f])
    if (groups.at(-1)?.label === label) groups.at(-1)!.files.push(f)
    else groups.push({ label, files: [f] })
  }

  // ---- selection: click a card's tick, then plain clicks add more; shift picks a run
  const [sel, setSel] = useState<string[]>([])
  const anchor = useRef<string | null>(null)
  const selected = sel.filter((f) => files.includes(f))
  const selecting = selected.length > 0
  const pick = (f: string, e: MouseEvent) => {
    const a = anchor.current ? shown.indexOf(anchor.current) : -1
    const b = shown.indexOf(f)
    const run = e.shiftKey && a >= 0 ? shown.slice(Math.min(a, b), Math.max(a, b) + 1) : null
    setSel((cur) => (run ? [...new Set([...cur, ...run])] : cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]))
    anchor.current = f
  }
  useEffect(() => {
    if (!selecting) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role=dialog]') && setSel([])
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting])
  const allFav = selecting && selected.every((f) => favorites.includes(f))
  // drafts made in the app (not from an outside image) can be finished in one go
  const drafts = selected.filter((f) => meta[f]?.['toggle.hires'] === false && !meta[f]?.outside)
  const downloadAll = async (fs: string[]) => {
    for (const f of fs) {
      const a = document.createElement('a')
      a.href = viewUrl(f)
      a.download = f
      a.click()
      // browsers drop downloads started in the same tick
      await sleep(300)
    }
  }
  const deleteSelected = () => {
    if (!confirm(`Xoá hẳn ${selected.length} ảnh khỏi máy?`)) return
    onDelete(selected)
    setSel([])
  }

  return (
    <>
      {grid && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo prompt, nhân vật, bộ đồ…"
                aria-label="Tìm ảnh"
                className="h-9 pl-9"
              />
            </div>
            {names.length > 0 && (
              <Select value={who} onValueChange={(w) => update({ who: w })}>
                <SelectTrigger className="h-9 w-44" aria-label="Lọc theo nhân vật">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Mọi nhân vật</SelectItem>
                  {names.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {models.length > 1 && (
              <Select value={model} onValueChange={(m) => update({ model: m })}>
                <SelectTrigger className="h-9 w-52" aria-label="Lọc theo model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Mọi model</SelectItem>
                  {models.map(([m, n]) => (
                    <SelectItem key={m} value={m}>
                      {m.replace(/\.(safetensors|ckpt)$/, '')} <span className="text-muted-foreground text-xs tabular-nums">{n}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={sort} onValueChange={(s) => update({ sort: s as 'new' | 'old' })}>
              <SelectTrigger className="h-9 w-32" aria-label="Sắp xếp">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">Mới nhất</SelectItem>
                <SelectItem value="old">Cũ nhất</SelectItem>
              </SelectContent>
            </Select>
            <div className="bg-muted/40 flex h-9 items-center rounded-md border p-0.5" role="group" aria-label="Cỡ ảnh">
              {SIZES.map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={size === id}
                  onClick={() => update({ size: id })}
                  className={`rounded px-2.5 py-1 text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${size === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STEP_FILTERS.map(([id, label]) => {
              const n = base.filter((f) => inStep(f, id)).length
              if (!n && id !== 'all' && id !== step) return null
              return (
                <button
                  key={id}
                  aria-pressed={step === id}
                  onClick={() => update({ step: id })}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    step === id ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                  }`}
                >
                  {id === 'fav' && <Star className="size-3.5" />}
                  {label}
                  <span className="text-muted-foreground text-xs tabular-nums">{n}</span>
                </button>
              )
            })}
            {total > 0 && (
              <span className="text-muted-foreground ml-auto self-center text-sm tabular-nums" title="Dung lượng ảnh trong thư mục output trên máy">
                {files.length} ảnh · {fmtBytes(total)}
              </span>
            )}
          </div>

          {shown.length === 0 ? (
            <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-16 text-center text-sm">
              {files.length === 0 ? 'Chưa có ảnh. Mọi ảnh bạn tạo đều được lưu ở đây.' : 'Không có ảnh nào khớp bộ lọc.'}
            </p>
          ) : (
            groups.map((g) => (
              <section key={g.label} className="space-y-2" aria-label={g.label}>
                <div className="flex items-baseline gap-2">
                  <h2 className="text-sm font-medium first-letter:uppercase">{g.label}</h2>
                  <span className="text-muted-foreground text-xs tabular-nums">{g.files.length} ảnh</span>
                  <button
                    className="text-muted-foreground hover:text-foreground ml-auto text-xs outline-none focus-visible:underline"
                    onClick={() => setSel([...new Set([...selected, ...g.files])])}
                  >
                    Chọn cả ngày
                  </button>
                </div>
                {/* the filler takes the last row's slack, so a short last row keeps its height */}
                <div className="flex flex-wrap gap-2 after:flex-[100_1_0%] after:content-['']">
                  {g.files.map((f) => (
                    <Card
                      key={f}
                      cfg={cfg}
                      file={f}
                      params={meta[f]}
                      height={ROW[size]}
                      fav={favorites.includes(f)}
                      checked={selected.includes(f)}
                      selecting={selecting}
                      onOpen={(e) => (selecting ? pick(f, e) : setOpen(f))}
                      onPick={(e) => pick(f, e)}
                      onFavorite={() => onFavorite(f)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}

          {selecting && (
            <div
              className="bg-card/95 sticky bottom-4 z-10 mx-auto flex w-fit flex-wrap items-center gap-1 rounded-xl border p-1.5 shadow-lg backdrop-blur"
              role="toolbar"
              aria-label="Ảnh đã chọn"
            >
              <Button variant="ghost" size="icon" className="size-8" onClick={() => setSel([])} aria-label="Bỏ chọn" title="Bỏ chọn (Esc)">
                <X />
              </Button>
              <span className="px-1 text-sm font-medium tabular-nums">{selected.length} ảnh</span>
              {selected.length < shown.length && (
                <Button variant="ghost" size="sm" onClick={() => setSel([...new Set([...selected, ...shown])])}>
                  Chọn cả {shown.length}
                </Button>
              )}
              <span className="bg-border mx-1 h-5 w-px" />
              <Button variant="ghost" size="sm" onClick={() => onFavoriteMany(selected, !allFav)}>
                <Star className={allFav ? 'fill-amber-400 text-amber-400' : ''} /> {allFav ? 'Bỏ yêu thích' : 'Yêu thích'}
              </Button>
              {drafts.length > 0 && p.onFinishMany && (
                <Button
                  variant="ghost"
                  size="sm"
                  title="Vẽ lại các ảnh nháp đã chọn ở độ phân giải cao và sửa mặt"
                  onClick={() => {
                    if (!confirm(`Hoàn thiện ${drafts.length} ảnh nháp (hires + sửa mặt)? Mỗi ảnh mất vài phút máy chạy.`)) return
                    p.onFinishMany!(drafts.map((f) => [meta[f], f]))
                    setSel([])
                  }}
                >
                  <Wand2 /> Hoàn thiện {drafts.length} nháp
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => void downloadAll(selected)}>
                <Download /> Tải về
              </Button>
              <Button variant="ghost" size="sm" className="hover:text-destructive" onClick={deleteSelected}>
                <Trash2 /> Xoá
              </Button>
            </div>
          )}
        </div>
      )}

      <Viewer {...p} list={grid ? shown : files} />
    </>
  )
}

/** One library image: true aspect, a tick to select, a star and the step on hover. */
function Card({
  cfg,
  file,
  params,
  height,
  fav,
  checked,
  selecting,
  onOpen,
  onPick,
  onFavorite,
}: {
  cfg: AppConfig
  file: string
  params?: Values
  height: number
  fav: boolean
  checked: boolean
  selecting: boolean
  onOpen: (e: MouseEvent) => void
  onPick: (e: MouseEvent) => void
  onFavorite: () => void
}) {
  const caption = [params?.characterName, params?.random_caption || params?.outfitName].filter(Boolean).join(' · ')
  const kind = STEP_LABEL[String(params?.step)] ?? ''
  const draft = params?.['toggle.hires'] === false
  // images older than the history have no params: shown at the app's portrait ratio, cropped to it
  const ratio = params ? aspectOf(cfg, params) : 832 / 1216
  return (
    <div
      className={`group bg-muted relative overflow-hidden rounded-lg ring-1 transition ${checked ? 'ring-primary ring-2' : 'ring-border hover:ring-foreground/30'}`}
      style={{ flex: `${ratio} 1 ${ratio * height}px`, aspectRatio: ratio, maxWidth: ratio * height * 1.35 }}
    >
      <button
        onClick={onOpen}
        className="block size-full outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset"
        aria-label={caption || file}
      >
        <img src={viewUrl(file, true)} alt="" loading="lazy" className={`size-full object-cover transition ${checked ? 'scale-[0.97] rounded-lg' : ''}`} />
      </button>
      {/* shade + caption on hover */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2.5 pt-8 pb-2 opacity-0 transition group-hover:opacity-100">
        <p className="truncate text-xs font-medium text-white">{caption || kind || file}</p>
        {caption && kind && <p className="text-[0.7rem] text-white/70">{kind}</p>}
      </div>
      {draft && <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] text-white/85 group-hover:hidden">Nháp</span>}
      <button
        onClick={onPick}
        aria-pressed={checked}
        aria-label={checked ? 'Bỏ chọn ảnh' : 'Chọn ảnh'}
        className={`absolute top-2 left-2 flex size-6 items-center justify-center rounded-full border-2 transition outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring ${
          checked
            ? 'border-primary bg-primary text-primary-foreground'
            : `border-white/80 bg-black/30 text-transparent hover:text-white/80 ${selecting ? '' : 'opacity-0 group-hover:opacity-100'}`
        }`}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </button>
      <button
        onClick={onFavorite}
        aria-pressed={fav}
        aria-label={fav ? 'Bỏ yêu thích' : 'Yêu thích'}
        className={`absolute top-2 right-2 rounded-full bg-black/40 p-1 transition outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring ${fav ? '' : 'opacity-0 group-hover:opacity-100'}`}
      >
        <Star className={`size-4 ${fav ? 'fill-amber-400 text-amber-400' : 'text-white'}`} />
      </button>
    </div>
  )
}

/** Full-size view with actions; the info panel sits beside the image on wide screens. */
function Viewer({ cfg, meta, favorites, onFavorite, onDelete, open, setOpen, onReuse, onFinish, onOpenIn, list }: Props & { list: string[] }) {
  // params of the open image: history first, else the PNG's own text chunk (null = made outside the app)
  const [png, setPng] = useState<{ file: string; params: Values | null } | null>(null)
  useEffect(() => {
    if (open && !meta[open])
      readPngParams(open)
        .then((params) => setPng({ file: open, params }))
        .catch(() => setPng({ file: open, params: null }))
  }, [open, meta])
  const raw = open ? (meta[open] ?? (png?.file === open ? png.params : null)) : null
  // flagged outside (edited / upscaled from an uploaded image): no app prompt to reuse or finish with
  const params = raw?.outside ? null : raw
  // the "i" panel stays open while walking through images
  const [info, setInfo] = useState(false)
  const size = useImageSize(info && open ? viewUrl(open) : undefined)

  // arrow keys walk the visible list (the whole library when opened from the studio)
  const idx = open ? list.indexOf(open) : -1
  const go = (d: number) => idx >= 0 && list[idx + d] && setOpen(list[idx + d])

  const reuse = () => {
    if (!params) return toast.error('Ảnh này không có thông số (được tạo ngoài app)')
    onReuse(params)
    setOpen(null)
  }
  const del = () => {
    if (!open || !confirm('Xoá hẳn ảnh này khỏi máy?')) return
    const next = list[idx + 1] ?? list[idx - 1] ?? null
    onDelete([open])
    setOpen(next)
  }
  const draft = params?.['toggle.hires'] === false
  const fav = !!open && favorites.includes(open)

  return (
    <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
      <DialogContent
        className={`max-h-[96vh] overflow-y-auto ${info ? 'sm:max-w-[min(1400px,96vw)]' : 'sm:max-w-[min(1000px,96vw)]'}`}
        onKeyDown={(e) => {
          if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return
          if (e.key === 'ArrowLeft') go(-1)
          if (e.key === 'ArrowRight') go(1)
          if (e.key === 'i') setInfo((x) => !x)
          if (e.key === 'f' && open) onFavorite(open)
        }}
      >
        <DialogTitle className="flex items-baseline gap-2 truncate pr-8 font-sans text-sm font-normal">
          <span className="truncate">{[params?.characterName, params?.outfitName].filter(Boolean).join(' · ') || open}</span>
          {idx >= 0 && (
            <span className="text-muted-foreground text-xs tabular-nums">
              {idx + 1} / {list.length}
            </span>
          )}
        </DialogTitle>
        <DialogDescription className="sr-only">Xem ảnh đầy đủ. Mũi tên để chuyển ảnh, phím i xem thông số, phím f yêu thích.</DialogDescription>
        {open && (
          <div className={`grid gap-4 ${info ? 'lg:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}>
            <div className="relative flex items-center justify-center">
              <img src={viewUrl(open)} alt={open} className={`${info ? 'max-h-[45vh] lg:max-h-[78vh]' : 'max-h-[78vh]'} w-full rounded-lg object-contain`} />
              {idx > 0 && (
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full opacity-80"
                  onClick={() => go(-1)}
                  aria-label="Ảnh trước"
                >
                  <ChevronLeft />
                </Button>
              )}
              {idx >= 0 && idx < list.length - 1 && (
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full opacity-80"
                  onClick={() => go(1)}
                  aria-label="Ảnh sau"
                >
                  <ChevronRight />
                </Button>
              )}
            </div>
            {info && (
              <div className="max-h-[32vh] overflow-y-auto rounded-lg border px-3 py-2 lg:max-h-[78vh]">
                <MetaPanel cfg={cfg} params={raw} size={size} />
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {draft && params && (
            <Button
              onClick={() => {
                onFinish(params, open!)
                setOpen(null)
              }}
              title="Vẽ lại đúng ảnh này ở độ phân giải cao và sửa mặt"
            >
              <Wand2 /> Hoàn thiện
            </Button>
          )}
          <Button variant={draft ? 'outline' : 'default'} onClick={reuse} disabled={!params}>
            <RotateCcw /> Dùng lại thông số
          </Button>
          <Button variant="outline" onClick={() => open && onOpenIn('edit', params, open)} title="Tô một vùng rồi mô tả muốn đổi thành gì">
            <Brush /> Sửa ảnh
          </Button>
          <Button variant="outline" onClick={() => open && onOpenIn('upscale', params, open)} title="Phóng to ×1,5–×4, có thể thêm chi tiết">
            <Maximize /> Phóng to
          </Button>
          <Button variant="outline" onClick={() => open && onOpenIn('vary', params, open)} title="Tạo ảnh mới dựa trên ảnh này">
            <Shuffle /> Biến thể
          </Button>
          <Button variant="outline" asChild>
            <a href={open ? viewUrl(open) : '#'} download={open ?? undefined}>
              <Download /> Tải về
            </a>
          </Button>
          {open && (
            <Button
              variant="outline"
              onClick={() => revealOutput(open).catch((e: Error) => toast.error(e.message))}
              title="Mở thư mục chứa ảnh, ảnh được chọn sẵn"
            >
              <FolderOpen /> {REVEAL}
            </Button>
          )}
          <span className="flex-1" />
          <Button
            variant={info ? 'secondary' : 'ghost'}
            size="icon"
            onClick={() => setInfo(!info)}
            aria-pressed={info}
            aria-label="Thông số ảnh"
            title="Thông số ảnh: prompt, model, seed... (phím i)"
          >
            <Info />
          </Button>
          {open && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onFavorite(open)}
              aria-pressed={fav}
              aria-label={fav ? 'Bỏ yêu thích' : 'Yêu thích'}
              title={`${fav ? 'Bỏ yêu thích' : 'Yêu thích'} (phím f)`}
            >
              <Star className={fav ? 'fill-amber-400 text-amber-400' : ''} />
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={del} aria-label="Xoá ảnh" title="Xoá ảnh" className="hover:text-destructive">
            <Trash2 />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
