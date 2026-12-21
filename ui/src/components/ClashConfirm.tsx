import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { AppConfig, Values } from '@/lib/graph'
import { clashesOf } from '@/lib/random'

type Pending = { batch: Values[]; redraw: (i: number) => Values; known: Set<string>; resolve: (b: Values[] | null) => void }
/** redraws per image before giving up and sending it as it is */
const TRIES = 20

/**
 * Before a randomly drawn batch is sent: if a draw made a clashing pair, ask whether to send it anyway, redraw those
 * images, or cancel. Pairs in `known` (already in the form the user set up) don't count: a redraw can't change them.
 * `ask` resolves to the batch to send, or null when cancelled; render `dialog` once.
 */
export function useClashConfirm(cfg: AppConfig) {
  const [pending, setPending] = useState<Pending | null>(null)
  const fresh = (v: Values, known: Set<string>) => clashesOf(cfg, v).filter((c) => !known.has(c))

  const ask = (batch: Values[], redraw: (i: number) => Values, known: string[] = []): Promise<Values[] | null> => {
    const k = new Set(known)
    if (!batch.some((v) => fresh(v, k).length)) return Promise.resolve(batch)
    return new Promise((resolve) => setPending({ batch, redraw, known: k, resolve }))
  }
  const close = (b: Values[] | null) => (pending?.resolve(b), setPending(null))
  const redrawAll = () => {
    if (!pending) return
    const { batch, redraw, known } = pending
    close(
      batch.map((v, i) => {
        let x = v
        for (let t = 0; t < TRIES && fresh(x, known).length; t++) x = redraw(i)
        return x
      }),
    )
  }

  const rows = pending?.batch.map((v, i) => [i, fresh(v, pending.known)] as const).filter(([, c]) => c.length) ?? []
  const dialog = (
    <Dialog open={!!pending} onOpenChange={(o) => !o && close(null)}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>Có cặp mâu thuẫn</DialogTitle>
        <DialogDescription>
          {rows.length}/{pending?.batch.length} ảnh bốc ra cặp dễ thành ảnh vô lý. Vẫn tạo (đôi khi ra ảnh lạ mà đẹp), hay bốc lại riêng các ảnh này?
        </DialogDescription>
        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
          {rows.map(([i, c]) => (
            <li key={i}>
              <span className="text-muted-foreground">Ảnh {i + 1}:</span> <span className="text-amber-300">{c.join(' · ')}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button variant="ghost" onClick={() => close(null)}>
            Huỷ
          </Button>
          <Button variant="outline" onClick={() => pending && close(pending.batch)}>
            Vẫn tạo
          </Button>
          <Button onClick={redrawAll} autoFocus>
            Bốc lại {rows.length} ảnh
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
  return { ask, dialog }
}
