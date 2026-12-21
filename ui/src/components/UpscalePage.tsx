import { Maximize } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Pills, RunButton } from '@/components/Controls'
import { SourcePicker, useImageSize, type ImageSource } from '@/components/SourcePicker'
import { Switch } from '@/components/ui/switch'
import type { Values } from '@/lib/graph'

export type UpscaleRequest = { w: number; h: number; model: string; redraw: number; face: boolean }

const FACTORS = [1.5, 2, 3, 4]
const REDRAW = [
  { value: 0, label: 'Tắt', title: 'Chỉ phóng bằng ESRGAN: nhanh (vài giây), giữ nguyên ảnh' },
  { value: 0.2, label: 'Nhẹ', title: 'Thêm chút chi tiết, gần như không đổi ảnh' },
  { value: 0.3, label: 'Vừa', title: 'Chi tiết rõ hơn (tóc, vải, trang sức), nên dùng' },
  { value: 0.4, label: 'Mạnh', title: 'Nhiều chi tiết mới, có thể đổi nhẹ vài chỗ' },
]
/** friendly names for the bundled models; any other file in models/upscale_models shows its own name */
const MODEL_LABELS: Record<string, string> = {
  'RealESRGAN_x4plus.pth': 'Thường (2.5D, ảnh thật)',
  'RealESRGAN_x4plus_anime_6B.pth': 'Anime, nét vẽ',
}
// MakeTileSEGS tiles in transform.ts: 768 px with >= 128 overlap; ~40 s a tile in turbo on this Mac
// (measured: 1248×1824 ×1.5, redraw 0.3 + face fix, 15 tiles in 700 s)
const tiles = (w: number, h: number) => Math.ceil((w - 128) / 640) * Math.ceil((h - 128) / 640)
const SECS_PER_TILE = 40
/** output cap: past it redraw takes hours and may run out of memory (4096 long side ≈ 9–16 MP) */
const MAX_SIDE = 4096
const r8 = (n: number) => Math.round(n / 8) * 8

type Props = {
  files: string[]
  meta: Record<string, Values>
  source: ImageSource | null
  setSource: (s: ImageSource | null) => void
  onSubmit: (r: UpscaleRequest) => void
}

export function UpscalePage({ files, meta, source, setSource, onSubmit }: Props) {
  const size = useImageSize(source?.src)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('')
  const [factor, setFactor] = useState(2)
  const [redraw, setRedraw] = useState(0.3)
  // face fix on by default only for app images: on an outside photo it paints the app's default face
  const [faceSet, setFaceSet] = useState<{ src: string; on: boolean } | null>(null)
  const face = source && faceSet?.src === source.src ? faceSet.on : source?.params != null
  useEffect(() => {
    fetch('/models/upscale_models')
      .then((r) => r.json())
      .then((names: string[]) => setModels(names))
      .catch(() => setModels([]))
  }, [])
  const chosen = models.includes(model) ? model : (models[0] ?? '')
  const maxF = size ? MAX_SIDE / Math.max(size.w, size.h) : Infinity
  const fits = FACTORS.filter((f) => f <= maxF)
  const f = factor <= maxF ? factor : (fits.at(-1) ?? maxF)
  const [w, h] = size ? [r8(size.w * f), r8(size.h * f)] : [0, 0]
  const n = redraw ? tiles(w, h) : 0

  return (
    <SourcePicker files={files} meta={meta} source={source} setSource={setSource}>
      {source && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <img src={source.src} alt="Ảnh cần phóng to" className="mx-auto max-h-[65vh] rounded-md object-contain" />
          <div className="flex flex-col gap-4 text-sm">
            <Pills
              label="Phóng"
              options={FACTORS.map((x) =>
                x > maxF ? { value: x, label: <span className="line-through opacity-50">×{x}</span>, title: `Vượt trần ${MAX_SIDE} px cạnh dài` } : { value: x, label: `×${x}` },
              )}
              value={f}
              onChange={(x) => x <= maxF && setFactor(x)}
            />
            {size && (
              <p className="text-muted-foreground tabular-nums">
                {size.w}×{size.h} → <span className="text-foreground font-medium">{w}×{h}</span>
                {fits.length < FACTORS.length && (
                  <span className="block text-xs">
                    Trần {MAX_SIDE} px cạnh dài (lớn hơn thì rất lâu, dễ hết bộ nhớ)
                    {fits.length ? '.' : maxF > 1 ? `: ảnh này chỉ phóng được ×${maxF.toFixed(2)}.` : ': ảnh này đã đủ lớn.'}
                  </span>
                )}
              </p>
            )}
            <Pills
              label="Model"
              options={models.map((m) => ({ value: m, label: MODEL_LABELS[m] ?? m.replace(/\.(pth|safetensors)$/, '') }))}
              value={chosen}
              onChange={setModel}
            />
            {models.length ? (
              <p className="text-muted-foreground -mt-2 text-xs">Model luôn phóng ×4 rồi thu về kích thước đích, nên bước này tốn như nhau ở mọi mức phóng.</p>
            ) : (
              <p className="text-destructive text-xs">Chưa có model nào trong models/upscale_models.</p>
            )}
            <div className="space-y-1.5">
              <Pills label="Thêm chi tiết" options={REDRAW} value={redraw} onChange={setRedraw} />
              <p className="text-muted-foreground text-xs">
                {redraw
                  ? `Vẽ lại từng ô ~1 MP sau khi phóng: ${n} ô, khoảng ${Math.max(1, Math.round((n * SECS_PER_TILE) / 60))} phút.`
                  : 'Chỉ phóng bằng model ESRGAN, vài giây, không đổi nội dung.'}
              </p>
            </div>
            <label className="flex items-center justify-between gap-3">
              <span>
                Sửa mặt sau khi phóng
                <span className="text-muted-foreground block text-xs">Vẽ lại gương mặt cho sắc ở kích thước mới</span>
              </span>
              <Switch checked={face} onCheckedChange={(on) => setFaceSet({ src: source.src, on })} />
            </label>
            <RunButton label="Phóng to" icon={<Maximize />} disabled={!size || !chosen || f <= 1} onClick={() => onSubmit({ w, h, model: chosen, redraw, face })} />
          </div>
        </div>
      )}
    </SourcePicker>
  )
}
