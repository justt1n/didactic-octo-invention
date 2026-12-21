import type { AppConfig, Engine, Field, Lora, Values } from './graph'

/** What a prompt copied from Civitai / A1111 / Forge holds. */
export type WebPrompt = { prompt: string; negative: string; params: Record<string, string>; loras: Lora[] }

const tidy = (s: string) =>
  s
    .replace(/\s*\n\s*/g, ' ')
    .replace(/(\s*,\s*)+/g, ', ')
    .replace(/^[\s,]+|[\s,]+$/g, '')

/**
 * The A1111 "generation parameters" text: prompt lines, then "Negative prompt: …" lines, then one "Steps: 26, CFG
 * scale: 4.5, …" line. `<lora:name:0.8>` tags are taken out of the prompt into `loras`.
 */
export function parseWebPrompt(text: string): WebPrompt {
  const lines = text.replace(/\r/g, '').trim().split('\n')
  let at = -1
  for (let i = lines.length - 1; i >= 0 && at < 0; i--) if (/^\s*Steps:\s*\d/.test(lines[i])) at = i
  const body = (at < 0 ? lines : lines.slice(0, at)).join('\n')
  const params: Record<string, string> = {}
  // values may be quoted and hold commas: Lora hashes: "a: 1f2e, b: 3c4d"
  if (at >= 0) for (const m of lines[at].matchAll(/\s*([^:,]+):\s*("(?:[^"\\]|\\.)*"|[^,]*)/g)) params[m[1].trim()] = m[2].trim().replace(/^"|"$/g, '')
  const neg = body.search(/^\s*Negative prompt:/m)
  const loras: Lora[] = []
  const prompt = (neg < 0 ? body : body.slice(0, neg)).replace(/<lora:([^:>]+)(?::([\d.]+))?[^>]*>/gi, (_, name: string, w?: string) => {
    loras.push({ name: name.trim(), strength: w ? Number(w) : 1 })
    return ','
  })
  return { prompt: tidy(prompt), negative: neg < 0 ? '' : tidy(body.slice(neg).replace(/^\s*Negative prompt:/, '')), params, loras }
}

/** A1111 sampler names → ComfyUI's; an old-style "DPM++ 2M Karras" carries its scheduler in the name. */
const SAMPLERS: Record<string, string> = {
  'euler a': 'euler_ancestral',
  euler: 'euler',
  heun: 'heun',
  lms: 'lms',
  ddim: 'ddim',
  unipc: 'uni_pc',
  'dpm++ 2m': 'dpmpp_2m',
  'dpm++ 2m sde': 'dpmpp_2m_sde',
  'dpm++ 3m sde': 'dpmpp_3m_sde',
  'dpm++ sde': 'dpmpp_sde',
  'dpm++ 2s a': 'dpmpp_2s_ancestral',
  'er sde': 'er_sde',
  'res multistep': 'res_multistep',
}
const SCHEDULERS: Record<string, string> = {
  karras: 'karras',
  exponential: 'exponential',
  'sgm uniform': 'sgm_uniform',
  simple: 'simple',
  normal: 'normal',
  beta: 'beta',
}

/** Model files on this machine, per folder (names as the server lists them). */
export type ModelFiles = { checkpoints: string[]; diffusion_models: string[]; loras: string[] }
export type Imported = { view: 'studio' | Engine; values: Values; notes: string[] }

const stem = (f: string) =>
  (f.split('/').pop() ?? f)
    .toLowerCase()
    .replace(/\.(safetensors|ckpt|gguf|pt)$/, '')
    .replace(/[^a-z0-9]/g, '')
/** the file named like `name` ("Lumen-Real_v1" ~ "lumen_real_v1.safetensors"), or a longer name starting with it */
const findFile = (files: string[], name: string) => {
  const s = stem(name)
  return s ? (files.find((f) => stem(f) === s) ?? files.find((f) => stem(f).startsWith(s))) : undefined
}

/**
 * The form a web prompt fills: Anima when it was made with the Qwen3 0.6B encoder, Z-Image with Qwen3 4B, else SDXL
 * in Tạo ảnh with the prompt written by hand (Prompt tổng). Only what the target form has is set; the rest goes to
 * `notes`, shown to the user.
 */
export function importWebPrompt(cfg: AppConfig, w: WebPrompt, files: ModelFiles): Imported {
  const p = w.params
  const notes: string[] = []
  const sig = `${Object.entries(p)
    .filter(([k]) => /^Module \d|^Model$|^VAE$|^Text encoder/i.test(k))
    .map(([, v]) => v)
    .join(' ')}`.toLowerCase()
  const view: Imported['view'] =
    /qwen_3_06b|qwen3.?0\.6b|anima/.test(sig) && cfg.anima ? 'anima' : /qwen_3_4b|qwen3.?4b|z.?image/.test(sig) && cfg.natural ? 'natural' : 'studio'
  const fields: Field[] = view === 'studio' ? cfg.fields : (cfg[view]?.fields ?? [])
  const field = (id: string) => fields.find((f) => f.id === id)
  const v: Values = {}
  const num = (id: string, key: string) => {
    const n = Number(p[key])
    if (p[key] !== undefined && Number.isFinite(n) && field(id)) v[id] = n
  }
  const pick = (id: string, value: string | undefined, raw: string) => {
    if (!raw || !field(id)) return
    if (value && field(id)!.options?.some((o) => o.value === value)) v[id] = value
    else notes.push(`${field(id)!.label} "${raw}" không có ở đây, giữ lựa chọn hiện tại`)
  }

  num('steps', 'Steps')
  num('cfg', 'CFG scale')
  num('seed', 'Seed')
  if (view === 'studio') v.variation = 0 // the base pass seed is seed + variation
  const [, base, sched] = /^(.*?)(?:\s+(karras|exponential|sgm uniform))?$/i.exec((p.Sampler ?? '').trim()) ?? []
  pick('sampler', SAMPLERS[(base ?? '').toLowerCase()], p.Sampler ?? '')
  const schedName = (p['Schedule type'] ?? sched ?? '').toLowerCase()
  if (schedName && schedName !== 'automatic') pick('scheduler', SCHEDULERS[schedName], p['Schedule type'] ?? sched ?? '')

  // size: the nearest frame by aspect ("Size: 832x1216" in A1111, width/height in Forge Neo)
  const [W, H] = p.Size ? p.Size.split('x').map(Number) : [Number(p.width), Number(p.height)]
  const sizes = field('size')?.options ?? []
  if (W > 0 && H > 0 && sizes.length) {
    const ar = (o: { label: string }) => {
      const m = /(\d+)×(\d+)/.exec(o.label)
      return m ? Number(m[1]) / Number(m[2]) : 1
    }
    const best = sizes.reduce((a, b) => (Math.abs(Math.log(ar(b) / (W / H))) < Math.abs(Math.log(ar(a) / (W / H))) ? b : a))
    v.size = best.value
    if (!best.label.includes(`${W}×${H}`)) notes.push(`Khung ${W}×${H} → ${best.label}`)
  }

  // model and LoRAs: only files that are on this machine
  if (p.Model) {
    const f = findFile(view === 'studio' ? files.checkpoints : files.diffusion_models, p.Model)
    if (f && field('model')) v.model = f
    else notes.push(`Chưa có model "${p.Model}" trên máy, đang dùng model hiện tại`)
  }
  const loras = w.loras.flatMap((l) => {
    const f = findFile(files.loras, l.name)
    if (!f) notes.push(`Chưa có LoRA "${l.name}"`)
    return f ? [{ name: f, strength: l.strength }] : []
  })
  if (loras.length && field('loras')) v.loras = JSON.stringify(loras)

  const hires = p['Hires upscale'] !== undefined || p['Hires steps'] !== undefined
  v['toggle.hires'] = hires
  if (view === 'studio') {
    v.prompt_override = w.prompt
    v.negative = w.negative
    v['toggle.turbo'] = false // the steps and CFG are for full sampling
    v['toggle.draft'] = false
    v['toggle.face'] = Object.keys(p).some((k) => k.startsWith('ADetailer'))
    if (hires) {
      num('hires_scale', 'Hires upscale')
      num('hires_steps', 'Hires steps')
      num('hires_denoise', 'Denoising strength')
    }
  } else {
    v.prompt = w.prompt
    if (field('negative')) v.negative = w.negative
    else if (w.negative) notes.push('Z-Image không dùng negative prompt, đã bỏ qua')
    if (p['CFG scale'] && !field('cfg')) notes.push('Z-Image chạy CFG 1, bỏ qua CFG')
  }
  return { view, values: v, notes }
}
