import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { lorasOf, type AppConfig, type Values } from '@/lib/graph'
import { clashesOf } from '@/lib/random'
import { revealOf } from '@/lib/reveal'

const STEPS: Record<string, string> = {
  character: 'Nhân vật (gương mặt)',
  wardrobe: 'Tủ đồ',
  scene: 'Tạo ảnh',
  random: 'Ngẫu nhiên',
  edit: 'Sửa ảnh',
  upscale: 'Phóng to',
  vary: 'Biến thể',
  natural: 'Mô tả tự nhiên',
}
const TOGGLES: [string, string][] = [
  ['hires', 'Hires'],
  ['face', 'Sửa mặt'],
  ['turbo', 'Tăng tốc'],
]
/** prompt parts, in the order they make the image */
const TEXTS: [string, string][] = [
  ['character', 'Mô tả nhân vật'],
  ['outfit', 'Trang phục'],
  ['scene', 'Bối cảnh, hành động'],
  ['negative', 'Negative'],
  ['prompt', 'Mô tả (câu văn)'],
  ['prompt_override', 'Prompt sửa tay'],
  ['face_override', 'Prompt mặt sửa tay'],
]

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      className="text-muted-foreground hover:text-foreground rounded p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      title={`Sao chép ${label}`}
      aria-label={`Sao chép ${label}`}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        })
      }
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  )
}

function Row({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  if (!value) return null
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)_auto] items-start gap-2 py-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words whitespace-pre-wrap">{value}</dd>
      {copy ? <CopyButton text={value} label={label.toLowerCase()} /> : <span />}
    </div>
  )
}

/** What made an image: its prompt parts, reveal level, model, seed and post-processing, each copyable. */
export function MetaPanel({ cfg, params, size }: { cfg: AppConfig; params: Values | null; size?: { w: number; h: number } | null }) {
  if (!params) return <p className="text-muted-foreground text-sm">Ảnh được tạo ngoài app, không có thông số.</p>
  const p = (k: string) => (params[k] === undefined || params[k] === null ? '' : String(params[k]))
  const opt = (field: string) => cfg.fields.find((f) => f.id === field)?.options?.find((o) => o.value === params[field])?.label ?? p(field)
  const level = Number(params.level)
  const reveal =
    Number.isFinite(level) && params.level !== undefined
      ? `${level} · ${revealOf(cfg).labelOf(level)}${params.reveal_gain !== undefined ? ` · cường độ ${p('reveal_gain')}` : ''}`
      : ''
  const loras = lorasOf(params)
    .map((l) => `${l.name.replace(/\.safetensors$/, '')} (${l.strength})`)
    .join(', ')
  const on = TOGGLES.filter(([t]) => params[`toggle.${t}`]).map(([, l]) => l)
  const step = p('step')
  // made from an image outside the app: its prompt fields are app defaults, not what is in the picture
  const outside = !!params.outside

  return (
    <div className="space-y-3 text-sm">
      <dl className="divide-border divide-y">
        <Row label="Loại" value={[STEPS[step] ?? step, p('engine') === 'anima' ? 'Anima' : step === 'natural' ? 'Z-Image' : '', p('random_caption')].filter(Boolean).join(' · ')} />
        <Row label="Nhân vật" value={[p('characterName'), p('outfitName')].filter(Boolean).join(' · ')} />
        {outside && <Row label="Ảnh gốc" value="Từ ngoài app (không có prompt gốc)" />}
        {!outside && TEXTS.map(([k, label]) => <Row key={k} label={label} value={p(k)} copy />)}
        {!outside && <Row label="Độ gợi cảm" value={reveal} />}
        {!outside && <Row label="Mâu thuẫn" value={clashesOf(cfg, params).join(' · ')} />}
        {step === 'edit' && <Row label="Sửa vùng tô" value={[p('edit_prompt') || '(vẽ lại)', `mức ${p('edit_denoise')}`].join(' · ')} copy />}
        {step === 'upscale' && <Row label="Phóng to" value={`${p('up_w')}×${p('up_h')} · ${p('up_model')} · chi tiết ${p('up_redraw') || 0}`} />}
        {step === 'vary' && <Row label="Biến thể" value={`mức khác ảnh gốc ${p('var_strength')}`} />}
        <Row label="Model" value={[p('model'), p('text_encoder'), p('vae') && `VAE ${p('vae')}`].filter(Boolean).join(' · ')} copy />
        <Row label="LoRA" value={loras} />
        <Row label="Seed" value={[p('seed'), p('variation') && p('variation') !== '0' ? `biến thể ${p('variation')}` : ''].filter(Boolean).join(' · ')} copy />
        <Row
          label="Khổ ảnh"
          value={[size ? `${size.w}×${size.h}` : '', step === 'upscale' || step === 'edit' ? '' : opt('size')].filter(Boolean).join(' · ')}
        />
        <Row
          label="Lấy mẫu"
          value={
            params['toggle.turbo']
              ? 'Tăng tốc: DDIM 8 bước'
              : [opt('sampler'), opt('scheduler'), p('steps') && `${p('steps')} bước`, p('cfg') && `CFG ${p('cfg')}`].filter(Boolean).join(' · ')
          }
        />
        <Row label="Xử lý" value={on.join(' · ')} />
      </dl>
      <Button variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(JSON.stringify(params, null, 2))}>
        <Copy /> Sao chép toàn bộ (JSON)
      </Button>
    </div>
  )
}
