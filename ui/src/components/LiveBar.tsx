import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { OtherJob } from '@/lib/comfy'
import type { AppConfig, Values } from '@/lib/graph'

export type Job = {
  id: string
  params: Values
  stageNodes: string[]
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'
  node?: string | null
  value?: number
  max?: number
  startedAt?: number
  endedAt?: number
  images: string[]
  error?: string
  /** remote ComfyUI origin the job runs on; absent = this machine */
  base?: string
}

export const fmt = (ms: number) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

/** Jobs with the same post-processing and GPU take about as long: key for the duration estimate. */
const kind = (j: Job) =>
  [
    j.base ?? '',
    ...['hires', 'face', 'turbo'].map((t) => String(j.params[`toggle.${t}`])),
    ...['draft_image', 'edit_image', 'up_image', 'var_image'].map((p) => Boolean(j.params[p])),
  ].join('|')

/** Mean duration (ms) of finished jobs of each kind, from this session's timings. */
function durations(jobs: Job[]) {
  const acc: Record<string, number[]> = {}
  for (const j of jobs) if (j.status === 'done' && j.startedAt && j.endedAt) (acc[kind(j)] ??= []).push(j.endedAt - j.startedAt)
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, v.length)]))
}

/** Stage label of a running job ("Tạo ảnh 1/3 · bước 5/8"). */
export function stageOf(cfg: AppConfig, j: Job) {
  const i = j.node ? j.stageNodes.indexOf(j.node) : -1
  if (i < 0) return 'Chuẩn bị…'
  return `${cfg.stages[j.node!]} ${i + 1}/${j.stageNodes.length}${j.max ? ` · bước ${j.value}/${j.max}` : ''}`
}

/** One line over the results: what runs now, how long is left, the queue. */
export function LiveBar({
  cfg,
  jobs,
  others = [],
  otherStart,
  onCancel,
}: {
  cfg: AppConfig
  jobs: Job[]
  /** jobs queued outside this tab, polled (see otherJobs) */
  others?: OtherJob[]
  otherStart?: Map<string, number>
  onCancel: (j: Job) => void
}) {
  const running = jobs.find((j) => j.status === 'running')
  const queued = jobs.filter((j) => j.status === 'queued')
  const other = running ? undefined : others.find((j) => j.running)
  const otherWaiting = others.filter((j) => !j.running).length
  const now = useNow(!!running || !!other)
  if (!running && !queued.length && !others.length) return null

  // estimate: running job's remainder + every queued job, each by the mean of its kind (unknown kinds skipped)
  const avg = durations(jobs)
  const left = running && avg[kind(running)] ? Math.max(0, avg[kind(running)] - (now - (running.startedAt ?? now))) : null
  // jobs from elsewhere take unknown time and may run before ours: no finish time then
  const known = !others.length && (!running || left !== null) && queued.every((j) => avg[kind(j)])
  const total = (left ?? 0) + queued.reduce((s, j) => s + (avg[kind(j)] ?? 0), 0)

  return (
    <div className="bg-card flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-2 text-sm">
      {running ? (
        <>
          <span className="bg-primary size-2 animate-pulse rounded-full" aria-hidden />
          <span className="font-medium" aria-live="polite">
            {stageOf(cfg, running)}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {fmt(now - (running.startedAt ?? now))}
            {left !== null && ` · còn ~${fmt(left)}`}
          </span>
        </>
      ) : other ? (
        <>
          <span className="bg-muted-foreground size-2 animate-pulse rounded-full" aria-hidden />
          <span className="font-medium" aria-live="polite" title="Job không tạo từ tab này (ComfyUI editor, script, tab khác)">
            Ngoài app · {(other.node && ((other.params && cfg.stages[other.node]) || other.prompt[other.node]?.class_type)) || 'Đang chạy'}
            {other.max ? ` · bước ${other.value}/${other.max}` : ''}
          </span>
          {otherStart?.has(other.id) && <span className="text-muted-foreground tabular-nums">{fmt(now - otherStart.get(other.id)!)}</span>}
        </>
      ) : (
        <span className="text-muted-foreground" aria-live="polite">
          Đang chờ máy…
        </span>
      )}
      <span className="text-muted-foreground ml-auto tabular-nums">
        {[queued.length > 0 && `${queued.length} ảnh đang chờ`, otherWaiting > 0 && `${otherWaiting} job ngoài app chờ`].filter(Boolean).join(' · ')}
        {known && total > 0 && ` · xong lúc ~${new Date(now + total).toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' })}`}
      </span>
      {running && (
        <Button variant="ghost" size="sm" className="h-7" onClick={() => onCancel(running)}>
          <X /> Huỷ ảnh này
        </Button>
      )}
    </div>
  )
}
