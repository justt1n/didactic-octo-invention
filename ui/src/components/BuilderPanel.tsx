import { Eraser, ImageIcon, Loader2, PencilLine, RotateCcw } from 'lucide-react'
import { createContext, useContext, useState } from 'react'
import { toast } from 'sonner'
import { Tile, TileGrid } from '@/components/Controls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  applyBuilder,
  builderState,
  tagKey,
  type AppConfig,
  type Builder,
  type BuilderAttr,
  type BuilderState,
  type TagsOverride,
  type Values,
} from '@/lib/graph'

/** Editing the prompt text behind the options; provided by the app, absent where editing is not offered. */
export type TagEdit = {
  /** app.json's own builders, to tell edited text from the shipped one and to restore it */
  defaults: Record<string, Builder>
  override: TagsOverride | null
  save: (next: TagsOverride) => Promise<void>
}
export const TagEditContext = createContext<TagEdit | null>(null)

/** Illustrations of the options, shown on hover; provided by the app. */
export type Previews = {
  /** an option's own illustration, else a library image made with it (own: false), else null */
  of: (b: string, attr: string, option: string) => { url: string; own: boolean } | null
  /** queue illustrations for an attribute's options (only those without one, or all again) */
  generate: (b: string, attr: string, onlyMissing: boolean) => void
  /** illustrations queued and not done yet */
  pending: number
}
export const PreviewContext = createContext<Previews | null>(null)

const clean = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim()

type Props = {
  cfg: AppConfig
  /** builder id in app.json ("character" / "outfit" / "scene") */
  b: string
  values: Values
  setValues: (v: Values) => void
  extraLabel?: string
  extraPlaceholder?: string
  /** free text first and larger (scene / pose ideas), chips below as suggestions */
  extraFirst?: boolean
  /** attribute rows only: the free text is edited elsewhere (the page's main box) */
  noExtra?: boolean
}

/**
 * Attribute picker as square tiles: one per attribute with what is picked, chips only for the open one.
 * The builder writes the composed English prompt into its target value.
 */
export function BuilderPanel({ cfg, b, values, setValues, extraLabel = 'Mô tả thêm', extraPlaceholder, extraFirst, noExtra }: Props) {
  const builder = cfg.builders[b]
  const st = builderState(cfg.builders, b, values)
  const [openAttr, setOpenAttr] = useState<string | null>(null)
  const [showPrompt, setShowPrompt] = useState(false)
  const edit = useContext(TagEditContext)
  const previews = useContext(PreviewContext)
  // the attribute whose options' prompt text is being edited
  const [editing, setEditing] = useState<string | null>(null)
  const update = (next: BuilderState) => setValues(applyBuilder(cfg.builders, b, values, next))

  const toggle = (attr: string, id: string, multi?: boolean) => {
    const cur = (st[attr] ?? '').split(',').filter(Boolean)
    const next = multi ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : cur[0] === id ? [] : [id]
    update({ ...st, [attr]: next.join(',') })
    // single choice: picking closes the row so the next attribute is one click away
    if (!multi && next.length) setOpenAttr(null)
  }
  const picks = builder.attrs.filter((a) => st[a.id]).length

  const extra = (
    <div className="space-y-1.5">
      <Label htmlFor={`extra-${b}`}>{extraLabel}</Label>
      <Textarea
        id={`extra-${b}`}
        rows={extraFirst ? 4 : 2}
        value={st.extra ?? ''}
        placeholder={extraPlaceholder}
        onChange={(e) => update({ ...st, extra: e.target.value })}
      />
      <p className="text-muted-foreground text-xs">Tiếng Anh, các ý cách nhau bằng dấu phẩy (model không hiểu tiếng Việt).</p>
    </div>
  )

  return (
    <div className="space-y-3">
      {extraFirst && !noExtra && extra}

      <TileGrid min="6.5rem">
        {builder.attrs.map((a) => {
          const picked = (st[a.id] ?? '').split(',').filter(Boolean)
          const summary = picked
            .map((id) => a.options.find((o) => o.id === id)?.label)
            .filter(Boolean)
            .join(', ')
          const open = openAttr === a.id
          return (
            <Tile
              key={a.id}
              id={`attr-${b}-${a.id}`}
              title={a.label}
              summary={summary || '—'}
              active={!!summary}
              open={open}
              onToggle={() => setOpenAttr(open ? null : a.id)}
            >
              <div className="flex items-start gap-2">
                <p className="text-muted-foreground flex-1 text-xs">
                  {a.multi && 'Chọn nhiều. '}
                  {a.hint}
                </p>
                {previews && editing !== a.id && <IllustrateButton b={b} attr={a} previews={previews} />}
                {edit && editing !== a.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground -mt-1 h-7 px-2"
                    onClick={() => setEditing(a.id)}
                    title="Sửa đoạn prompt tiếng Anh của từng lựa chọn"
                  >
                    <PencilLine /> Sửa prompt ẩn
                  </Button>
                )}
              </div>
              {edit && editing === a.id ? (
                <TagEditor key={a.id} b={b} attr={a} edit={edit} onDone={() => setEditing(null)} />
              ) : (
                <TooltipProvider delayDuration={250}>
                  <div className="flex flex-wrap gap-1.5">
                    {a.options.map((o) => {
                      const on = picked.includes(o.id)
                      const pv = previews?.of(b, a.id, o.id)
                      return (
                        <Tooltip key={o.id}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggle(a.id, o.id, a.multi)}
                              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                on ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                              }`}
                            >
                              {pv?.own && <img src={pv.url} alt="" className="-ml-1.5 size-5 rounded object-cover object-top" />}
                              {o.label}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="block w-56 p-2 text-left">
                            {pv ? (
                              <img src={pv.url} alt={`Minh hoạ: ${o.label}`} className="mb-2 max-h-72 w-full rounded object-cover object-top" />
                            ) : (
                              <span className="bg-background/10 mb-2 flex h-20 flex-col items-center justify-center gap-1 rounded text-[0.7rem] opacity-70">
                                <ImageIcon className="size-4" /> Chưa có ảnh minh hoạ
                              </span>
                            )}
                            <span className="block text-xs font-medium">{o.label}</span>
                            <span className="block font-mono text-[0.7rem] leading-snug opacity-80">{o.tags || '(không thêm gì)'}</span>
                            {pv && !pv.own && <span className="mt-1 block text-[0.65rem] opacity-60">Ảnh trong thư viện có chọn mục này</span>}
                          </TooltipContent>
                        </Tooltip>
                      )
                    })}
                  </div>
                </TooltipProvider>
              )}
            </Tile>
          )
        })}
      </TileGrid>

      {!extraFirst && !noExtra && extra}

      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="text-muted-foreground h-7 px-2" onClick={() => setShowPrompt(!showPrompt)}>
          {showPrompt ? 'Ẩn prompt' : 'Xem prompt'}
        </Button>
        {picks > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-7 px-2"
            onClick={() => update({ extra: st.extra ?? '' })}
            title="Bỏ mọi lựa chọn, giữ mô tả tự do"
          >
            <Eraser /> Bỏ {picks} lựa chọn
          </Button>
        )}
      </div>
      {showPrompt && (
        <div className="space-y-2">
          <p className="bg-muted/40 rounded-md border px-3 py-2 font-mono text-xs leading-relaxed break-words">
            {String(values[builder.target] ?? '') || <span className="text-muted-foreground">(trống)</span>}
          </p>
          {edit && <BaseEditor key={builder.base ?? ''} b={b} builder={builder} edit={edit} />}
        </div>
      )}
    </div>
  )
}

/** The prompt text of every option of one attribute, saved for all images and saved characters. */
function TagEditor({ b, attr, edit, onDone }: { b: string; attr: BuilderAttr; edit: TagEdit; onDone: () => void }) {
  const shipped = (id: string) => edit.defaults[b]?.attrs.find((x) => x.id === attr.id)?.options.find((o) => o.id === id)?.tags ?? ''
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(attr.options.map((o) => [o.id, o.tags])))
  const [busy, setBusy] = useState(false)
  const dirty = attr.options.some((o) => clean(draft[o.id]) !== o.tags)
  const edited = attr.options.some((o) => o.tags !== shipped(o.id))

  const write = async (tagsOf: (id: string) => string, msg: string) => {
    const tags = { ...edit.override?.tags }
    for (const o of attr.options) {
      const k = tagKey(b, attr.id, o.id)
      const t = tagsOf(o.id)
      // only what differs from app.json is kept, so later app.json fixes still reach untouched options
      if (t === shipped(o.id)) delete tags[k]
      else tags[k] = t
    }
    setBusy(true)
    try {
      await edit.save({ ...edit.override, tags })
      toast.success(msg)
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-xs">
        Đoạn prompt tiếng Anh được thêm khi chọn mỗi lựa chọn. Lưu là áp cho mọi ảnh sau và mọi nhân vật, bộ đồ đã lưu có chọn nó.
      </p>
      <div className="space-y-1.5">
        {attr.options.map((o) => {
          const id = `tag-${b}-${attr.id}-${o.id}`
          const changed = clean(draft[o.id]) !== shipped(o.id)
          return (
            <div key={o.id} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
              <label htmlFor={id} className="flex items-center gap-1.5 truncate text-sm">
                {o.label}
                {changed && <span className="bg-primary size-1.5 shrink-0 rounded-full" title="Đã sửa so với mặc định" />}
              </label>
              <Input
                id={id}
                className="h-8 text-xs"
                value={draft[o.id]}
                onChange={(e) => setDraft({ ...draft, [o.id]: e.target.value })}
                placeholder="(trống: không thêm gì)"
              />
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="sm" disabled={busy || !dirty} onClick={() => write((id) => clean(draft[id]), `Đã lưu prompt "${attr.label}"`)}>
          Lưu
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onDone}>
          Huỷ
        </Button>
        {edited && (
          <Button variant="ghost" size="sm" className="ml-auto" disabled={busy} onClick={() => write(shipped, `Đã khôi phục prompt "${attr.label}"`)}>
            <RotateCcw /> Khôi phục mặc định
          </Button>
        )}
      </div>
    </div>
  )
}

/** The builder's always-on text, placed before every pick. */
function BaseEditor({ b, builder, edit }: { b: string; builder: Builder; edit: TagEdit }) {
  const shipped = edit.defaults[b]?.base ?? ''
  const [draft, setDraft] = useState(builder.base ?? '')
  const [busy, setBusy] = useState(false)
  const save = async (text: string) => {
    const base = { ...edit.override?.base }
    if (text === shipped) delete base[b]
    else base[b] = text
    setBusy(true)
    try {
      await edit.save({ ...edit.override, base })
      toast.success('Đã lưu prompt nền')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`base-${b}`} className="text-xs">
        Prompt nền <span className="text-muted-foreground font-normal">(luôn đứng đầu, trước mọi lựa chọn)</span>
      </Label>
      <div className="flex gap-2">
        <Input id={`base-${b}`} className="h-8 text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button size="sm" className="h-8" disabled={busy || clean(draft) === (builder.base ?? '')} onClick={() => save(clean(draft))}>
          Lưu
        </Button>
        {(builder.base ?? '') !== shipped && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={busy}
            onClick={() => save(shipped)}
            title="Khôi phục mặc định"
            aria-label="Khôi phục prompt nền mặc định"
          >
            <RotateCcw />
          </Button>
        )}
      </div>
    </div>
  )
}

/** Queue illustrations for an attribute: the missing ones, or all again when every option has one. */
function IllustrateButton({ b, attr, previews }: { b: string; attr: BuilderAttr; previews: Previews }) {
  const missing = attr.options.filter((o) => !previews.of(b, attr.id, o.id)?.own).length
  const n = missing || attr.options.length
  const minutes = Math.max(1, Math.round(n * 0.8))
  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-muted-foreground -mt-1 h-7 px-2"
      title={`${missing ? `Tạo ảnh minh hoạ cho ${missing} lựa chọn chưa có` : 'Tạo lại ảnh minh hoạ cho mọi lựa chọn'}: ${n} ảnh nháp, khoảng ${minutes} phút máy chạy`}
      onClick={() =>
        confirm(`Tạo ${n} ảnh minh hoạ "${attr.label}"? Khoảng ${minutes} phút máy chạy, xếp sau các ảnh đang chờ.`) &&
        previews.generate(b, attr.id, missing > 0)
      }
    >
      {previews.pending > 0 ? <Loader2 className="animate-spin" /> : <ImageIcon />}
      {missing ? `Tạo minh hoạ · ${missing}` : 'Tạo lại minh hoạ'}
    </Button>
  )
}
