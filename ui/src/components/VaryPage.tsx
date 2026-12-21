import { Shuffle } from 'lucide-react'
import { useState } from 'react'
import { Pills, RunButton } from '@/components/Controls'
import { SourcePicker, useImageSize, type ImageSource } from '@/components/SourcePicker'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import type { AppConfig, Values } from '@/lib/graph'

export type VaryRequest = { w: number; h: number; strength: number; count: number; prompt: string; mode: string }

const COUNTS = [1, 2, 4, 8]

type Props = {
  cfg: AppConfig
  files: string[]
  meta: Record<string, Values>
  source: ImageSource | null
  setSource: (s: ImageSource | null) => void
  onSubmit: (r: VaryRequest) => void
}

/** Base-pass size for a source: ~1 MP (SDXL's native area) in its own ratio, multiples of 64. */
function varySize(w: number, h: number) {
  const s = Math.sqrt((1024 * 1024) / (w * h))
  return [Math.round((w * s) / 64) * 64, Math.round((h * s) / 64) * 64]
}

export function VaryPage({ cfg, files, meta, source, setSource, onSubmit }: Props) {
  const size = useImageSize(source?.src)
  const [strength, setStrength] = useState(0.6)
  const [count, setCount] = useState(4)
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState(cfg.modes.find((m) => m.id === 'hq')?.id ?? cfg.modes[0]?.id ?? '')
  const outside = source?.params == null

  return (
    <SourcePicker files={files} meta={meta} source={source} setSource={setSource}>
      {source && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <img src={source.src} alt="Ảnh gốc" className="mx-auto max-h-[65vh] rounded-md object-contain" />
          <div className="flex flex-col gap-4 text-sm">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Mức khác ảnh gốc</span>
                <span className="tabular-nums">{strength.toFixed(2)}</span>
              </div>
              <Slider min={0.3} max={0.95} step={0.05} value={[strength]} onValueChange={([v]) => setStrength(v)} aria-label="Mức khác ảnh gốc" />
              <p className="text-muted-foreground text-xs">Thấp (0,3–0,5): giữ bố cục, đổi chi tiết, nét mặt, nếp vải. Cao (0,7+): chỉ giữ màu và bố cục chung.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="vary-prompt">{outside ? 'Mô tả ảnh' : 'Prompt bổ sung'}</Label>
              <Textarea
                id="vary-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  outside
                    ? 'Ảnh ngoài app nên cần mô tả (tiếng Anh), vd: woman in red hanfu, lotus pond, sunset'
                    : 'Tuỳ chọn, tiếng Anh. Thêm vào prompt gốc của ảnh, vd: rain, holding umbrella'
                }
              />
            </div>
            <Pills label="Chất lượng" options={cfg.modes.map((m) => ({ value: m.id, label: m.label, title: m.hint }))} value={mode} onChange={setMode} />
            <Pills label="Số ảnh" options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={setCount} />
            <RunButton
              label={`Tạo ${count} biến thể`}
              icon={<Shuffle />}
              disabled={!size || (outside && !prompt.trim())}
              onClick={() => {
                const [w, h] = varySize(size!.w, size!.h)
                onSubmit({ w, h, strength, count, prompt: prompt.trim(), mode })
              }}
            />
          </div>
        </div>
      )}
    </SourcePicker>
  )
}
