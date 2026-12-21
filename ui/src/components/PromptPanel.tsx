import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CopyButton } from '@/components/MetaPanel'
import type { Graph, Values } from '@/lib/graph'
import { promptsOf, type PromptUse } from '@/lib/prompt'

/** Form keys of the hand-written prompts: the main one (first pass + hires) and FaceDetailer's own. */
const MAIN = 'prompt_override'
const FACE = 'face_override'
const keyOf = (u: PromptUse) => (u.passes.length === 1 && u.passes[0] === 'Sửa mặt' ? FACE : MAIN)
export const handWritten = (v: Values) => !!(v[MAIN] || v[FACE])

/**
 * "Prompt tổng": the exact prompts the form sends, pass by pass, after every pick, tier and lock is filled in.
 * Each can be taken over by hand; the picks above then stop changing it until it goes back to automatic.
 */
export function PromptPanel({ values, setValues, graphOf }: { values: Values; setValues: (v: Values) => void; graphOf: (v: Values) => Graph }) {
  const { positive, negative } = promptsOf(graphOf(values))
  // a box emptied while typing stays a box
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [negOpen, setNegOpen] = useState(false)
  const on = (k: string) => !!values[k] || open.has(k)
  const take = (k: string, text: string) => (setOpen(new Set(open).add(k)), setValues({ ...values, [k]: text }))
  const release = (k: string) => {
    const next = new Set(open)
    next.delete(k)
    setOpen(next)
    setValues({ ...values, [k]: '' })
  }
  // the main prompt taken over makes one text for every pass but the face: show its box once
  const shown = positive.filter((u, i) => !on(keyOf(u)) || positive.findIndex((x) => keyOf(x) === keyOf(u)) === i)

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-xs">
        Đúng những gì gửi tới ComfyUI, đã ghép đủ nhân vật, trang phục, cảnh, độ hở và tag chất lượng. Bấm <b>Sửa tay</b> để viết đè: khi đó các lựa chọn ở trên
        (kể cả độ hở) không đổi prompt đó nữa cho tới khi bấm <b>Về tự động</b>.
      </p>
      {shown.map((u) => {
        const k = keyOf(u)
        return (
          <Block
            key={k + u.passes.join()}
            title={k === FACE ? 'Prompt sửa mặt' : 'Prompt'}
            passes={k === MAIN && on(MAIN) ? positive.filter((x) => keyOf(x) === MAIN).flatMap((x) => x.passes) : u.passes}
            text={u.text}
            action={
              on(k) ? (
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => release(k)}>
                  Về tự động
                </Button>
              ) : (
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => take(k, u.text)}>
                  Sửa tay
                </Button>
              )
            }
          >
            {on(k) ? (
              <Textarea
                autoFocus
                className="min-h-28 font-mono text-xs"
                value={String(values[k] ?? '')}
                onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                placeholder="Để trống = dùng prompt tự động"
              />
            ) : undefined}
          </Block>
        )
      })}
      {negative.map((u) => (
        <Block
          key={'neg' + u.passes.join()}
          title="Negative"
          passes={u.passes}
          text={u.text}
          action={
            <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setNegOpen(!negOpen)}>
              {negOpen ? 'Xong' : 'Sửa phần của bạn'}
            </Button>
          }
        />
      ))}
      {negOpen && (
        <div className="space-y-1">
          <Textarea
            className="min-h-20 font-mono text-xs"
            value={String(values.negative ?? '')}
            onChange={(e) => setValues({ ...values, negative: e.target.value })}
          />
          <p className="text-muted-foreground text-xs">
            Phần đuôi (chặn trẻ vị thành niên, chặn nhiều người / character sheet) app luôn tự thêm, không sửa được.
          </p>
        </div>
      )}
    </div>
  )
}

function Block({
  title,
  passes,
  text,
  action,
  children,
}: {
  title: string
  passes: string[]
  text: string
  action: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{title}</span>
        {passes.map((p) => (
          <span key={p} className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[11px]">
            {p}
          </span>
        ))}
        <span className="text-muted-foreground ml-auto text-[11px]">{text.split(',').filter((t) => t.trim()).length} tag</span>
        <CopyButton text={text} label={title.toLowerCase()} />
        {action}
      </div>
      {children ?? <p className="bg-muted/40 rounded-md border px-3 py-2 font-mono text-xs leading-relaxed break-words">{text || '(trống)'}</p>}
    </div>
  )
}
