import { Check, ChevronDown, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { FieldRenderer } from '@/components/FieldRenderer'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toggleOn, type AppConfig, type Values } from '@/lib/graph'
import { revealOf } from '@/lib/reveal'
import { dropDups, markTags, stripFace } from '@/lib/prompt'

/** Pill that opens a small menu. Children get `close` so picking an option shuts it. */
export function Chip({
  icon,
  label,
  title,
  wide,
  children,
}: {
  icon?: ReactNode
  label: ReactNode
  title: string
  wide?: boolean
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        title={title}
        className="bg-secondary/60 hover:bg-secondary data-[state=open]:bg-secondary flex h-8 max-w-60 items-center gap-1.5 rounded-full border px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0"
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown className="text-muted-foreground -mr-1 !size-3.5" />
      </PopoverTrigger>
      <PopoverContent className={wide ? 'w-[min(24rem,calc(100vw-1rem))]' : undefined} aria-label={title}>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

/** One choice inside a Chip menu. */
export function Option({ on, onClick, children, hint }: { on?: boolean; onClick: () => void; children: ReactNode; hint?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none transition hover:bg-secondary focus-visible:bg-secondary ${on ? 'text-foreground' : 'text-foreground/85'}`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {hint && <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{hint}</span>}
      <Check className={`text-primary size-4 shrink-0 ${on ? '' : 'invisible'}`} />
    </button>
  )
}

export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <p className="text-muted-foreground px-2 pt-2 pb-1 text-[0.7rem] font-medium tracking-wide uppercase">{children}</p>
)

/** The page's main action, also on Cmd/Ctrl+Enter. */
export function RunButton({ label, icon, onClick, disabled }: { label: string; icon?: ReactNode; onClick: () => void; disabled?: boolean }) {
  const ref = useRef({ onClick, disabled })
  useEffect(() => {
    ref.current = { onClick, disabled }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // held keys would queue a batch per repeat; a dialog open on top owns the keyboard
      if (e.repeat || document.querySelector('[role=dialog]')) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !ref.current.disabled) {
        e.preventDefault()
        ref.current.onClick()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
  return (
    <Button className="h-9 gap-2 px-4 font-semibold" onClick={onClick} disabled={disabled} title={`${label} (${mac ? '⌘' : 'Ctrl'}+Enter)`}>
      {icon}
      {label}
      <span className="kbd hidden sm:inline">{mac ? '⌘' : 'Ctrl'} ↵</span>
    </Button>
  )
}

/** Big description box + a row of chips and actions: the one input area of a page. */
/**
 * A prompt textarea that marks, behind the text, tags `settled` already holds (amber) and face tags that would
 * override the character (dotted underline), with a line under it to drop either. Both undo from the toast.
 * `text` = classes laying out the text, shared by the textarea and the highlight under it; `box` = textarea-only.
 */
export function PromptBox({
  value,
  onChange,
  settled,
  placeholder,
  id,
  text,
  box,
  note,
  dupHint,
}: {
  value: string
  onChange: (v: string) => void
  settled: Set<string>
  placeholder: string
  id?: string
  text: string
  box: string
  /** classes of the line under the box */
  note: string
  /** where the repeats come from, as a tooltip */
  dupHint: string
}) {
  const back = useRef<HTMLDivElement>(null)
  const marks = markTags(value, settled)
  const dups = marks.filter((m) => m.dup).length
  const faces = marks.filter((m) => m.face).length
  const rewrite = (next: string, msg: string) => {
    onChange(next)
    toast.success(msg, { action: { label: 'Hoàn tác', onClick: () => onChange(value) } })
  }
  const layout = `${text} [overflow-wrap:break-word] whitespace-pre-wrap [scrollbar-gutter:stable]`
  return (
    <>
      <div className="relative">
        <div ref={back} aria-hidden className={`${layout} pointer-events-none absolute inset-0 overflow-hidden text-transparent`}>
          {marks.map((m, i) => (
            <span
              key={i}
              className={`${m.dup ? 'rounded-sm bg-amber-400/25' : ''} ${m.face ? 'underline decoration-sky-400 decoration-dotted decoration-2 underline-offset-4' : ''}`}
            >
              {m.text}
            </span>
          ))}
          {'\u200b'}
        </div>
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => back.current && (back.current.scrollTop = e.currentTarget.scrollTop)}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`${layout} ${box} relative bg-transparent`}
        />
      </div>
      {(dups > 0 || faces > 0) && (
        <div className={`text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${note}`}>
          {dups > 0 && (
            <span className="flex items-center gap-1.5" title={`${dupHint} Khi gửi đi chỉ giữ một lần.`}>
              <span className="rounded-sm bg-amber-400/25 px-1 text-amber-200">{dups} từ trùng</span> với cài đặt
              <button
                className="text-foreground underline-offset-2 hover:underline"
                onClick={() => rewrite(dropDups(value, settled), `Đã bỏ ${dups} từ trùng`)}
              >
                Bỏ trùng
              </button>
            </span>
          )}
          {faces > 0 && (
            <span className="flex items-center gap-1.5" title="Tóc, mắt, mặt, da, tuổi: prompt chép trên mạng hay có, sẽ đè lên nhân vật đang chọn">
              <span className="underline decoration-sky-400 decoration-dotted decoration-2 underline-offset-4">{faces} từ về khuôn mặt</span>
              <button
                className="text-foreground underline-offset-2 hover:underline"
                onClick={() => {
                  const r = stripFace(value)
                  rewrite(r.text, `Đã lọc: ${r.removed.join(', ')}`)
                }}
              >
                Lọc mặt
              </button>
            </span>
          )}
        </div>
      )}
    </>
  )
}

export function Composer({
  value,
  onChange,
  placeholder,
  settled,
  children,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  /** tags the rest of the form already sends: marks repeats and face tags in the text (Tạo ảnh only) */
  settled?: Set<string>
  children: ReactNode
}) {
  const text = 'block w-full px-4 pt-3 pb-1 text-[0.95rem] leading-relaxed'
  const box = 'placeholder:text-muted-foreground/70 max-h-60 min-h-20 resize-y outline-none [field-sizing:content]'
  return (
    <div className="bg-card focus-within:ring-ring/40 rounded-xl border shadow-sm transition focus-within:ring-2">
      {settled ? (
        <PromptBox
          value={value}
          onChange={onChange}
          settled={settled}
          placeholder={placeholder}
          text={text}
          box={box}
          note="px-4 pb-1"
          dupHint="Nhân vật, bộ đồ, gợi ý cảnh, style hoặc chính ô này đã có."
        />
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={3}
          aria-label={placeholder}
          className={`${text} ${box} bg-transparent`}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 px-3 pt-1 pb-3">{children}</div>
    </div>
  )
}

/** Grid of square Tiles; the open tile's panel spans the full width under them. */
export function TileGrid({ min = '8rem', children }: { min?: string; children: ReactNode }) {
  return (
    <div className="tile-grid grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${min}, 1fr))` }}>
      {children}
    </div>
  )
}

/** Square button showing a setting and what it holds; its controls open in a panel below the TileGrid, or in a dialog (`modal`). */
export function Tile({
  id,
  icon,
  title,
  summary,
  active,
  open,
  onToggle,
  modal,
  children,
}: {
  id: string
  icon?: ReactNode
  title: string
  summary?: ReactNode
  /** something is set here: a dot and a tinted border */
  active?: boolean
  open: boolean
  onToggle: () => void
  /** controls in a dialog over the page instead of a panel under the grid */
  modal?: boolean
  children: ReactNode
}) {
  const panel = `${id}-panel`
  return (
    <>
      <button
        id={id}
        type="button"
        aria-expanded={open}
        aria-controls={modal ? undefined : panel}
        aria-haspopup={modal ? 'dialog' : undefined}
        onClick={onToggle}
        className={`tile flex aspect-square min-w-0 scroll-mt-4 flex-col justify-between rounded-xl border p-3 text-left transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          open
            ? 'border-primary bg-primary/10'
            : active
              ? 'border-primary/40 bg-card hover:bg-muted/40'
              : 'bg-card hover:border-foreground/25 hover:bg-muted/40'
        }`}
      >
        <span className={`flex items-start justify-between [&_svg]:size-5 ${open || active ? 'text-primary' : 'text-muted-foreground'}`}>
          {icon ?? <span />}
          {active && <span className="bg-primary mt-1 size-2 shrink-0 rounded-full" aria-hidden />}
        </span>
        <span className="min-w-0">
          <span className="block text-sm leading-tight font-medium">{title}</span>
          <span className="text-muted-foreground mt-1 line-clamp-2 text-xs leading-snug break-words">{summary || 'Chưa chọn'}</span>
        </span>
      </button>
      {modal ? (
        <Dialog open={open} onOpenChange={(o) => !o && onToggle()}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" aria-describedby={undefined}>
            <DialogTitle className="flex items-center gap-2 pr-8 text-base">
              <span className="text-primary [&_svg]:size-4">{icon}</span>
              {title}
            </DialogTitle>
            <div className="space-y-3">{children}</div>
          </DialogContent>
        </Dialog>
      ) : (
        open && (
          // order-last: below every tile of the grid, whatever row this tile sits in
          <div id={panel} role="region" aria-labelledby={id} className="tile-panel bg-card order-last col-span-full space-y-3 rounded-xl border p-4">
            <div className="flex items-center gap-2">
              <span className="text-primary [&_svg]:size-4">{icon}</span>
              <h3 className="flex-1 text-sm font-medium">{title}</h3>
              <Button variant="ghost" size="icon" className="size-7" onClick={onToggle} aria-label={`Đóng ${title}`}>
                <X />
              </Button>
            </div>
            {children}
          </div>
        )
      )}
    </>
  )
}

/** Reveal level: tier buttons, slider + free number, weight strength, and the resulting prompt weight. */
export function LevelPicker({
  cfg,
  values,
  setValues,
  editTier,
}: {
  cfg: AppConfig
  values: Values
  setValues: (v: Values) => void
  /** save new tags for a reveal tier (for every page and browser); without it the tags only show */
  editTier?: (i: number, tags: string) => Promise<void>
}) {
  const level = cfg.fields.find((f) => f.id === 'level')
  const gain = cfg.fields.find((f) => f.id === 'reveal_gain')
  if (!level) return null
  const scale = revealOf(cfg)
  const g = Number(values.reveal_gain ?? scale.gainDefault)
  const w = scale.weight(Number(values.level), g)
  const cap = scale.cfg.base_cap
  const toggle = cfg.toggles.find((t) => t.id === 'reveal')
  const on = !toggle || toggleOn(toggle, values)
  const sw = toggle && (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label htmlFor="toggle.reveal">{toggle.label}</Label>
        {toggle.hint && <p className="text-muted-foreground text-xs">{toggle.hint}</p>}
      </div>
      <Switch id="toggle.reveal" checked={on} onCheckedChange={(v) => setValues({ ...values, 'toggle.reveal': v })} />
    </div>
  )
  if (!on) return sw
  return (
    <div className="space-y-4">
      {sw}
      <FieldRenderer cfg={cfg} field={level} value={Number(values.level)} onChange={(v) => setValues({ ...values, level: v })} />
      {gain && <FieldRenderer cfg={cfg} field={gain} value={g} onChange={(v) => setValues({ ...values, reveal_gain: v })} />}
      <p className="text-muted-foreground text-xs tabular-nums">
        Trọng số vào prompt: <span className={w > 1.5 ? 'font-medium text-amber-400' : 'text-foreground font-medium'}>{w.toFixed(2)}</span>
        {w >= scale.cfg.max_weight && ` (đã chạm trần ${scale.cfg.max_weight}: tăng mức không mạnh thêm)`}
        {w > 1.5 && ' (cao: trên ~2 ảnh dễ vỡ, cháy màu)'}
      </p>
      {w > cap && (
        <p className="text-muted-foreground text-xs">
          Bối cảnh được giữ: lượt vẽ bố cục chỉ dùng {cap}, phần mạnh hơn áp ở bước phóng to. Vì vậy ảnh Nháp hở ít hơn; bấm Hoàn thiện trên ảnh đó để ra đủ
          mức.
        </p>
      )}
      {(() => {
        const i = scale.tierOf(Number(values.level))
        const t = scale.tiers[i]
        // keyed by tier and saved text: moving to another tier, or a save, starts a fresh draft
        return (
          <TierTags key={`${i}:${t.tags}`} index={i} label={t.label} range={scale.range(i)} last={i === scale.tierCount - 1} tags={t.tags} onSave={editTier} />
        )
      })()}
    </div>
  )
}

/** The prompt tags of the reveal tier in use, editable on the spot. */
function TierTags({
  index,
  label,
  range: [lo, hi],
  last,
  tags,
  onSave,
}: {
  index: number
  label: string
  range: [number, number]
  last: boolean
  tags: string
  onSave?: (i: number, tags: string) => Promise<void>
}) {
  const [draft, setDraft] = useState(tags)
  const [busy, setBusy] = useState(false)
  const clean = draft.replace(/\s*\n\s*/g, ' ').trim()
  const dirty = clean !== tags
  const save = async () => {
    setBusy(true)
    try {
      await onSave!(index, clean)
      toast.success(`Đã lưu bậc "${label}"`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-1.5 border-t pt-3">
      <p className="text-xs">
        <span className="font-medium">
          Bậc {index} · {label}
        </span>{' '}
        <span className="text-muted-foreground tabular-nums">
          (mức {lo}–{hi}
          {last && '+'})
        </span>
      </p>
      {onSave ? (
        <>
          <Textarea
            aria-label={`Tag bậc ${label}`}
            rows={3}
            className="text-xs leading-relaxed"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="tag 1, tag 2, tag 3"
          />
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground mr-auto text-xs">Tiếng Anh. Áp cho mọi ảnh ở bậc này.</p>
            {dirty && (
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setDraft(tags)} disabled={busy} title="Bỏ thay đổi">
                <Undo2 />
              </Button>
            )}
            <Button size="sm" className="h-7" onClick={save} disabled={busy || !dirty || !clean}>
              Lưu bậc này
            </Button>
          </div>
        </>
      ) : (
        <p className="text-muted-foreground text-xs leading-relaxed">{tags}</p>
      )}
    </div>
  )
}

/** One-of-a-few choice as a row of pills. */
export function Pills<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: ReactNode; title?: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-muted-foreground mr-1 text-sm">{label}</span>
      {options.map((o) => (
        <button
          key={String(o.value)}
          aria-pressed={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`rounded-full border px-3 py-1 text-sm tabular-nums transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            value === o.value ? 'border-primary bg-primary/15' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
