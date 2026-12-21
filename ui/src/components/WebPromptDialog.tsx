import { ClipboardPaste } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

/**
 * "Dán prompt từ web": a button and the dialog that takes a whole Civitai / A1111 / Forge generation-data block.
 * `onImport` resolves false when nothing in it was usable (the dialog then stays open).
 */
export function WebPromptButton({ onImport }: { onImport: (text: string) => Promise<boolean> }) {
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  return (
    <>
      <Button
        variant="outline"
        className="h-8 gap-1.5"
        onClick={() => setPasting(true)}
        title="Dán nguyên khối prompt + thông số chép từ Civitai, A1111, Forge"
      >
        <ClipboardPaste /> Dán prompt từ web
      </Button>
      <Dialog open={pasting} onOpenChange={setPasting}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>Dán prompt từ web</DialogTitle>
          <DialogDescription>
            Chép nguyên khối "generation data" từ Civitai, A1111 hay Forge: prompt, dòng Negative prompt và dòng Steps, Sampler, Seed… Model SDXL nạp vào Tạo
            ảnh (prompt đưa vào ô sửa tay); model Anima hay Z-Image nạp vào Mô tả tự nhiên. Xem lại rồi mới bấm Tạo ảnh.
          </DialogDescription>
          <Textarea
            className="min-h-48 font-mono text-xs"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={
              'masterpiece, best quality, 1girl, ...\nNegative prompt: worst quality, ...\nSteps: 26, CFG scale: 4.5, Sampler: Euler a, Seed: 123, Model: ...'
            }
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasting(false)}>
              Huỷ
            </Button>
            <Button disabled={!pasted.trim()} onClick={() => void onImport(pasted).then((ok) => ok && (setPasting(false), setPasted('')))}>
              Nạp vào form
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
