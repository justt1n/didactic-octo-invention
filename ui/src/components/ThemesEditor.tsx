import { BookOpen, FolderOpen, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { resetThemes, revealConfig, saveThemes } from '@/lib/comfy'
import type { AdultTheme, AppConfig } from '@/lib/graph'
import { themeErrors } from '@/lib/random'

export type ThemesProps = { defaultThemes: AdultTheme[]; edited: boolean; onThemes: (t: AdultTheme[] | null) => void }
type Props = ThemesProps & { cfg: AppConfig }

/** What a theme can describe itself (then not drawn at random): a builder, or builder.attr. */
const PARTS: [string, string][] = [
  ['outfit', 'Trang phục'],
  ['scene.place', 'Địa điểm'],
  ['scene.pose', 'Tư thế'],
  ['scene.action', 'Hành động'],
  ['scene.weather', 'Thời tiết'],
]

const same = (a: AdultTheme[], b: AdultTheme[]) => JSON.stringify(a) === JSON.stringify(b)
const clean = (themes: AdultTheme[]) =>
  themes.map((t) => ({
    ...t,
    label: t.label.trim(),
    tags: t.tags
      .replace(/\s*\n\s*/g, ' ')
      .replace(/,\s*$/, '')
      .trim(),
  }))

/** Settings section: what the 18+ dictionary holds, and a button opening it. */
export function ThemesEditor(props: Props) {
  const themes = props.cfg.adult_themes ?? []
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby="themes-title">
      <div>
        <h2 id="themes-title" className="font-medium">
          Từ điển chủ đề 18+ ({themes.length})
        </h2>
        <p className="text-muted-foreground text-xs">
          Tab Ngẫu nhiên bốc một chủ đề cho mỗi ảnh (hoặc dùng chủ đề đã chọn).{' '}
          <span className="text-foreground">{props.edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng mặc định của app.'}</span>
        </p>
      </div>
      <p className="text-muted-foreground line-clamp-2 text-xs">{themes.map((t) => t.label).join(' · ')}</p>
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

/** Review and edit the Ngẫu nhiên tab's 18+ themes in a dialog, saved for every browser of this machine. `children`: the button that opens it. */
export function ThemesDialog({ cfg, defaultThemes, edited, onThemes, children }: Props & { children: ReactNode }) {
  const current = cfg.adult_themes ?? []
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<AdultTheme[]>(current)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const errors = themeErrors(clean(draft))
  const dirty = !same(clean(draft), current)
  const q = query.trim().toLowerCase()
  const shown = draft.map((t, i) => [t, i] as const).filter(([t]) => !q || `${t.label} ${t.tags}`.toLowerCase().includes(q))

  // every opening starts from what is in use: closing without saving drops the draft
  const onOpen = (o: boolean) => {
    if (o) (setDraft(current), setQuery(''))
    setOpen(o)
  }
  const patch = (i: number, p: Partial<AdultTheme>) => setDraft(draft.map((t, j) => (j === i ? { ...t, ...p } : t)))
  const toggle = (i: number, part: string, on: boolean) => {
    const r = draft[i].replaces ?? []
    patch(i, { replaces: on ? [...r, part] : r.filter((x) => x !== part) })
  }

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
      const themes = clean(draft)
      await saveThemes(themes)
      setDraft(themes)
      onThemes(themes)
    }, 'Đã lưu chủ đề 18+')
  const restore = () =>
    run(async () => {
      await resetThemes()
      setDraft(defaultThemes)
      onThemes(null)
    }, 'Đã khôi phục chủ đề mặc định')

  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-3 sm:max-w-3xl">
        <div className="pr-8">
          <DialogTitle className="text-base">Từ điển chủ đề 18+ ({draft.length})</DialogTitle>
          <DialogDescription className="text-xs">
            Tag của chủ đề đứng đầu prompt cảnh. Phần được đánh dấu "tự mô tả" thì không bốc ngẫu nhiên nữa; "Độ hở" tắt tag của thanh độ gợi cảm. Nhân vật luôn
            là người trưởng thành, danh sách chặn vẫn áp cho mọi prompt. {edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng mặc định của app.'}
          </DialogDescription>
        </div>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input className="pl-8" placeholder="Tìm theo tên hoặc tag" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm chủ đề" />
        </div>

        <ol className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
          {shown.map(([t, i]) => (
            <li key={t.id} className="space-y-1.5 rounded-md border p-2.5">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Tên chủ đề ${i + 1}`}
                  placeholder="Tên chủ đề"
                  className="h-8 w-48 shrink-0"
                  value={t.label}
                  onChange={(e) => patch(i, { label: e.target.value })}
                />
                <Textarea
                  aria-label={`Tag chủ đề ${t.label}`}
                  placeholder="tag 1, tag 2, tag 3"
                  className="min-h-8 py-1.5 text-xs [field-sizing:content]"
                  rows={1}
                  value={t.tags}
                  onChange={(e) => patch(i, { tags: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`Xoá chủ đề ${t.label}`}
                  onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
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
                <label className="flex cursor-pointer items-center gap-1" title="Tắt tag của thanh độ gợi cảm: chủ đề tự đặt mức hở">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={t.reveal === false}
                    onChange={(e) => patch(i, { reveal: e.target.checked ? false : undefined })}
                  />
                  Độ hở
                </label>
              </div>
            </li>
          ))}
          {!shown.length && <li className="text-muted-foreground py-6 text-center text-sm">Không có chủ đề nào khớp "{query}".</li>}
        </ol>

        {errors.length > 0 && (
          <ul className="text-destructive max-h-20 space-y-0.5 overflow-y-auto text-xs" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button
            variant="outline"
            onClick={() => (
              setQuery(''),
              setDraft([
                ...draft,
                { id: `t${Date.now().toString(36)}`, label: '', tags: '', replaces: ['outfit', 'scene.pose', 'scene.action'], reveal: false },
              ])
            )}
          >
            <Plus /> Thêm chủ đề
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
