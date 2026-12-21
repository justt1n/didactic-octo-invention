import { ClipboardPaste, PenLine } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Pills, RunButton } from '@/components/Controls'
import { FieldRenderer, randomSeed } from '@/components/FieldRenderer'
import { FileField, LoraList } from '@/components/ModelPanel'
import { ENGINES, NATURAL, type AppConfig, type Engine, type Values } from '@/lib/graph'
import { minorWordsIn } from '@/lib/reveal'

const COUNTS = [1, 2, 4]

type Props = {
  cfg: AppConfig
  engine: Engine
  setEngine: (e: Engine) => void
  values: Values
  setValues: (v: Values) => void
  onGenerate: (batch: Values[]) => void
  /** a prompt copied from the web, with its parameters; resolves false when nothing in it was usable */
  onImport: (text: string) => Promise<boolean>
}

const ABOUT: Record<Engine, string> = {
  natural: 'Z-Image-Turbo: 8 bước, nhanh, không có negative.',
  anima: 'Anima: 30 bước, chậm hơn, có negative thật; hiểu cả câu văn lẫn tag danbooru.',
}

/**
 * Mô tả tự nhiên: a plain-sentence description run on Z-Image-Turbo or Anima (docs/DESIGN_NATURAL_SCREEN.md). Each
 * engine keeps its own form; jobs carry step 'natural' and `engine`, so buildPrompt fills that engine's app.json graph.
 */
export function NaturalPage({ cfg, engine, setEngine, values, setValues, onGenerate, onImport }: Props) {
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const n = cfg[engine]
  const fields = n?.fields ?? []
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

  const engines = ENGINES.filter((e) => cfg[e])
  if (!n) return <p className="text-muted-foreground text-sm">app.json chưa có mục {engine}.</p>
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">
        Tả bức ảnh bằng câu văn như kể lại cho người khác: ai, mặc gì, đang làm gì, ở đâu, ánh sáng, góc máy. Tách riêng với Tạo ảnh. Ảnh vẫn lưu vào Thư viện;
        Phóng to, Biến thể, Sửa ảnh dùng được với ảnh ở đây.
      </p>
      {engines.length > 1 && (
        <div className="space-y-1">
          <Pills label="Bộ máy" options={engines.map((e) => ({ value: e, label: cfg[e]!.label }))} value={engine} onChange={(e) => setEngine(e)} />
          <p className="text-muted-foreground text-xs">{ABOUT[engine]}</p>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="natural-prompt">Mô tả</Label>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => setPasting(true)}
            title="Dán nguyên khối prompt + thông số chép từ Civitai, A1111, Forge"
          >
            <ClipboardPaste /> Dán prompt từ web
          </Button>
        </div>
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
        {(['negative', 'seed', 'steps', 'cfg', 'sampler'] as const).map((id) => {
          const f = field(id)
          return (
            f && (
              <div key={`${engine}.${id}`} className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}>
                <FieldRenderer
                  cfg={cfg}
                  field={f}
                  value={(values[id] ?? f.default) as string | number}
                  onChange={(v) => set(id, v)}
                  seedLocked={locked}
                  onSeedLock={(l) => set('seedLocked', l)}
                />
              </div>
            )
          )
        })}
      </div>
      <div className="space-y-3">
        {(n.toggles ?? []).map((t) => (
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
        <summary className="cursor-pointer text-sm font-medium">Model {n.label} (3 file) và LoRA</summary>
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
      <Dialog open={pasting} onOpenChange={setPasting}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>Dán prompt từ web</DialogTitle>
          <DialogDescription>
            Chép nguyên khối "generation data" từ Civitai, A1111 hay Forge: prompt, dòng Negative prompt và dòng Steps, Sampler, Seed… App tự chọn bộ máy theo
            model ghi trong đó (Anima, Z-Image, hoặc SDXL ở Tạo ảnh) rồi điền sẵn; bạn xem lại rồi mới bấm Tạo ảnh.
          </DialogDescription>
          <Textarea
            className="min-h-48 font-mono text-xs"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={
              'masterpiece, best quality, 1girl, ...\nNegative prompt: worst quality, ...\nSteps: 26, CFG scale: 4.5, Sampler: Euler a, Seed: 123, Model: ...'
            }
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasting(false)}>
              Huỷ
            </Button>
            <Button disabled={!pasted.trim()} onClick={() => void onImport(pasted).then((ok) => ok && (setPasting(false), setPasted('')))}>
              Nạp vào form
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
