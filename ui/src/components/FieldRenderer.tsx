import { Dices, Lock, LockOpen } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { InfoTip } from '@/components/InfoTip'
import { type AppConfig, type Field } from '@/lib/graph'
import { revealOf } from '@/lib/reveal'

export const randomSeed = () => Math.floor(Math.random() * 2 ** 32)
export const randomVariation = () => 1 + Math.floor(Math.random() * 99999)

type Props = {
  cfg: AppConfig
  field: Field
  value: string | number
  onChange: (v: string | number) => void
  seedLocked?: boolean
  onSeedLock?: (locked: boolean) => void
}

export function FieldRenderer({ cfg, field: f, value, onChange, seedLocked, onSeedLock }: Props) {
  const missing = f.require && !String(value).includes(f.require)
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1">
          <Label htmlFor={f.id}>{f.label}</Label>
          {f.info && <InfoTip text={f.info} label={f.label} />}
        </span>
        {f.type === 'slider' && (
          <span className="flex items-center gap-2 text-sm tabular-nums">
            {f.tiers && <Badge variant="secondary">{revealOf(cfg).labelOf(Number(value))}</Badge>}
            {f.free ? (
              <Input
                type="number"
                step={f.step}
                value={value}
                aria-label={f.label}
                className="h-7 w-20 text-right tabular-nums"
                onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))}
              />
            ) : (
              value
            )}
          </span>
        )}
      </div>

      {f.type === 'slider' && (
        <Slider
          id={f.id}
          min={f.min}
          max={f.max}
          step={f.step}
          value={[Math.min(Number(value), f.max ?? Infinity)]}
          onValueChange={([v]) => onChange(v)}
        />
      )}

      {f.tiers && <TierPicker cfg={cfg} value={Number(value)} onChange={onChange} />}

      {f.type === 'number' && (
        <Input
          id={f.id}
          type="number"
          min={f.min}
          max={f.max}
          step={f.step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}

      {(f.type === 'textarea' || f.type === 'text') &&
        (f.type === 'textarea' ? (
          <Textarea
            id={f.id}
            rows={f.id === 'scene' ? 5 : 4}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={!!missing}
          />
        ) : (
          <Input id={f.id} value={String(value)} onChange={(e) => onChange(e.target.value)} />
        ))}

      {f.type === 'select' && (
        <Select value={String(value)} onValueChange={onChange}>
          <SelectTrigger id={f.id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {f.options?.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {f.type === 'seed' && (
        <div className="flex gap-2">
          <Input id={f.id} type="number" min={0} value={value} onChange={(e) => onChange(Number(e.target.value))} />
          <Button
            variant="outline"
            size="icon"
            title="Ngẫu nhiên"
            onClick={() => onChange(f.base ? randomVariation() : randomSeed())}
          >
            <Dices />
          </Button>
          {f.lockable && (
            <Button
              variant={seedLocked ? 'default' : 'outline'}
              size="icon"
              title={seedLocked ? 'Đang khoá (giữ nguyên mỗi lần tạo)' : 'Đổi ngẫu nhiên mỗi lần tạo'}
              onClick={() => onSeedLock?.(!seedLocked)}
            >
              {seedLocked ? <Lock /> : <LockOpen />}
            </Button>
          )}
        </div>
      )}

      {missing ? (
        <p className="text-destructive text-xs">Thiếu {f.require}: trang phục sẽ không được chèn vào.</p>
      ) : (
        f.hint && <p className="text-muted-foreground text-xs">{f.hint}</p>
      )}
    </div>
  )
}

/** One labelled button per reveal tier with its range; picking jumps to the middle of the range. */
function TierPicker({ cfg, value, onChange }: { cfg: AppConfig; value: number; onChange: (v: number) => void }) {
  const scale = revealOf(cfg)
  const cur = scale.tierOf(value)
  return (
    <div className="grid grid-cols-2 gap-1" role="group" aria-label="Các mức">
      {scale.tiers.map(({ label }, i) => {
        const [lo, hi] = scale.range(i)
        const last = i === scale.tierCount - 1
        return (
          <button
            key={label}
            type="button"
            aria-pressed={cur === i}
            onClick={() => onChange(scale.pick(i))}
            className={`flex items-baseline justify-between gap-2 rounded-md border px-2 py-1 text-left text-xs transition outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              cur === i ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground'
            }`}
          >
            <span className="truncate">{label}</span>
            <span className="shrink-0 tabular-nums opacity-70">{last ? `${lo}+` : `${lo}–${hi}`}</span>
          </button>
        )
      })}
    </div>
  )
}
