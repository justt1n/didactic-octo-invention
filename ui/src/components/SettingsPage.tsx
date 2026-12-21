import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { DefaultsEditor } from '@/components/DefaultsEditor'
import { Disclaimer } from '@/components/Disclaimer'
import { RevealEditor } from '@/components/RevealEditor'
import { probe, saveSettings, type Settings } from '@/lib/comfy'
import type { AppConfig, DefaultsOverride } from '@/lib/graph'
import type { RevealTier } from '@/lib/reveal'

type Props = {
  settings: Settings
  onSaved: (s: Settings) => void
  cfg: AppConfig
  reveal: { defaultTiers: RevealTier[]; edited: boolean; onTiers: (t: RevealTier[] | null) => void }
  defaults: { base: AppConfig; edited: boolean; onDefaults: (o: DefaultsOverride | null) => void }
}

export function SettingsPage({ settings, onSaved, cfg, reveal, defaults }: Props) {
  const [url, setUrl] = useState(settings.colabUrl)
  // settings load after a reload straight onto this page: take the stored URL, so "Lưu địa chỉ" cannot save an empty box over it
  const [loaded, setLoaded] = useState(settings.colabUrl)
  if (loaded !== settings.colabUrl) {
    setLoaded(settings.colabUrl)
    setUrl(settings.colabUrl)
  }
  const [checking, setChecking] = useState(false)
  const [gpu, setGpu] = useState<string | null | undefined>(undefined)
  const clean = url.trim().replace(/\/+$/, '')

  const check = async () => {
    setChecking(true)
    setGpu(await probe(clean))
    setChecking(false)
  }

  const save = async (next: Settings) => {
    try {
      await saveSettings(next)
      onSaved(next)
      toast.success(next.useColab ? 'Ưu tiên chạy trên Colab' : 'Chạy trên máy')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-5 py-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Cài đặt</h1>
        <p className="text-muted-foreground text-sm">
          Khi bật, ảnh được tạo trên GPU Colab. Nếu Colab không phản hồi hoặc bị ngắt giữa chừng, app tự chạy trên máy. Ảnh luôn được
          lưu về máy.
        </p>
      </header>

      <Disclaimer />

      <section className="space-y-3 rounded-lg border p-4">
        <Label htmlFor="colab-url">Địa chỉ Colab</Label>
        <div className="flex gap-2">
          <Input
            id="colab-url"
            placeholder="https://xxxx.trycloudflare.com"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              setGpu(undefined)
            }}
          />
          <Button variant="outline" onClick={check} disabled={!clean || checking}>
            {checking && <Loader2 className="animate-spin" />}
            Kiểm tra
          </Button>
        </div>
        <p className="text-muted-foreground text-xs" role="status">
          {gpu === undefined
            ? 'Chạy notebook colab/xianxia_colab.ipynb, dán URL nó in ra.'
            : gpu
              ? `Đã kết nối: ${gpu}`
              : 'Không kết nối được. Notebook còn chạy không? URL đổi mỗi lần chạy lại.'}
        </p>
      </section>

      <section className="flex items-center justify-between gap-4 rounded-lg border p-4">
        <div>
          <Label htmlFor="use-colab">Ưu tiên Colab</Label>
          <p className="text-muted-foreground text-xs">Tắt thì mọi ảnh chạy trên máy.</p>
        </div>
        <Switch
          id="use-colab"
          checked={settings.useColab}
          disabled={!clean}
          onCheckedChange={(on) => save({ colabUrl: clean, useColab: on })}
        />
      </section>

      {clean !== settings.colabUrl && (
        <Button onClick={() => save({ ...settings, colabUrl: clean })}>Lưu địa chỉ</Button>
      )}

      <DefaultsEditor cfg={cfg} {...defaults} />

      <RevealEditor cfg={cfg} {...reveal} />
    </div>
  )
}
