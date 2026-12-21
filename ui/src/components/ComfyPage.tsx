import { ExternalLink, Upload } from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Graph } from '@/lib/graph'

// the slice of the ComfyUI editor's globals this page drives
type LWidget = { name: string; value: unknown }
type LNode = { inputs?: { name: string }[]; widgets?: LWidget[]; connect: (slot: number, target: LNode, input: number) => unknown }
type LGraph = { add: (n: LNode) => void; arrange: () => void; serialize: () => unknown }
type Editor = Window & {
  app?: { loadGraphData: (data: unknown, clean: boolean, restoreView: boolean, name: string) => Promise<void> }
  LiteGraph?: { createNode: (type: string) => LNode | null }
  LGraph?: new () => LGraph
}

/**
 * API prompt -> editor graph, opened as a new workflow tab.
 * ponytail: own loader because app.loadApiJson of frontend 1.48 drops every link; switch back when it is fixed.
 */
async function openInEditor(w: Editor, prompt: Graph, name: string) {
  if (!w.app || !w.LiteGraph || !w.LGraph) throw new Error('ComfyUI chưa tải xong, đợi vài giây rồi bấm lại')
  const g = new w.LGraph()
  const nodes: Record<string, LNode> = {}
  const missing: string[] = []
  for (const [id, n] of Object.entries(prompt)) {
    const node = w.LiteGraph.createNode(n.class_type)
    if (!node) missing.push(n.class_type)
    else g.add((nodes[id] = node))
  }
  // twice: growing inputs (values.a -> values.b of a math node) only appear once the earlier one is linked
  for (let pass = 0; pass < 2; pass++)
    for (const [id, n] of Object.entries(prompt)) {
      const node = nodes[id]
      if (!node) continue
      for (const [k, v] of Object.entries(n.inputs)) {
        if (Array.isArray(v)) {
          const src = nodes[String(v[0])]
          const i = node.inputs?.findIndex((x) => x.name === k) ?? -1
          if (pass === 0 && src && i >= 0) src.connect(Number(v[1]), node, i)
        } else {
          const wd = node.widgets?.find((x) => x.name === k)
          if (wd) wd.value = v
        }
      }
    }
  g.arrange()
  await w.app.loadGraphData(g.serialize(), true, true, name)
  return missing
}

/** The full ComfyUI editor (same server, so same origin) with a button that loads the app's current workflow into it. */
export function ComfyPage({ prompt, visible }: { prompt: () => Graph; visible: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const load = async () => {
    try {
      const missing = await openInEditor(ref.current?.contentWindow as Editor, prompt(), 'Tiên Hiệp Studio')
      if (missing.length) toast.warning('Thiếu node trong ComfyUI', { description: missing.join(', ') })
      else toast.success('Đã mở thiết lập hiện tại thành tab "Tiên Hiệp Studio" trong ComfyUI')
    } catch (e) {
      toast.error('Không nạp được vào ComfyUI', { description: (e as Error).message })
    }
  }
  return (
    <div className={visible ? 'flex h-[calc(100svh-4rem)] flex-col lg:h-svh' : 'hidden'}>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <Button size="sm" onClick={load} title="Mở nhân vật, bộ đồ, cảnh, độ hở… đang chọn ở Studio thành một tab workflow mới trong ComfyUI">
          <Upload /> Nạp thiết lập Studio vào ComfyUI
        </Button>
        <Button size="sm" variant="ghost" asChild>
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink /> Mở tab riêng
          </a>
        </Button>
        <p className="text-muted-foreground ml-auto text-xs">Ảnh chạy từ đây vẫn lưu tên xianxia_app_… và hiện trong Thư viện.</p>
      </div>
      <iframe ref={ref} src="/" title="ComfyUI" className="min-h-0 w-full flex-1 border-0 bg-black" />
    </div>
  )
}
