import { Bot, LoaderCircle, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Pills, RunButton } from '@/components/Controls'
import { FieldRenderer, randomVariation } from '@/components/FieldRenderer'
import { ModelPanel } from '@/components/ModelPanel'
import { writeTags } from '@/lib/comfy'
import { aiForm, toggleOn, type AppConfig, type Values } from '@/lib/graph'

const COUNTS = [1, 2, 4]
/** prompt toggles: the AI writes the prompt, so only the rendering ones are shown */
const PROMPT_TOGGLES = ['reveal', 'candid']

type Props = { cfg: AppConfig; values: Values; setValues: (v: Values) => void; onGenerate: (batch: Values[]) => void }

/**
 * Tạo bằng AI: a description in Vietnamese, the local LLM (Qwen3 4B, MLX) writes the whole prompt, the SDXL graph draws
 * it. The form only holds model and sampling settings. The written tags are kept (and editable) until the description
 * changes, so Tạo ảnh again draws the same prompt with a new layout.
 */
export function AiPage({ cfg, values, setValues, onGenerate }: Props) {
  const [writing, setWriting] = useState(false)
  const [locked, setLocked] = useState(false)
  const set = (id: string, v: string | number | boolean) => setValues({ ...values, [id]: v })
  const desc = String(values.ai_prompt ?? '')
  const tags = String(values.ai_tags ?? '')
  const count = Number(values.count ?? 1)
  const size = cfg.fields.find((f) => f.id === 'size')
  const variation = cfg.fields.find((f) => f.id === 'variation')
  const advanced = cfg.fields.filter((f) => f.group === 'advanced')
  const mode = cfg.modes.find((m) => Object.entries(m.toggles).every(([t, on]) => values[`toggle.${t}`] === on))

  const write = async (v: Values): Promise<Values | null> => {
    setWriting(true)
    try {
      const t = await writeTags(desc, 'full')
      const next = { ...v, ai_tags: t, ai_from: desc.trim() }
      setValues(next)
      return next
    } catch (e) {
      toast.error((e as Error).message)
      return null
    } finally {
      setWriting(false)
    }
  }

  const generate = async () => {
    if (!desc.trim() && !tags.trim()) return toast.error('Chưa có mô tả')
    // a changed description is written again; the same one keeps the (maybe hand-edited) tags
    const v = desc.trim() && (values.ai_from !== desc.trim() || !tags.trim()) ? await write(values) : values
    if (!v) return
    const start = Number(v.variation)
    const batch = Array.from({ length: count }, (_, i) => ({
      ...aiForm(cfg, v, String(v.ai_tags)),
      ai_prompt: desc.trim(),
      variation: locked ? start + i : randomVariation(),
    }))
    if (!locked) setValues({ ...v, variation: batch[batch.length - 1].variation })
    onGenerate(batch)
  }

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">
        Tả bức ảnh bằng tiếng Việt: ai, mặc gì, đang làm gì, ở đâu, ánh sáng. AI trên máy (Qwen3 4B) viết thành prompt, model đang chọn vẽ ra. Không dùng nhân
        vật hay bộ đồ đã lưu; chỉnh model và thông số ở dưới.
      </p>
      <div className="space-y-2">
        <Label htmlFor="ai-prompt">Mô tả</Label>
        <Textarea
          id="ai-prompt"
          className="min-h-28 text-base md:text-sm"
          value={desc}
          onChange={(e) => set('ai_prompt', e.target.value)}
          placeholder="Vd: tiên nữ tóc trắng mặc hán phục xanh ngồi thổi sáo bên hồ sen lúc hoàng hôn, gió thổi tóc bay"
        />
      </div>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Label htmlFor="ai-tags">Prompt AI viết</Label>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 gap-1.5"
            disabled={writing || !desc.trim()}
            onClick={() => void write(values)}
            title="AI viết lại prompt từ mô tả (mỗi lần một kiểu)"
          >
            {writing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Viết lại
          </Button>
        </div>
        <Textarea
          id="ai-tags"
          className="min-h-20 font-mono text-xs"
          value={tags}
          onChange={(e) => setValues({ ...values, ai_tags: e.target.value, ai_from: desc.trim() })}
          placeholder="Bấm Tạo ảnh hoặc Viết lại: AI viết prompt vào đây, sửa tay được."
        />
        <p className="text-muted-foreground text-xs">Giữ nguyên mô tả thì lần sau dùng lại prompt này (kể cả chỗ sửa tay); đổi mô tả thì AI viết lại.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {size?.options && (
          <Pills
            label="Khung ảnh"
            options={size.options.map((o) => ({ value: o.value, label: o.label.split(' ')[0] }))}
            value={String(values.size ?? size.default)}
            onChange={(v) => set('size', v)}
          />
        )}
        <Pills label="Số ảnh" options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={(n) => set('count', n)} />
        <Pills
          label="Chế độ"
          options={cfg.modes.map((m) => ({ value: m.id, label: m.label, title: m.hint }))}
          value={mode?.id ?? ''}
          onChange={(id) => {
            const m = cfg.modes.find((x) => x.id === id)
            if (m) setValues({ ...values, ...Object.fromEntries(Object.entries(m.toggles).map(([t, on]) => [`toggle.${t}`, on])) })
          }}
        />
      </div>
      <details className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Hậu kỳ & thông số</summary>
        <div className="space-y-3 pt-3">
          {variation && (
            <FieldRenderer
              cfg={cfg}
              field={variation}
              value={Number(values.variation)}
              onChange={(v) => set('variation', v)}
              seedLocked={locked}
              onSeedLock={setLocked}
            />
          )}
          {cfg.toggles
            .filter((t) => !t.hidden && !PROMPT_TOGGLES.includes(t.id))
            .map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor={`ai.${t.id}`}>{t.label}</Label>
                  {t.hint && <p className="text-muted-foreground text-xs">{t.hint}</p>}
                </div>
                <Switch
                  id={`ai.${t.id}`}
                  checked={toggleOn(t, values)}
                  disabled={!!t.requires && !values[t.requires]}
                  onCheckedChange={(on) => set(`toggle.${t.id}`, on)}
                />
              </div>
            ))}
          {advanced.map((f) => (
            <FieldRenderer key={f.id} cfg={cfg} field={f} value={values[f.id] as string | number} onChange={(v) => set(f.id, v)} />
          ))}
        </div>
      </details>
      <details className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Model & LoRA</summary>
        <div className="pt-3">
          <ModelPanel cfg={cfg} values={values} setValues={setValues} />
        </div>
      </details>
      <div className="flex justify-end">
        <RunButton
          label={writing ? 'AI đang viết…' : count > 1 ? `Tạo ${count} ảnh` : 'Tạo ảnh'}
          icon={writing ? <LoaderCircle className="animate-spin" /> : <Bot />}
          onClick={() => void generate()}
          disabled={writing || (!desc.trim() && !tags.trim())}
        />
      </div>
    </div>
  )
}
