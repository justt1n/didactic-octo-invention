import { Eraser, Paintbrush, Undo2, Wand2, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { cropBox } from '@/lib/edit'

/** What the graph needs: the full image to paste into, the crop around the painted area and its mask, where/how big to paint. */
export type EditRequest = {
  full: Blob
  crop: Blob
  /** white = repaint, crop-sized */
  mask: Blob
  x: number
  y: number
  cw: number
  ch: number
  /** size the crop is painted at (~1 MP, SDXL's native area) */
  w: number
  h: number
  /** full image width / height */
  aspect: number
  /** the crop is the whole image, so the image's own prompt still describes it */
  whole: boolean
  prompt: string
  strength: number
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'))
function canvasOf(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  return c
}

const STROKE = '#ff2d6f'
const UNDO = 10
const zoomTo = (z: number) => Math.min(4, Math.max(1, z))
/** round brush outline as the mouse cursor (browsers drop cursor images over 128 px: then a crosshair) */
const cursorOf = (d: number) => {
  const r = d / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d + 2}" height="${d + 2}"><circle cx="${r + 1}" cy="${r + 1}" r="${r}" fill="none" stroke="black" stroke-width="2"/><circle cx="${r + 1}" cy="${r + 1}" r="${r}" fill="none" stroke="white"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${r + 1} ${r + 1}, crosshair`
}

/** Paint the area to change over the image, describe the change, and send it to be inpainted. */
export function EditPanel({ src, onSubmit }: { src: string; onSubmit: (r: EditRequest) => void }) {
  const img = useRef<HTMLImageElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const last = useRef<[number, number] | null>(null)
  // ponytail: full-canvas snapshots (~9 MB each on a 2 MP image), strokes as paths if memory bites
  const undos = useRef<ImageData[]>([])
  const [brush, setBrush] = useState(40)
  const [erase, setErase] = useState(false)
  const [box, setBox] = useState<ReturnType<typeof cropBox>>(null)
  const [zoom, setZoom] = useState(1)
  /** natural size, and the height shown at zoom 1 */
  const [dims, setDims] = useState({ w: 1, h: 1, shown: 0 })
  const [prompt, setPrompt] = useState('')
  const [strength, setStrength] = useState(0.7)
  const [busy, setBusy] = useState(false)

  const ctx2d = () => canvas.current!.getContext('2d', { willReadFrequently: true })!
  /** crop around what is painted now, shown as a dashed frame */
  const measure = () => {
    const { width: W, height: H } = canvas.current!
    const b = cropBox(ctx2d().getImageData(0, 0, W, H).data, W, H)
    setBox(b)
    return b
  }
  const snapshot = () => {
    const c = canvas.current!
    undos.current = [...undos.current.slice(1 - UNDO), ctx2d().getImageData(0, 0, c.width, c.height)]
  }

  const undo = () => {
    const prev = undos.current.pop()
    if (prev) {
      ctx2d().putImageData(prev, 0, 0)
      measure()
    }
    return !!prev
  }

  useEffect(() => {
    // Ctrl/Cmd+Z: undo a stroke (text fields keep their own undo)
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
      if (undo()) e.preventDefault()
    }
    // Ctrl+wheel / trackpad pinch zooms; plain wheel scrolls (pans) the zoomed image
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setZoom((z) => zoomTo(z * Math.exp(-e.deltaY * 0.002)))
    }
    const v = view.current!
    window.addEventListener('keydown', onKey)
    v.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKey)
      v.removeEventListener('wheel', onWheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- undo only touches refs and setters
  }, [])

  // canvas works in image pixels; CSS scales it over the <img>
  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height]
  }
  const paint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget
    const ctx = ctx2d()
    const p = at(e)
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
    ctx.strokeStyle = STROKE
    ctx.lineWidth = (brush * c.width) / c.getBoundingClientRect().width // brush is in screen pixels
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(...(last.current ?? p))
    ctx.lineTo(...p)
    ctx.stroke()
    last.current = p
  }
  const clear = () => {
    const c = canvas.current!
    snapshot()
    ctx2d().clearRect(0, 0, c.width, c.height)
    setBox(null)
  }

  const submit = async () => {
    const m = canvas.current!
    const im = img.current!
    const { width: W, height: H } = m
    const b = measure()
    if (!b) return toast.warning('Chưa tô vùng nào cần sửa')
    setBusy(true)
    try {
      const { x, y, cw, ch } = b
      const [full, crop, mask] = await Promise.all([
        toBlob(canvasOf(W, H, (c) => c.drawImage(im, 0, 0))),
        toBlob(canvasOf(cw, ch, (c) => c.drawImage(im, x, y, cw, ch, 0, 0, cw, ch))),
        // strokes turned white, over black
        toBlob(
          canvasOf(cw, ch, (c) => {
            c.drawImage(m, x, y, cw, ch, 0, 0, cw, ch)
            c.globalCompositeOperation = 'source-in'
            c.fillStyle = 'white'
            c.fillRect(0, 0, cw, ch)
            c.globalCompositeOperation = 'destination-over'
            c.fillStyle = 'black'
            c.fillRect(0, 0, cw, ch)
          }),
        ),
      ])
      onSubmit({ full, crop, mask, ...b, aspect: W / H, whole: cw === W && ch === H, prompt: prompt.trim(), strength })
    } catch (err) {
      toast.error('Không tạo được ảnh vùng tô', { description: String(err) })
    } finally {
      setBusy(false)
    }
  }

  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-2">
        <div ref={view} className="max-h-[72vh] overflow-auto">
          <div className="relative mx-auto w-fit">
            <img
              ref={img}
              src={src}
              alt="Ảnh cần sửa"
              className={`rounded-md object-contain select-none ${zoom > 1 ? 'max-w-none' : 'max-h-[70vh]'}`}
              style={zoom > 1 ? { height: dims.shown * zoom } : undefined}
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h, clientHeight: shown } = e.currentTarget
                const c = canvas.current!
                c.width = w
                c.height = h
                undos.current = []
                setDims({ w, h, shown })
                setZoom(1)
                setBox(null)
              }}
            />
            <canvas
              ref={canvas}
              className="absolute inset-0 h-full w-full touch-none opacity-55"
              style={{ cursor: cursorOf(brush) }}
              aria-label="Tô vùng cần sửa"
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                snapshot()
                last.current = null
                paint(e)
              }}
              onPointerMove={(e) => e.buttons === 1 && paint(e)}
              onPointerUp={measure}
            />
            {box && (
              <div
                className="pointer-events-none absolute rounded-sm border-2 border-dashed border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                style={{ left: pct(box.x, dims.w), top: pct(box.y, dims.h), width: pct(box.cw, dims.w), height: pct(box.ch, dims.h) }}
              />
            )}
          </div>
        </div>
        <div className="text-muted-foreground flex items-center gap-1 text-xs">
          <Button variant="ghost" size="icon" className="size-7" onClick={() => setZoom((z) => zoomTo(z / 1.5))} disabled={zoom === 1} aria-label="Thu nhỏ">
            <ZoomOut />
          </Button>
          <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" className="size-7" onClick={() => setZoom((z) => zoomTo(z * 1.5))} disabled={zoom === 4} aria-label="Phóng to">
            <ZoomIn />
          </Button>
          <span className="ml-2">Ctrl + lăn chuột để zoom, lăn chuột để di chuyển.</span>
        </div>
      </div>

      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <Button variant={erase ? 'outline' : 'secondary'} size="sm" onClick={() => setErase(false)} aria-pressed={!erase}>
            <Paintbrush /> Tô
          </Button>
          <Button variant={erase ? 'secondary' : 'outline'} size="sm" onClick={() => setErase(true)} aria-pressed={erase}>
            <Eraser /> Tẩy
          </Button>
          <Button variant="ghost" size="sm" onClick={undo} title="Ctrl/Cmd+Z">
            <Undo2 /> Hoàn tác
          </Button>
          <Button variant="ghost" size="sm" onClick={clear}>
            Xoá vùng tô
          </Button>
        </div>
        <label className="space-y-2">
          <span className="text-muted-foreground flex justify-between">
            Cỡ cọ <span className="tabular-nums">{brush} px</span>
          </span>
          <Slider min={5} max={120} step={5} value={[brush]} onValueChange={([v]) => setBrush(v)} aria-label="Cỡ cọ" />
        </label>

        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Vùng tô sẽ thành gì? (tiếng Anh, vd: red hairpin, golden earrings). Để trống = vẽ lại cho đẹp hơn (tay, mặt lỗi...)"
          aria-label="Mô tả thay đổi"
          className="min-h-24"
        />

        <div className="space-y-2">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Mức thay đổi</span>
            <span className="tabular-nums">{strength.toFixed(2)}</span>
          </div>
          <Slider min={0.3} max={1} step={0.05} value={[strength]} onValueChange={([v]) => setStrength(v)} aria-label="Mức thay đổi" />
          <p className="text-muted-foreground text-xs">Thấp: giữ hình khối cũ, chỉ chỉnh chi tiết. Cao (≥0,85): vẽ mới hẳn vùng tô.</p>
        </div>

        <Button onClick={submit} disabled={busy}>
          <Wand2 /> Sửa vùng tô
        </Button>
        <p className="text-muted-foreground text-xs">
          {box
            ? box.cw === dims.w && box.ch === dims.h
              ? `Khung cắt (nét đứt) phủ cả ảnh: vẽ ở ${box.w}×${box.h}; ảnh của app thì dùng cả prompt gốc.`
              : `Khung cắt (nét đứt) ${box.cw}×${box.ch} được vẽ ở ${box.w}×${box.h} chỉ theo mô tả trên, rồi ghép lại.`
            : 'Vùng quanh nét tô được cắt ra (khung nét đứt), phóng to ~1 MP để vẽ cho sắc, rồi ghép lại; phần ngoài nét tô giữ nguyên.'}
        </p>
      </div>
    </div>
  )
}
