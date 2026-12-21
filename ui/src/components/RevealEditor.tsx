import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { resetReveal, saveReveal } from '@/lib/comfy'
import type { AppConfig } from '@/lib/graph'
import { levelMaxOf, revealErrors, revealOf, type RevealTier } from '@/lib/reveal'

type Props = { cfg: AppConfig; defaultTiers: RevealTier[]; edited: boolean; onTiers: (t: RevealTier[] | null) => void }

const same = (a: RevealTier[], b: RevealTier[]) => JSON.stringify(a) === JSON.stringify(b)
const clean = (tiers: RevealTier[]) => tiers.map((t) => ({ label: t.label.trim(), to: t.to, tags: t.tags.replace(/\s*\n\s*/g, ' ').trim() }))

/** Edit the reveal tiers (name, last level, tags) and save them for every browser of this machine. */
export function RevealEditor({ cfg, defaultTiers, edited, onTiers }: Props) {
  const current = revealOf(cfg).tiers
  const max = levelMaxOf(cfg)
  const [draft, setDraft] = useState<RevealTier[]>(current)
  const [busy, setBusy] = useState(false)
  const errors = revealErrors(clean(draft), max)
  const dirty = !same(clean(draft), current)

  const patch = (i: number, p: Partial<RevealTier>) => setDraft(draft.map((t, j) => (j === i ? { ...t, ...p } : t)))
  const add = () => {
    const last = draft[draft.length - 1]
    const width = draft.length > 1 ? last.to - draft[draft.length - 2].to : 12
    setDraft([...draft, { label: '', to: Math.min(max, last.to + width), tags: '' }])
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
      const tiers = clean(draft)
      await saveReveal({ tiers })
      setDraft(tiers)
      onTiers(tiers)
    }, 'Đã lưu bậc độ gợi cảm')
  const restore = () =>
    run(async () => {
      await resetReveal()
      setDraft(defaultTiers)
      onTiers(null)
    }, 'Đã khôi phục bậc mặc định')

  return (
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby="reveal-title">
      <div>
        <h2 id="reveal-title" className="font-medium">
          Bậc độ gợi cảm
        </h2>
        <p className="text-muted-foreground text-xs">
          Thang 1–{max}. Mỗi bậc chạy từ sau bậc trước tới "Đến mức"; bậc cuối áp cho mọi mức cao hơn. Tag của bậc được thêm vào
          prompt. Danh sách chặn (nội dung cấm) luôn được áp, không sửa ở đây.{' '}
          <span className="text-foreground">{edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng mặc định của app.'}</span>
        </p>
      </div>

      <ol className="space-y-3">
        {draft.map((t, i) => {
          const lo = i === 0 ? 1 : draft[i - 1].to + 1
          const last = i === draft.length - 1
          return (
            <li key={i} className="space-y-2 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground w-24 shrink-0 text-xs tabular-nums">
                  Bậc {i} · {lo}–{Number.isFinite(t.to) ? t.to : '?'}
                  {last && '+'}
                </span>
                <Input aria-label={`Tên bậc ${i}`} placeholder="Tên bậc" value={t.label} onChange={(e) => patch(i, { label: e.target.value })} />
                <Input
                  aria-label={`Bậc ${i} đến mức`}
                  title="Đến mức"
                  type="number"
                  min={1}
                  max={max}
                  className="w-20 shrink-0"
                  value={Number.isFinite(t.to) ? t.to : ''}
                  onChange={(e) => patch(i, { to: e.target.value === '' ? NaN : Number(e.target.value) })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Xoá bậc ${i}`}
                  disabled={draft.length <= 2}
                  onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
              <Textarea
                aria-label={`Tag bậc ${i}`}
                placeholder="tag 1, tag 2, tag 3"
                rows={2}
                value={t.tags}
                onChange={(e) => patch(i, { tags: e.target.value })}
              />
            </li>
          )
        })}
      </ol>

      {errors.length > 0 && (
        <ul className="text-destructive space-y-0.5 text-xs" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={add} disabled={draft[draft.length - 1].to >= max}>
          <Plus /> Thêm bậc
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
