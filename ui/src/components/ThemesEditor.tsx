import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { resetThemes, saveThemes } from '@/lib/comfy'
import type { AdultTheme, AppConfig } from '@/lib/graph'
import { themeErrors } from '@/lib/random'

type Props = { cfg: AppConfig; defaultThemes: AdultTheme[]; edited: boolean; onThemes: (t: AdultTheme[] | null) => void }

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

/** Review and edit the Ngẫu nhiên tab's 18+ themes, saved for every browser of this machine. */
export function ThemesEditor({ cfg, defaultThemes, edited, onThemes }: Props) {
  const current = cfg.adult_themes ?? []
  const [draft, setDraft] = useState<AdultTheme[]>(current)
  const [busy, setBusy] = useState(false)
  const errors = themeErrors(clean(draft))
  const dirty = !same(clean(draft), current)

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
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby="themes-title">
      <div>
        <h2 id="themes-title" className="font-medium">
          Từ điển chủ đề 18+ ({draft.length})
        </h2>
        <p className="text-muted-foreground text-xs">
          Tab Ngẫu nhiên bốc một chủ đề cho mỗi ảnh (hoặc dùng chủ đề đã chọn). Tag của chủ đề đứng đầu prompt cảnh. Phần nào được đánh dấu "chủ đề tự mô tả"
          thì không bốc ngẫu nhiên nữa. Nhân vật luôn là người trưởng thành, danh sách chặn vẫn áp cho mọi prompt.{' '}
          <span className="text-foreground">{edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng mặc định của app.'}</span>
        </p>
      </div>

      <ol className="space-y-3">
        {draft.map((t, i) => (
          <li key={t.id} className="space-y-2 rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Input aria-label={`Tên chủ đề ${i + 1}`} placeholder="Tên chủ đề" value={t.label} onChange={(e) => patch(i, { label: e.target.value })} />
              <Button variant="ghost" size="icon" aria-label={`Xoá chủ đề ${t.label}`} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
            <Textarea
              aria-label={`Tag chủ đề ${t.label}`}
              placeholder="tag 1, tag 2, tag 3"
              rows={2}
              value={t.tags}
              onChange={(e) => patch(i, { tags: e.target.value })}
            />
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span>Chủ đề tự mô tả:</span>
              {PARTS.map(([part, label]) => (
                <label key={part} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={(t.replaces ?? []).includes(part)}
                    onChange={(e) => toggle(i, part, e.target.checked)}
                  />
                  {label}
                </label>
              ))}
              <label className="flex cursor-pointer items-center gap-1.5" title="Tắt tag của thanh độ gợi cảm: chủ đề tự đặt mức hở">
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
      </ol>

      {errors.length > 0 && (
        <ul className="text-destructive space-y-0.5 text-xs" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() =>
            setDraft([...draft, { id: `t${Date.now().toString(36)}`, label: '', tags: '', replaces: ['outfit', 'scene.pose', 'scene.action'], reveal: false }])
          }
        >
          <Plus /> Thêm chủ đề
        </Button>
        <Button onClick={save} disabled={busy || !dirty || errors.length > 0}>
          Lưu
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(current)} disabled={busy}>
            Bỏ thay đổi
          </Button>
        )}
        {edited && (
          <Button variant="ghost" onClick={restore} disabled={busy} className="ml-auto">
            <RotateCcw /> Khôi phục mặc định
          </Button>
        )}
      </div>
    </section>
  )
}
