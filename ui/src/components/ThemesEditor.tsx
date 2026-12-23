import { BookOpen, FolderOpen, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { resetThemes, revealConfig, saveThemes } from '@/lib/comfy'
import type { AdultDict, AdultTheme, AppConfig, ThemePart, ThemeParts } from '@/lib/graph'
import { dictErrors } from '@/lib/random'

export type ThemesProps = { defaults: AdultDict; edited: boolean; onSave: (d: AdultDict | null) => void }
type Props = ThemesProps & { cfg: AppConfig }

/** What a theme can describe itself (then not drawn at random): a builder, or builder.attr. */
const PARTS: [string, string][] = [
  ['outfit', 'Trang phục'],
  ['scene.place', 'Địa điểm'],
  ['scene.pose', 'Tư thế'],
  ['scene.action', 'Hành động'],
  ['scene.weather', 'Thời tiết'],
]

type Tab = 'themes' | keyof ThemeParts
const TABS: [Tab, string][] = [
  ['themes', 'Chủ đề cố định'],
  ['state', 'Trạng thái'],
  ['place', 'Nơi chốn'],
  ['pose', 'Tư thế'],
  ['detail', 'Chi tiết'],
]
const NO_PARTS: ThemeParts = { state: [], place: [], pose: [], detail: [] }

const dictOf = (cfg: AppConfig): AdultDict => ({ themes: cfg.adult_themes ?? [], parts: cfg.adult_parts ?? NO_PARTS })
const tidy = (s: string) =>
  s
    .replace(/\s*\n\s*/g, ' ')
    .replace(/,\s*$/, '')
    .trim()
const clean = (d: AdultDict): AdultDict => ({
  themes: d.themes.map((t) => ({ ...t, label: t.label.trim(), tags: tidy(t.tags) })),
  parts: Object.fromEntries(
    Object.entries(d.parts).map(([g, list]) => [g, (list as ThemePart[]).map((p) => ({ ...p, label: p.label.trim(), tags: tidy(p.tags) }))]),
  ) as ThemeParts,
})
const same = (a: AdultDict, b: AdultDict) => JSON.stringify(a) === JSON.stringify(b)
/** "bed, water" ⇄ ['bed', 'water']; an empty list is left out */
const kindsText = (k?: string[]) => (k ?? []).join(', ')
const kindsOf = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
const newId = () => `t${Date.now().toString(36)}`

/** Settings section: what the 18+ dictionary holds, and a button opening it. */
export function ThemesEditor(props: Props) {
  const { themes, parts } = dictOf(props.cfg)
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby="themes-title">
      <div>
        <h2 id="themes-title" className="font-medium">
          Từ điển chủ đề 18+
        </h2>
        <p className="text-muted-foreground text-xs">
          {themes.length} chủ đề cố định; Tự ghép từ {parts.state.length} trạng thái, {parts.place.length} nơi chốn, {parts.pose.length} tư thế,{' '}
          {parts.detail.length} chi tiết. <span className="text-foreground">{props.edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng file gốc.'}</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <ThemesDialog {...props}>
          <Button variant="outline">
            <BookOpen /> Mở từ điển
          </Button>
        </ThemesDialog>
        <Button variant="ghost" onClick={() => revealConfig('adult_themes').catch((e: Error) => toast.error(e.message))} title="config/adult_themes.json">
          <FolderOpen /> Mở file trong Finder
        </Button>
        {props.edited && (
          <Button
            variant="ghost"
            onClick={() => revealConfig('themes_user').catch((e: Error) => toast.error(e.message))}
            title="user/default/xianxia_themes.json: bản sửa trong app, được dùng thay file gốc"
          >
            <FolderOpen /> Mở bản đã sửa
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        File gốc: <code>config/adult_themes.json</code>. Sửa xong tải lại trang là áp dụng
        {props.edited ? ', trừ khi đang dùng bản đã sửa trong app (bấm Khôi phục mặc định trong từ điển để quay về file gốc).' : '.'}
      </p>
    </section>
  )
}

/** Review and edit the 18+ dictionary (fixed themes and Tự ghép pieces) in a dialog. `children`: the button that opens it. */
export function ThemesDialog({ cfg, defaults, edited, onSave, children }: Props & { children: ReactNode }) {
  const current = dictOf(cfg)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<AdultDict>(current)
  const [tab, setTab] = useState<Tab>('themes')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const errors = dictErrors(clean(draft))
  const dirty = !same(clean(draft), current)
  const q = query.trim().toLowerCase()
  const match = (x: { label: string; tags: string }) => !q || `${x.label} ${x.tags}`.toLowerCase().includes(q)

  // every opening starts from what is in use: closing without saving drops the draft
  const onOpen = (o: boolean) => {
    if (o) (setDraft(current), setQuery(''))
    setOpen(o)
  }
  const setThemes = (themes: AdultTheme[]) => setDraft({ ...draft, themes })
  const patchTheme = (i: number, p: Partial<AdultTheme>) => setThemes(draft.themes.map((t, j) => (j === i ? { ...t, ...p } : t)))
  const toggle = (i: number, part: string, on: boolean) => {
    const r = draft.themes[i].replaces ?? []
    patchTheme(i, { replaces: on ? [...r, part] : r.filter((x) => x !== part) })
  }
  const setGroup = (g: keyof ThemeParts, list: ThemePart[]) => setDraft({ ...draft, parts: { ...draft.parts, [g]: list } })
  const patchPart = (g: keyof ThemeParts, i: number, p: Partial<ThemePart>) =>
    setGroup(
      g,
      draft.parts[g].map((x, j) => (j === i ? { ...x, ...p } : x)),
    )

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true)
    try {
      await work()
      toast.success(ok)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      const d = clean(draft)
      await saveThemes(d)
      setDraft(d)
      onSave(d)
    }, 'Đã lưu từ điển 18+')
  const restore = () =>
    run(async () => {
      await resetThemes()
      setDraft(defaults)
      onSave(null)
    }, 'Đã khôi phục file gốc')
  const add = () => {
    setQuery('')
    if (tab === 'themes') setThemes([...draft.themes, { id: newId(), label: '', tags: '', replaces: ['outfit', 'scene.pose', 'scene.action'], reveal: false }])
    else setGroup(tab, [...draft.parts[tab], { id: newId(), label: '', tags: '', ...(tab === 'place' ? { kind: ['indoor'] } : {}) }])
  }
  const count = (t: Tab) => (t === 'themes' ? draft.themes.length : draft.parts[t].length)
  const kinds = [...new Set(draft.parts.place.flatMap((p) => p.kind ?? []))]
  const counts = cfg.fields.find((f) => f.id === 'girls')?.options ?? []

  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-3xl">
        <div className="pr-8">
          <DialogTitle className="text-base">Từ điển chủ đề 18+</DialogTitle>
          <DialogDescription className="text-xs">
            {tab === 'themes'
              ? 'Chủ đề cố định: tag đứng đầu prompt cảnh; phần đánh dấu "tự mô tả" thì không bốc ngẫu nhiên; "Độ hở" tắt tag của thanh độ gợi cảm.'
              : `Tự ghép: mỗi ảnh một trạng thái + một nơi chốn + một tư thế hợp với nơi đó + 0–2 chi tiết. Nơi chốn có "loại" (${kinds.join(', ')}); mục khác ghi "hợp với" loại nào (để trống: mọi nơi).`}{' '}
            Nhân vật luôn là người trưởng thành, danh sách chặn vẫn áp cho mọi prompt. {edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng file gốc.'}
          </DialogDescription>
        </div>
        <div className="flex flex-wrap gap-1" role="tablist">
          {TABS.map(([id, label]) => (
            <Button key={id} role="tab" aria-selected={tab === id} size="sm" variant={tab === id ? 'secondary' : 'ghost'} onClick={() => setTab(id)}>
              {label} <span className="text-muted-foreground tabular-nums">{count(id)}</span>
            </Button>
          ))}
        </div>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input className="pl-8" placeholder="Tìm theo tên hoặc tag" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm trong từ điển" />
        </div>

        <ol className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
          {tab === 'themes'
            ? draft.themes.map(
                (t, i) =>
                  match(t) && (
                    <li key={t.id} className="space-y-1.5 rounded-md border p-2.5">
                      <Row
                        label={t.label}
                        tags={t.tags}
                        onLabel={(label) => patchTheme(i, { label })}
                        onTags={(tags) => patchTheme(i, { tags })}
                        onDelete={() => setThemes(draft.themes.filter((_, j) => j !== i))}
                      />
                      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span>Tự mô tả:</span>
                        {PARTS.map(([part, label]) => (
                          <label key={part} className="flex cursor-pointer items-center gap-1">
                            <input
                              type="checkbox"
                              className="accent-primary size-3.5"
                              checked={(t.replaces ?? []).includes(part)}
                              onChange={(e) => toggle(i, part, e.target.checked)}
                            />
                            {label}
                          </label>
                        ))}
                        <label className="flex items-center gap-1" title="Số người chủ đề cần; Theo form: dùng số người đang chọn">
                          Số người
                          <select
                            className="bg-background rounded border px-1 py-0.5"
                            value={t.girls ?? ''}
                            onChange={(e) => patchTheme(i, { girls: e.target.value || undefined })}
                          >
                            <option value="">Theo form</option>
                            {counts.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex cursor-pointer items-center gap-1" title="Tắt tag của thanh độ gợi cảm: chủ đề tự đặt mức hở">
                          <input
                            type="checkbox"
                            className="accent-primary size-3.5"
                            checked={t.reveal === false}
                            onChange={(e) => patchTheme(i, { reveal: e.target.checked ? false : undefined })}
                          />
                          Độ hở
                        </label>
                      </div>
                    </li>
                  ),
              )
            : draft.parts[tab].map(
                (p, i) =>
                  match(p) && (
                    <li key={p.id} className="space-y-1.5 rounded-md border p-2.5">
                      <Row
                        label={p.label}
                        tags={p.tags}
                        onLabel={(label) => patchPart(tab, i, { label })}
                        onTags={(tags) => patchPart(tab, i, { tags })}
                        onDelete={() =>
                          setGroup(
                            tab,
                            draft.parts[tab].filter((_, j) => j !== i),
                          )
                        }
                      />
                      <label className="text-muted-foreground flex items-center gap-2 text-xs">
                        <span className="w-16 shrink-0">{tab === 'place' ? 'Loại' : 'Hợp với'}</span>
                        <Input
                          className="h-7 text-xs"
                          placeholder={tab === 'place' ? 'vd: bed, indoor' : 'để trống: mọi nơi; vd: water'}
                          value={kindsText(tab === 'place' ? p.kind : p.on)}
                          onChange={(e) => {
                            const k = kindsOf(e.target.value)
                            const key = tab === 'place' ? 'kind' : 'on'
                            patchPart(tab, i, { [key]: k.length ? k : undefined })
                          }}
                        />
                      </label>
                    </li>
                  ),
              )}
        </ol>

        {errors.length > 0 && (
          <ul className="text-destructive max-h-20 space-y-0.5 overflow-y-auto text-xs" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button variant="outline" onClick={add}>
            <Plus /> Thêm {TABS.find(([id]) => id === tab)![1].toLowerCase()}
          </Button>
          {edited && (
            <Button variant="ghost" onClick={restore} disabled={busy}>
              <RotateCcw /> Khôi phục mặc định
            </Button>
          )}
          <span className="flex-1" />
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(current)} disabled={busy}>
              Bỏ thay đổi
            </Button>
          )}
          <Button onClick={save} disabled={busy || !dirty || errors.length > 0}>
            Lưu
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Name, tags and delete of one dictionary entry. */
function Row({
  label,
  tags,
  onLabel,
  onTags,
  onDelete,
}: {
  label: string
  tags: string
  onLabel: (s: string) => void
  onTags: (s: string) => void
  onDelete: () => void
}) {
  return (
    <div className="flex items-center gap-2">
      <Input aria-label="Tên" placeholder="Tên" className="h-8 w-48 shrink-0" value={label} onChange={(e) => onLabel(e.target.value)} />
      <Textarea
        aria-label={`Tag của ${label}`}
        placeholder="tag 1, tag 2, tag 3"
        className="min-h-8 py-1.5 text-xs [field-sizing:content]"
        rows={1}
        value={tags}
        onChange={(e) => onTags(e.target.value)}
      />
      <Button variant="ghost" size="icon" className="size-8" aria-label={`Xoá ${label}`} onClick={onDelete}>
        <Trash2 />
      </Button>
    </div>
  )
}
