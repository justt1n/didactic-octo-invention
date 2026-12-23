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
import { ThemesEditor } from '@/components/ThemesEditor'
import { probe, saveSettings, type Settings } from '@/lib/comfy'
import type { AdultTheme, AppConfig, DefaultsOverride } from '@/lib/graph'
import type { RevealTier } from '@/lib/reveal'

type Props = {
  settings: Settings
  onSaved: (s: Settings) => void
  cfg: AppConfig
  reveal: { defaultTiers: RevealTier[]; edited: boolean; onTiers: (t: RevealTier[] | null) => void }
  defaults: { base: AppConfig; edited: boolean; onDefaults: (o: DefaultsOverride | null) => void }
  themes: { defaultThemes: AdultTheme[]; edited: boolean; onThemes: (t: AdultTheme[] | null) => void }
  layout: Layout
  onLayout: (l: Layout) => void
}

/** pro: icon rail + control panel + results; classic: the original sidebar + stacked pages */
export type Layout = 'pro' | 'classic'

const LAYOUTS: [Layout, string, string][] = [
  ['pro', 'Pro', 'Cột điều khiển bên trái, kết quả bên phải'],
  ['classic', 'Cổ điển', 'Giao diện gốc: menu chữ, mọi thứ xếp dọc một trang'],
]

export function SettingsPage({ settings, onSaved, cfg, reveal, defaults, themes, layout, onLayout }: Props) {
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
        <Label>Giao diện</Label>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Giao diện">
          {LAYOUTS.map(([id, name, hint]) => (
            <button
              key={id}
              role="radio"
              aria-checked={layout === id}
              onClick={() => onLayout(id)}
              className={`rounded-md border p-3 text-left text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                layout === id ? 'border-primary bg-primary/10' : 'hover:border-foreground/25'
              }`}
            >
              <span className="block font-medium">{name}</span>
              <span className="text-muted-foreground text-xs">{hint}</span>
            </button>
          ))}
        </div>
      </section>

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

      <ThemesEditor cfg={cfg} {...themes} />
    </div>
  )
}
