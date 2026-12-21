import { Brush, ImagePlus, Loader2, Maximize, Shuffle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { viewInputUrl, type ExternalImage } from '@/lib/comfy'

export type ExternalTool = 'edit' | 'vary' | 'upscale'

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp']

/** Drop zone for the Ảnh ngoài tab: drag files in, pick several, or paste (⌘V) anywhere on the page. */
export function ExternalDrop({ onAdd }: { onAdd: (files: File[]) => Promise<void> }) {
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const add = async (list: FileList | File[] | null | undefined) => {
    const files = [...(list ?? [])].filter((f) => ACCEPT.includes(f.type))
    if (!files.length || busy) return
    setBusy(true)
    try {
      await onAdd(files)
    } finally {
      setBusy(false)
    }
  }
  // paste works while the tab is open, wherever the focus is (except text boxes)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea')) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) (e.preventDefault(), void add(files))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })
  const mac = /Mac/.test(navigator.platform)
  return (
    <label
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), void add(e.dataTransfer.files))}
      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center text-sm transition ${
        over ? 'border-primary bg-primary/10' : 'hover:border-foreground/30'
      }`}
    >
      {busy ? <Loader2 className="text-muted-foreground size-6 animate-spin" /> : <ImagePlus className="text-muted-foreground size-6" />}
      <span className="font-medium">{busy ? 'Đang tải lên…' : 'Kéo ảnh vào đây hoặc bấm để chọn'}</span>
      <span className="text-muted-foreground text-xs">PNG, JPG, WebP · chọn được nhiều ảnh · dán bằng {mac ? '⌘' : 'Ctrl'}+V</span>
      <input type="file" multiple accept={ACCEPT.join(',')} className="sr-only" onChange={(e) => (void add(e.target.files), (e.target.value = ''))} />
    </label>
  )
}

/** The imported images, each with the tools that work on any picture. */
export function ExternalGrid({
  items,
  onOpen,
  onRemove,
}: {
  items: ExternalImage[]
  onOpen: (tool: ExternalTool, x: ExternalImage) => void
  onRemove: (x: ExternalImage) => void
}) {
  if (!items.length)
    return (
      <div className="text-muted-foreground rounded-lg border border-dashed px-6 py-16 text-center text-sm">
        Chưa có ảnh ngoài. Thêm ảnh từ máy để sửa vùng, tạo biến thể hoặc phóng to.
      </div>
    )
  const tools: [ExternalTool, string, typeof Brush][] = [
    ['edit', 'Sửa', Brush],
    ['vary', 'Biến thể', Shuffle],
    ['upscale', 'Phóng to', Maximize],
  ]
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
      {items.map((x) => (
        <figure key={x.path} className="group space-y-2">
          <div className="bg-muted relative aspect-[3/4] overflow-hidden rounded-lg ring-1 ring-border">
            <img src={viewInputUrl(x.path)} alt={x.name} loading="lazy" className="size-full object-cover" />
            <button
              onClick={() => onRemove(x)}
              title="Bỏ khỏi danh sách"
              aria-label={`Bỏ ${x.name} khỏi danh sách`}
              className="absolute top-1.5 right-1.5 rounded-md bg-black/60 p-1.5 text-white opacity-0 transition outline-none group-hover:opacity-100 hover:bg-black/80 focus-visible:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <figcaption className="text-muted-foreground truncate text-xs" title={x.name}>
            {x.name}
          </figcaption>
          <div className="flex gap-1">
            {tools.map(([t, label, Icon]) => (
              <Button key={t} variant="secondary" size="sm" className="h-7 flex-1 gap-1 px-1.5 text-xs" onClick={() => onOpen(t, x)}>
                <Icon className="size-3.5" /> {label}
              </Button>
            ))}
          </div>
        </figure>
      ))}
    </div>
  )
}
