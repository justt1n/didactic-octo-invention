import { Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { FieldRenderer } from '@/components/FieldRenderer'
import { InfoTip } from '@/components/InfoTip'
import { listModels, type ModelInfo } from '@/lib/comfy'
import { lorasOf, type AppConfig, type Field, type Lora, type Values } from '@/lib/graph'

const ARCH: Record<string, string> = {
  sdxl: 'SDXL',
  'sdxl-refiner': 'SDXL refiner: không tự vẽ được',
  sd15: 'SD 1.5: không hợp model SDXL',
  flux: 'Flux: cần graph khác',
  sd3: 'SD3: cần graph khác',
  zimage: 'Z-Image: cần graph khác',
  anima: 'Anima: cần graph khác',
}
/** a file the field's graph can load: its family (default SDXL), or a file whose family is not known */
export const ok = (m: ModelInfo, family = 'sdxl') => family === 'any' || m.arch === family || m.arch === 'unknown'
/** short checkpoint name for a pill or chip: "AWF_blend6040_illustrious.safetensors" → "AWF" */
export const shortModel = (name: string) => name.replace(/\.safetensors$/, '').split(/[_ ]/)[0].slice(0, 20)
const gb = (n?: number) => (!n ? '' : n > 2 ** 30 ? ` · ${(n / 2 ** 30).toFixed(1)} GB` : ` · ${Math.round(n / 2 ** 20)} MB`)
const selectCls = 'bg-background h-9 w-full min-w-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function useFiles(folder: string) {
  const [files, setFiles] = useState<ModelInfo[] | null>(null)
  useEffect(() => {
    listModels(folder)
      .then(setFiles)
      .catch((e) => toast.error((e as Error).message))
  }, [folder])
  return files
}

function Head({ f }: { f: Field }) {
  return (
    <span className="flex items-center gap-1">
      <Label htmlFor={f.id}>{f.label}</Label>
      {f.info && <InfoTip text={f.info} label={f.label} />}
    </span>
  )
}

const FileOptions = ({ files, busy = [], family }: { files: ModelInfo[]; busy?: string[]; family?: string }) =>
  files.map((m) => (
    <option key={m.name} value={m.name} disabled={!ok(m, family) || busy.includes(m.name)}>
      {m.name}
      {busy.includes(m.name) ? ' · đang dùng cho Tăng tốc' : ARCH[m.arch] ? ` · ${ARCH[m.arch]}` : ''}
      {gb(m.size)}
    </option>
  ))

/** A file from a models folder. `empty` is the label for "none" when the field may stay blank. */
export function FileField({ f, value, onChange, empty }: { f: Field; value: string; onChange: (v: string) => void; empty?: string }) {
  const files = useFiles(f.folder ?? 'checkpoints')
  const missing = !!files && !!value && !files.some((m) => m.name === value)
  return (
    <div className="space-y-1.5">
      <Head f={f} />
      <select id={f.id} value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
        {empty !== undefined && <option value="">{empty}</option>}
        {missing && <option value={value}>{value} (không thấy file)</option>}
        {files && <FileOptions files={files} family={f.family} />}
      </select>
      {missing && <p className="text-destructive text-xs">Không có file này trong data/models/{f.folder}: bỏ file vào đó rồi mở lại trang, hoặc chọn file khác.</p>}
    </div>
  )
}

export function LoraList({ cfg, f, values, setValues }: { cfg: AppConfig; f: Field; values: Values; setValues: (v: Values) => void }) {
  const files = useFiles('loras')
  const loras = lorasOf(values)
  // LoRAs the SDXL graph already loads itself (the speed LoRA), so they are not added twice
  const busy = f.family && f.family !== 'sdxl' ? [] : Object.values(cfg.workflow).flatMap((n) => (n.class_type.startsWith('LoraLoader') ? [String(n.inputs.lora_name)] : []))
  const free = files?.filter((m) => ok(m, f.family) && !busy.includes(m.name)) ?? []
  const put = (next: Lora[]) => setValues({ ...values, loras: JSON.stringify(next) })
  const edit = (i: number, l: Partial<Lora>) => put(loras.map((x, j) => (j === i ? { ...x, ...l } : x)))
  return (
    <div className="space-y-2">
      <Head f={f} />
      {loras.map((l, i) => (
        <div key={i} className="space-y-1.5 rounded-md border p-2">
          <div className="flex gap-1.5">
            <select value={l.name} onChange={(e) => edit(i, { name: e.target.value })} aria-label={`LoRA ${i + 1}`} className={selectCls}>
              {files && !files.some((m) => m.name === l.name) && <option value={l.name}>{l.name} (không thấy file)</option>}
              {files && <FileOptions files={files} busy={busy} family={f.family} />}
            </select>
            <Button variant="ghost" size="icon" onClick={() => put(loras.filter((_, j) => j !== i))} aria-label={`Bỏ LoRA ${l.name}`} title="Bỏ LoRA này">
              <X />
            </Button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-muted-foreground w-14 shrink-0 text-xs">Độ mạnh</span>
            <Slider min={-1} max={2} step={0.05} value={[l.strength]} onValueChange={([v]) => edit(i, { strength: v })} aria-label={`Độ mạnh ${l.name}`} />
            <span className={`w-10 shrink-0 text-right text-sm tabular-nums ${Math.abs(l.strength) > 1.2 ? 'text-amber-400' : ''}`}>{l.strength.toFixed(2)}</span>
          </div>
        </div>
      ))}
      <Button variant="outline" size="sm" disabled={!free.length} onClick={() => put([...loras, { name: free[0].name, strength: 0.8 }])}>
        <Plus /> Thêm LoRA
      </Button>
      {files && !free.length && <p className="text-muted-foreground text-xs">Chưa có LoRA {ARCH[f.family ?? 'sdxl']?.split(' ')[0] ?? f.family} nào: thả file .safetensors vào models/loras rồi mở lại bảng này.</p>}
    </div>
  )
}

/** Checkpoint, VAE, LoRAs and sampler: the model side of the graph. */
export function ModelPanel({ cfg, values, setValues }: { cfg: AppConfig; values: Values; setValues: (v: Values) => void }) {
  const set = (id: string, v: string | number) => setValues({ ...values, [id]: v })
  return (
    <div className="space-y-4">
      {cfg.fields
        .filter((f) => f.group === 'model')
        .map((f) =>
          f.type === 'file' ? (
            <FileField key={f.id} f={f} value={String(values[f.id] ?? '')} onChange={(v) => set(f.id, v)} empty={f.default === '' ? 'Theo model (VAE có sẵn)' : undefined} />
          ) : f.type === 'loras' ? (
            <LoraList key={f.id} cfg={cfg} f={f} values={values} setValues={setValues} />
          ) : (
            <FieldRenderer key={f.id} cfg={cfg} field={f} value={values[f.id] as string | number} onChange={(v) => set(f.id, v)} />
          ),
        )}
      <p className="text-muted-foreground text-xs">
        File mới: bỏ vào models/checkpoints, models/loras hoặc models/vae rồi mở lại bảng này. Đổi model hay LoRA thì mặt nhân vật đã lưu sẽ khác; chạy Colab thì máy đó cũng phải có đúng các file này.
      </p>
    </div>
  )
}
