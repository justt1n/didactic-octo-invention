import { Check, Loader2, Maximize2, RotateCcw, Star, Trash2, Wand2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { stageOf, type Job } from '@/components/LiveBar'
import { viewUrl } from '@/lib/comfy'
import { aspectOf, type AppConfig } from '@/lib/graph'

export type GridSize = 's' | 'm' | 'l'
const COLS: Record<GridSize, string> = {
  s: 'grid-cols-[repeat(auto-fill,minmax(140px,1fr))]',
  m: 'grid-cols-[repeat(auto-fill,minmax(210px,1fr))]',
  l: 'grid-cols-[repeat(auto-fill,minmax(320px,1fr))]',
}

type Props = {
  cfg: AppConfig
  /** newest first; queued / running / done / error all show as cards */
  jobs: Job[]
  /** live latent preview of the running job */
  preview: string | null
  size: GridSize
  favorites?: string[]
  /** file shown as picked (character candidates) */
  selected?: string
  caption?: (j: Job) => string
  onOpen: (j: Job) => void
  onCancel: (j: Job) => void
  onDismiss: (j: Job) => void
  onFavorite?: (file: string) => void
  /** delete the image file (asks first) */
  onDelete?: (file: string) => void
  onFinish?: (j: Job) => void
  onReuse?: (j: Job) => void
  /** label of the reuse button when it does something else (e.g. take the image as the new source) */
  reuseLabel?: string
  /** separate zoom button, for grids where a click picks instead of opening */
  onZoom?: (file: string) => void
  empty: ReactNode
}

const iconBtn =
  'grid size-8 place-items-center rounded-full bg-black/55 text-white/90 backdrop-blur transition hover:bg-black/75 outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function ResultGrid({ cfg, jobs, preview, size, favorites = [], selected, caption, onOpen, onCancel, onDismiss, onFavorite, onDelete, onFinish, onReuse, reuseLabel = 'Dùng lại thông số', onZoom, empty }: Props) {
  if (!jobs.length) return <div className="text-muted-foreground rounded-lg border border-dashed px-6 py-16 text-center text-sm">{empty}</div>

  return (
    <div className={`grid items-start gap-3 ${COLS[size]}`}>
      {jobs.map((j) => {
        const file = j.images[0]
        const fav = !!file && favorites.includes(file)
        const draft = j.params['toggle.hires'] === false
        const pct = j.status === 'running' && j.max ? (100 * (j.value ?? 0)) / j.max : 0
        const label = caption?.(j)
        return (
          <figure key={j.id} className="group space-y-1.5">
            <div
              className={`bg-muted relative overflow-hidden rounded-lg transition ${
                file && file === selected ? 'ring-primary ring-2 ring-offset-2 ring-offset-background' : 'ring-1 ring-border hover:ring-foreground/30'
              }`}
              style={{ aspectRatio: aspectOf(cfg, j.params) }}
            >
              {j.status === 'done' && file ? (
                <button
                  className={`block size-full outline-none focus-visible:ring-3 focus-visible:ring-ring/60 ${onZoom ? 'cursor-pointer' : 'cursor-zoom-in'}`}
                  onClick={() => onOpen(j)}
                  aria-label={onZoom ? 'Chọn ảnh này' : 'Xem ảnh'}
                  aria-pressed={onZoom ? file === selected : undefined}
                >
                  <img src={viewUrl(file, true)} alt="" loading="lazy" className="size-full object-cover" />
                </button>
              ) : j.status === 'running' ? (
                <>
                  {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <Loader2 className="text-muted-foreground absolute inset-0 m-auto size-6 animate-spin" />}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2.5 pt-6 pb-2 text-xs text-white/90">{stageOf(cfg, j)}</div>
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                    <div className="bg-primary h-full transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                </>
              ) : j.status === 'queued' ? (
                <span className="text-muted-foreground absolute inset-0 grid place-items-center text-xs">Đang chờ</span>
              ) : (
                <span className="text-destructive absolute inset-0 grid place-items-center p-3 text-center text-xs" title={j.error}>
                  Lỗi: {j.error?.slice(0, 120)}
                </span>
              )}

              {/* badges */}
              {j.status === 'done' && draft && (
                <span className="absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] text-white/85">Nháp</span>
              )}
              {file && file === selected && <Check className="bg-primary text-primary-foreground absolute top-2 right-2 size-6 rounded-full p-1 shadow" aria-hidden />}
              {fav && file !== selected && <Star className="absolute top-2 right-2 size-4 fill-amber-400 text-amber-400 drop-shadow" aria-label="Yêu thích" />}

              {/* actions */}
              <div className="absolute right-2 bottom-2 flex gap-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                {j.status === 'done' && file && (
                  <>
                    {onFinish && draft && (
                      <button className={iconBtn} onClick={() => onFinish(j)} title="Hoàn thiện: hires + sửa mặt trên đúng ảnh này" aria-label="Hoàn thiện">
                        <Wand2 className="size-4" />
                      </button>
                    )}
                    {onReuse && (
                      <button className={iconBtn} onClick={() => onReuse(j)} title={reuseLabel} aria-label={reuseLabel}>
                        <RotateCcw className="size-4" />
                      </button>
                    )}
                    {onZoom && (
                      <button className={iconBtn} onClick={() => onZoom(file)} title="Xem to" aria-label="Xem to">
                        <Maximize2 className="size-4" />
                      </button>
                    )}
                    {onFavorite && (
                      <button className={iconBtn} onClick={() => onFavorite(file)} title={fav ? 'Bỏ yêu thích' : 'Yêu thích'} aria-label={fav ? 'Bỏ yêu thích' : 'Yêu thích'}>
                        <Star className={`size-4 ${fav ? 'fill-amber-400 text-amber-400' : ''}`} />
                      </button>
                    )}
                    {onDelete && (
                      <button
                        className={`${iconBtn} hover:text-red-400`}
                        onClick={() => confirm('Xoá hẳn ảnh này khỏi máy?') && onDelete(file)}
                        title="Xoá ảnh"
                        aria-label="Xoá ảnh"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </>
                )}
                {(j.status === 'queued' || j.status === 'running') && (
                  <button className={iconBtn} onClick={() => onCancel(j)} title="Huỷ" aria-label="Huỷ ảnh này">
                    <X className="size-4" />
                  </button>
                )}
                {j.status === 'error' && (
                  <button className={iconBtn} onClick={() => onDismiss(j)} title="Ẩn" aria-label="Ẩn ảnh lỗi">
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
            {label && <figcaption className="text-muted-foreground truncate px-0.5 text-xs">{label}</figcaption>}
          </figure>
        )
      })}
    </div>
  )
}
