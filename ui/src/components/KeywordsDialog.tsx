import { LoaderCircle, Sparkles, Tags } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { AppConfig } from '@/lib/graph'
import { writeTags } from '@/lib/comfy'
import { knownTags, sentenceToTags } from '@/lib/keywords'
import { minorWordsIn } from '@/lib/reveal'

/**
 * "Tách tag từ câu": paste an English sentence, get its keywords as comma tags (lib/keywords.ts, no text model), or have
 * the local Qwen rewrite it as tags; edit them, then add them to the scene description of Tạo ảnh.
 */
export function KeywordsButton({ cfg, onUse }: { cfg: AppConfig; onUse: (tags: string) => void }) {
  const [open, setOpen] = useState(false)
  const [sentence, setSentence] = useState('')
  const [tags, setTags] = useState('')
  const known = useMemo(() => knownTags(cfg), [cfg])
  const [writing, setWriting] = useState(false)
  // a Qwen answer only lands if nothing changed since it was asked (sentence edited, dialog closed)
  const asked = useRef(0)
  const close = () => (asked.current++, setOpen(false), setSentence(''), setTags(''), setWriting(false))
  const qwen = () => {
    // the sentence is checked before the model sees it: a rewrite could drop the words that give an age away
    const minor = minorWordsIn(sentence)
    if (minor.length) return toast.error('Câu có từ không được phép', { description: minor.join(', ') })
    const id = ++asked.current
    setWriting(true)
    writeTags(sentence.trim())
      .then((t) => id === asked.current && setTags(t))
      .catch((e: Error) => id === asked.current && toast.error(e.message))
      .finally(() => id === asked.current && setWriting(false))
  }
  return (
    <>
      <Button variant="outline" className="h-8 gap-1.5" onClick={() => setOpen(true)} title="Dán một câu tiếng Anh, app tách ra thành tag">
        <Tags /> Tách tag từ câu
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>Tách tag từ câu tiếng Anh</DialogTitle>
          <DialogDescription>
            Dán câu mô tả tiếng Anh. App cắt câu thành tag Danbooru cho model SDXL ngay, không dùng AI: bỏ mạo từ, giới từ, đại từ; động từ thành dạng -ing; tóc
            tách thành độ dài + màu (long hair, silver hair); cụm có sẵn (looking at viewer, over shoulder, hand on hip) giữ nguyên. Viết lại bằng Qwen cho tag
            gọn kiểu SDXL hơn (vài giây), nhưng chỉ giữ phần cảnh: tư thế, hành động, nơi chốn, ánh sáng; tóc, mặt, quần áo bỏ đi vì đã có ở Nhân vật và Bộ đồ.
            Sửa lại nếu cần rồi thêm vào ô mô tả cảnh.
          </DialogDescription>
          <Textarea
            className="min-h-28"
            value={sentence}
            onChange={(e) => (asked.current++, setWriting(false), setSentence(e.target.value), setTags(sentenceToTags(e.target.value, known)))}
            placeholder="A young woman in a flowing white hanfu stands on a misty cliff at dawn, wind lifting her long black hair, looking at viewer."
            aria-label="Câu tiếng Anh"
            autoFocus
          />
          <div className="space-y-1.5">
            <Label htmlFor="keywords-out">Tag</Label>
            <Textarea id="keywords-out" className="min-h-20 font-mono text-xs" value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              className="mr-auto"
              disabled={writing || !sentence.trim()}
              onClick={qwen}
              title="AI trên máy (Qwen3 4B) viết lại câu thành tag"
            >
              {writing ? <LoaderCircle className="animate-spin" /> : <Sparkles />} Viết lại bằng Qwen
            </Button>
            <Button variant="ghost" onClick={close}>
              Huỷ
            </Button>
            <Button disabled={writing || !tags.trim()} onClick={() => (onUse(tags.trim()), close())}>
              Thêm vào mô tả cảnh
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
