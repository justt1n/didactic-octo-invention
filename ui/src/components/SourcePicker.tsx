import { ImagePlus, Replace } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { readPngParams, viewUrl } from '@/lib/comfy'
import type { Values } from '@/lib/graph'

/** Image a tab works on: an app output (params known) or a file from this computer (params null). */
export type ImageSource = { src: string; params: Values | null; name: string }

const SHOWN = 60

type Props = {
  files: string[]
  meta: Record<string, Values>
  source: ImageSource | null
  setSource: (s: ImageSource | null) => void
  /** what to show once an image is picked */
  children: ReactNode
}

/** Pick an image from the library or this computer; once picked, show its name, a change button and `children`. */
export function SourcePicker({ files, meta, source, setSource, children }: Props) {
  const [all, setAll] = useState(false)
  // free an uploaded file's blob URL once another image replaces it (not on unmount: the tab keeps its source)
  const shown = useRef(source?.src)
  useEffect(() => {
    if (shown.current !== source?.src && shown.current?.startsWith('blob:')) URL.revokeObjectURL(shown.current)
    shown.current = source?.src
  }, [source?.src])

  if (source)
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground truncate">{source.name}</span>
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => setSource(null)}>
            <Replace /> Đổi ảnh
          </Button>
        </div>
        {children}
      </div>
    )

  // params from history, else the PNG's own text chunk; null = made outside the app
  const pick = async (f: string) => {
    const params = meta[f] ?? (await readPngParams(f).catch(() => null))
    setSource({ src: viewUrl(f), params, name: f })
  }
  const upload = (f: File | undefined) => f && setSource({ src: URL.createObjectURL(f), params: null, name: f.name })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild>
          <label className="cursor-pointer">
            <ImagePlus /> Tải ảnh từ máy
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </Button>
        <span className="text-muted-foreground text-sm">hoặc chọn một ảnh trong thư viện:</span>
      </div>
      {files.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-12 text-center text-sm">Thư viện chưa có ảnh.</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
          {(all ? files : files.slice(0, SHOWN)).map((f) => (
            <button
              key={f}
              onClick={() => pick(f)}
              className="bg-muted aspect-square overflow-hidden rounded-md ring-1 ring-border outline-none transition hover:ring-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <img src={viewUrl(f, true)} alt={f} loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {!all && files.length > SHOWN && (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          Xem tất cả {files.length} ảnh
        </Button>
      )}
    </div>
  )
}

/** Natural size of an image URL, once loaded. */
export function useImageSize(src: string | undefined) {
  const [size, setSize] = useState<{ src: string; w: number; h: number } | null>(null)
  useEffect(() => {
    if (!src) return
    const im = new Image()
    im.onload = () => setSize({ src, w: im.naturalWidth, h: im.naturalHeight })
    im.onerror = () => toast.error('Không đọc được ảnh này', { description: 'File hỏng hoặc không phải ảnh. Chọn ảnh khác.' })
    im.src = src
  }, [src])
  return size?.src === src ? size : null
}
