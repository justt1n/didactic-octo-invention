import { PenLine } from 'lucide-react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Pills, RunButton } from '@/components/Controls'
import { FieldRenderer, randomSeed } from '@/components/FieldRenderer'
import { FileField, LoraList } from '@/components/ModelPanel'
import { NATURAL, type AppConfig, type Values } from '@/lib/graph'
import { minorWordsIn } from '@/lib/reveal'

const COUNTS = [1, 2, 4]

type Props = { cfg: AppConfig; values: Values; setValues: (v: Values) => void; onGenerate: (batch: Values[]) => void }

/**
 * Mô tả tự nhiên: Z-Image-Turbo from a plain-sentence description (docs/DESIGN_NATURAL_SCREEN.md). Its form is its own
 * (Ui.natural), sent with step 'natural' so buildPrompt fills app.json's `natural` graph.
 */
export function NaturalPage({ cfg, values, setValues, onGenerate }: Props) {
  const fields = cfg.natural?.fields ?? []
  const field = (id: string) => fields.find((f) => f.id === id)
  const set = (id: string, v: string | number | boolean) => setValues({ ...values, [id]: v })
  const count = Number(values.count ?? 1)
  const locked = !!values.seedLocked
  const size = field('size')
  const prompt = String(values.prompt ?? '')

  const generate = () => {
    const text = prompt.trim()
    if (!text) return toast.error('Chưa có mô tả')
    // no negative prompt at CFG 1: a sentence with a minor-related word is refused, not quietly edited
    const minor = minorWordsIn(text)
    if (minor.length) return toast.error('Mô tả có từ không được phép', { description: minor.join(', ') })
    const start = Number(values.seed ?? 0)
    const batch = Array.from({ length: count }, (_, i) => ({ ...values, prompt: text, seed: locked ? start + i : randomSeed(), step: NATURAL }))
    if (!locked) setValues({ ...values, seed: batch[batch.length - 1].seed })
    onGenerate(batch)
  }

  if (!cfg.natural) return <p className="text-muted-foreground text-sm">app.json chưa có mục natural.</p>
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">
        Tả bức ảnh bằng câu văn như kể lại cho người khác: ai, mặc gì, đang làm gì, ở đâu, ánh sáng, góc máy. Chạy model Z-Image-Turbo (8 bước, không có
        negative), tách riêng với Tạo ảnh. Ảnh vẫn lưu vào Thư viện; Phóng to, Biến thể, Sửa ảnh dùng được với ảnh ở đây.
      </p>
      <div className="space-y-2">
        <Label htmlFor="natural-prompt">Mô tả</Label>
        <Textarea
          id="natural-prompt"
          className="min-h-32 text-base md:text-sm"
          value={prompt}
          onChange={(e) => set('prompt', e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.repeat) (e.preventDefault(), generate())
          }}
          placeholder="Vd: A woman in a flowing white hanfu stands on a misty cliff at dawn, wind lifting her long black hair, soft golden light, seen from a low angle."
        />
        <p className="text-muted-foreground text-xs">
          Viết tiếng Anh cho chắc; tiếng Việt chưa thử. App luôn thêm câu "Every person in the image is an adult." vào cuối.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {size?.options && (
          <Pills
            label="Khung ảnh"
            options={size.options.map((o) => ({ value: o.value, label: o.label }))}
            value={String(values.size ?? size.default)}
            onChange={(v) => set('size', v)}
          />
        )}
        <Pills label="Số ảnh" options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={(n) => set('count', n)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['seed', 'steps', 'sampler'] as const).map((id) => {
          const f = field(id)
          return (
            f && (
              <FieldRenderer
                key={id}
                cfg={cfg}
                field={f}
                value={(values[id] ?? f.default) as string | number}
                onChange={(v) => set(id, v)}
                seedLocked={locked}
                onSeedLock={(l) => set('seedLocked', l)}
              />
            )
          )
        })}
      </div>
      <div className="space-y-3">
        {(cfg.natural?.toggles ?? []).map((t) => (
          <div key={t.id} className="flex items-start gap-3">
            <Switch id={`natural-${t.id}`} checked={Boolean(values[`toggle.${t.id}`] ?? t.default)} onCheckedChange={(on) => set(`toggle.${t.id}`, on)} />
            <div className="space-y-0.5">
              <Label htmlFor={`natural-${t.id}`}>{t.label}</Label>
              {t.hint && <p className="text-muted-foreground text-xs">{t.hint}</p>}
            </div>
          </div>
        ))}
      </div>
      <details open className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Model Z-Image (3 file) và LoRA</summary>
        <div className="space-y-3 pt-3">
          {fields
            .filter((f) => f.type === 'file')
            .map((f) => (
              <div key={f.id} className="space-y-1">
                <FileField f={f} value={String(values[f.id] ?? f.default)} onChange={(v) => set(f.id, v)} />
                {f.info && <p className="text-muted-foreground text-xs">{f.info}</p>}
              </div>
            ))}
          {fields
            .filter((f) => f.type === 'loras')
            .map((f) => (
              <LoraList key={f.id} cfg={cfg} f={f} values={values} setValues={setValues} />
            ))}
        </div>
      </details>
      <div className="flex justify-end">
        <RunButton label={count > 1 ? `Tạo ${count} ảnh` : 'Tạo ảnh'} icon={<PenLine />} onClick={generate} disabled={!prompt.trim()} />
      </div>
    </div>
  )
}
