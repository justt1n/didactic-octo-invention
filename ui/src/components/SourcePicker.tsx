import { ImagePlus, Replace } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { readPngParams, viewInputUrl, viewUrl, type ExternalImage } from '@/lib/comfy'
import type { Values } from '@/lib/graph'

/** Image a tab works on: an app output (params known) or a file from this computer (params null). */
export type ImageSource = { src: string; params: Values | null; name: string }

/** Pro layout: images are picked in the side panel (SourceList); the tab itself only shows its tool. */
export const SourceInPanel = createContext(false)
/** Images from the Ảnh ngoài tab, offered next to the library. */
export const ExternalImages = createContext<ExternalImage[]>([])

const SHOWN = 60

type Props = {
  files: string[]
  meta: Record<string, Values>
  source: ImageSource | null
  setSource: (s: ImageSource | null) => void
  /** what to show once an image is picked */
  children: ReactNode
}

// free an uploaded file's blob URL once another image replaces it (not on unmount: the tab keeps its source)
function useRevokeReplaced(src: string | undefined) {
  const shown = useRef(src)
  useEffect(() => {
    if (shown.current !== src && shown.current?.startsWith('blob:')) URL.revokeObjectURL(shown.current)
    shown.current = src
  }, [src])
}

/** Pick an image from the library or this computer; once picked, show its name, a change button and `children`. */
export function SourcePicker({ files, meta, source, setSource, children }: Props) {
  const inPanel = useContext(SourceInPanel)
  useRevokeReplaced(source?.src)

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
  if (inPanel)
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-16 text-center text-sm">
        Chọn một ảnh ở cột bên trái: trong thư viện, ảnh ngoài, hoặc tải từ máy.
      </p>
    )
  return <SourceChoices files={files} meta={meta} source={source} setSource={setSource} />
}

/** The choices themselves: upload, library, Ảnh ngoài. `compact`: narrow side panel, picked image stays highlighted. */
export function SourceChoices({ files, meta, source, setSource, compact }: Omit<Props, 'children'> & { compact?: boolean }) {
  const external = useContext(ExternalImages)
  const [tab, setTab] = useState<'library' | 'external'>('library')
  const [all, setAll] = useState(false)
  // params from history, else the PNG's own text chunk; null = made outside the app
  const pick = async (f: string) => {
    const params = meta[f] ?? (await readPngParams(f).catch(() => null))
    setSource({ src: viewUrl(f), params, name: f })
  }
  const upload = (f: File | undefined) => f && setSource({ src: URL.createObjectURL(f), params: null, name: f.name })
  const cell = (key: string, thumb: string, name: string, on: boolean, onClick: () => void) => (
    <button
      key={key}
      onClick={onClick}
      title={name}
      aria-pressed={compact ? on : undefined}
      className={`bg-muted aspect-square overflow-hidden rounded-md outline-none transition focus-visible:ring-3 focus-visible:ring-ring/60 ${
        on ? 'ring-primary ring-2' : 'ring-1 ring-border hover:ring-foreground/30'
      }`}
    >
      <img src={thumb} alt={name} loading="lazy" className="h-full w-full object-cover" />
    </button>
  )
  const list = tab === 'external' && external.length ? 'external' : 'library'
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild className={compact ? 'w-full' : undefined}>
          <label className="cursor-pointer">
            <ImagePlus /> Tải ảnh từ máy
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </Button>
        {external.length > 0 ? (
          <div className="bg-secondary/60 inline-flex rounded-md p-0.5 text-sm" role="group" aria-label="Nguồn ảnh">
            {(
              [
                ['library', `Thư viện · ${files.length}`],
                ['external', `Ảnh ngoài · ${external.length}`],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                aria-pressed={list === k}
                className={`rounded px-2.5 py-1 transition ${list === k ? 'bg-background text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {l}
              </button>
            ))}
          </div>
        ) : (
          !compact && <span className="text-muted-foreground text-sm">hoặc chọn một ảnh trong thư viện:</span>
        )}
      </div>
      {list === 'external' ? (
        <div className={`grid gap-2 ${compact ? 'grid-cols-3' : 'grid-cols-[repeat(auto-fill,minmax(120px,1fr))]'}`}>
          {external.map((x) =>
            cell(x.path, viewInputUrl(x.path), x.name, source?.src === viewInputUrl(x.path, true), () =>
              setSource({ src: viewInputUrl(x.path, true), params: null, name: x.name }),
            ),
          )}
        </div>
      ) : files.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-12 text-center text-sm">Thư viện chưa có ảnh.</p>
      ) : (
        <div className={`grid gap-2 ${compact ? 'grid-cols-3' : 'grid-cols-[repeat(auto-fill,minmax(120px,1fr))]'}`}>
          {(all ? files : files.slice(0, SHOWN)).map((f) => cell(f, viewUrl(f, true), f, source?.name === f, () => pick(f)))}
        </div>
      )}
      {list === 'library' && !all && files.length > SHOWN && (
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
