import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { FieldRenderer } from '@/components/FieldRenderer'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { resetDefaults, saveDefaults } from '@/lib/comfy'
import { editableFields, editableToggles, fitsField, type AppConfig, type DefaultsOverride, type Field } from '@/lib/graph'
import { minorWordsIn } from '@/lib/reveal'

type Props = { cfg: AppConfig; base: AppConfig; edited: boolean; onDefaults: (o: DefaultsOverride | null) => void }
type Draft = { fields: Record<string, string | number>; toggles: Record<string, boolean> }

const GROUPS: { id: Field['group']; title: string }[] = [
  { id: 'character', title: 'Nhân vật' },
  { id: 'outfit', title: 'Bộ đồ' },
  { id: 'basic', title: 'Cơ bản' },
  { id: 'advanced', title: 'Nâng cao' },
]

const draftOf = (cfg: AppConfig): Draft => ({
  fields: Object.fromEntries(editableFields(cfg).map((f) => [f.id, f.default])),
  toggles: Object.fromEntries(editableToggles(cfg).map((t) => [t.id, t.default])),
})

/** Only what differs from app.json, so later app.json changes still reach every other value. */
function diff(d: Draft, base: AppConfig): DefaultsOverride {
  const b = draftOf(base)
  const pick = <T,>(cur: Record<string, T>, orig: Record<string, T>) => Object.fromEntries(Object.entries(cur).filter(([k, v]) => v !== orig[k]))
  return { fields: pick(d.fields, b.fields), toggles: pick(d.toggles, b.toggles) }
}

/** Edit the defaults a fresh form starts from, for every browser of this machine. */
export function DefaultsEditor({ cfg, base, edited, onDefaults }: Props) {
  const current = draftOf(cfg)
  const [draft, setDraft] = useState<Draft>(current)
  const [busy, setBusy] = useState(false)
  const fields = editableFields(cfg)
  const bad = fields.filter((f) => !fitsField(f, draft.fields[f.id]))
  // positive prompts may not ask for minors; the negative may name them (that is how they are blocked)
  const banned = fields
    .filter((f) => f.type === 'textarea' && f.id !== 'negative')
    .map((f) => [f.label, minorWordsIn(String(draft.fields[f.id] ?? ''))] as const)
    .filter(([, w]) => w.length)
  const dirty = JSON.stringify(draft) !== JSON.stringify(current)
  const changed = diff(draft, base)
  const nChanged = Object.keys(changed.fields!).length + Object.keys(changed.toggles!).length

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
      if (nChanged) {
        await saveDefaults(changed)
        onDefaults(changed)
      } else {
        await resetDefaults()
        onDefaults(null)
      }
    }, 'Đã lưu giá trị mặc định')
  const restore = () =>
    run(async () => {
      await resetDefaults()
      setDraft(draftOf(base))
      onDefaults(null)
    }, 'Đã khôi phục mặc định của app')

  return (
    <section className="space-y-5 rounded-lg border p-4" aria-labelledby="defaults-title">
      <div>
        <h2 id="defaults-title" className="font-medium">
          Giá trị mặc định
        </h2>
        <p className="text-muted-foreground text-xs">
          Giá trị form mới bắt đầu, dùng chung cho mọi trình duyệt. Ô nào người dùng đã tự sửa thì giữ nguyên bản của họ. Danh sách chặn
          luôn được nối vào negative, không sửa ở đây.{' '}
          <span className="text-foreground">{edited ? 'Đang dùng bản đã sửa.' : 'Đang dùng mặc định của app.'}</span>
        </p>
      </div>

      {GROUPS.map(({ id, title }) => {
        const list = fields.filter((f) => f.group === id)
        if (!list.length) return null
        return (
          <div key={id} className="space-y-4">
            <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
            {list.map((f) => (
              <div key={f.id} className="space-y-1">
                <FieldRenderer
                  cfg={cfg}
                  field={f}
                  value={draft.fields[f.id]}
                  onChange={(v) => setDraft({ ...draft, fields: { ...draft.fields, [f.id]: v } })}
                />
                {draft.fields[f.id] !== draftOf(base).fields[f.id] && <p className="text-primary text-xs">Khác mặc định của app</p>}
              </div>
            ))}
          </div>
        )
      })}

      <div className="space-y-3">
        <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Công tắc</h3>
        {editableToggles(cfg).map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor={`def-${t.id}`}>{t.label}</Label>
              {t.hint && <p className="text-muted-foreground text-xs">{t.hint}</p>}
            </div>
            <Switch
              id={`def-${t.id}`}
              checked={draft.toggles[t.id]}
              onCheckedChange={(on) => setDraft({ ...draft, toggles: { ...draft.toggles, [t.id]: on } })}
            />
          </div>
        ))}
      </div>

      {bad.length > 0 && (
        <p className="text-destructive text-xs" role="alert">
          Giá trị không hợp lệ: {bad.map((f) => f.label).join(', ')}.
        </p>
      )}
      {banned.map(([label, w]) => (
        <p key={label} className="text-destructive text-xs" role="alert">
          {label}: có từ bị cấm ({w.join(', ')}). Nhân vật luôn là người trưởng thành.
        </p>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={busy || !dirty || bad.length > 0 || banned.length > 0}>
          Lưu
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(current)} disabled={busy}>
            Bỏ thay đổi
          </Button>
        )}
        <span className="text-muted-foreground text-xs">{nChanged ? `${nChanged} giá trị khác app` : 'Giống mặc định của app'}</span>
        {edited && (
          <Button variant="ghost" onClick={restore} disabled={busy} className="ml-auto">
            <RotateCcw /> Khôi phục mặc định
          </Button>
        )}
      </div>
    </section>
  )
}
