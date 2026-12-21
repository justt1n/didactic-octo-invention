import { Tags } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { AppConfig } from '@/lib/graph'
import { knownTags, sentenceToTags } from '@/lib/keywords'

/**
 * "Tách tag từ câu": paste an English sentence, get its keywords as comma tags (lib/keywords.ts, no text model), edit
 * them, then add them to the scene description of Tạo ảnh.
 */
export function KeywordsButton({ cfg, onUse }: { cfg: AppConfig; onUse: (tags: string) => void }) {
  const [open, setOpen] = useState(false)
  const [sentence, setSentence] = useState('')
  const [tags, setTags] = useState('')
  const known = useMemo(() => knownTags(cfg), [cfg])
  const close = () => (setOpen(false), setSentence(''), setTags(''))
  return (
    <>
      <Button variant="outline" className="h-8 gap-1.5" onClick={() => setOpen(true)} title="Dán một câu tiếng Anh, app tách ra thành tag">
        <Tags /> Tách tag từ câu
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>Tách tag từ câu tiếng Anh</DialogTitle>
          <DialogDescription>
            Dán câu mô tả tiếng Anh. App cắt câu thành từ khoá ngay trên máy, không dùng AI: bỏ mạo từ, giới từ, đại từ; động từ thành dạng -ing; cụm có sẵn
            trong từ điển (vd: looking at viewer) giữ nguyên. Sửa lại nếu cần rồi thêm vào ô mô tả cảnh.
          </DialogDescription>
          <Textarea
            className="min-h-28"
            value={sentence}
            onChange={(e) => (setSentence(e.target.value), setTags(sentenceToTags(e.target.value, known)))}
            placeholder="A young woman in a flowing white hanfu stands on a misty cliff at dawn, wind lifting her long black hair, looking at viewer."
            aria-label="Câu tiếng Anh"
            autoFocus
          />
          <div className="space-y-1.5">
            <Label htmlFor="keywords-out">Tag</Label>
            <Textarea id="keywords-out" className="min-h-20 font-mono text-xs" value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              Huỷ
            </Button>
            <Button disabled={!tags.trim()} onClick={() => (onUse(tags.trim()), close())}>
              Thêm vào mô tả cảnh
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
