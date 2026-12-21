import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { AppConfig } from './graph'
import { importWebPrompt, parseWebPrompt } from './webprompt'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))

const ANIMA = `masterpiece, best quality, very aesthetic, score_7, newest, safe, 1girl, skin25d, solo, cowboy shot, red hair, black hoodie, medium breasts, standing in the rain, neon lights, city at night, wet, s1_dram, dappled moonlight, refraction, looking at viewer
Negative prompt: worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, lowres, censor
Steps: 26, CFG scale: 4.5, Sampler: Euler a, Seed: 2417955768, RNG: CPU, Model: Lumen-Real_v1, Shift: 3, width: 1024, height: 1024, Version: neo-2.31, Module 1: qwen_image_vae, Module 2: qwen_3_06b_base, Model hash: 0e518696eb, Hires Shift: 3, Hires steps: 20, Hires upscale: 1.5, Schedule type: Normal, Hires Module 1: Use same choices, Hires upscaler: RealESRGAN_x4plus_anime_6B, Hires CFG Scale: 4.5, Denoising strength: 0.4, Diffusion in Low Bits: float8-e4m3fn (fp16 LoRA)`

const none = { checkpoints: [], diffusion_models: [], loras: [] }

test('a Forge Neo Anima prompt fills the Anima form', () => {
  const w = parseWebPrompt(ANIMA)
  expect(w.prompt.startsWith('masterpiece, best quality')).toBe(true)
  expect(w.prompt.endsWith('looking at viewer')).toBe(true)
  expect(w.negative).toBe('worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts, lowres, censor')
  expect(w.params['Diffusion in Low Bits']).toBe('float8-e4m3fn (fp16 LoRA)')
  const r = importWebPrompt(cfg, w, { ...none, diffusion_models: ['lumen_real_v1.safetensors'] })
  expect(r.view).toBe('anima')
  expect(r.values).toMatchObject({
    steps: 26,
    cfg: 4.5,
    seed: 2417955768,
    sampler: 'euler_ancestral',
    size: 'square',
    model: 'lumen_real_v1.safetensors',
    'toggle.hires': true,
  })
  expect(r.values.negative).toBe(w.negative)
  expect(r.notes).toEqual([])
  expect(importWebPrompt(cfg, w, none).notes).toEqual(['Chưa có model "Lumen-Real_v1" trên máy, đang dùng model hiện tại'])
})

test('an A1111 SDXL prompt goes to Tạo ảnh as a hand-written prompt, LoRA tags taken out', () => {
  const w = parseWebPrompt(`1girl, hanfu, <lora:xianxia_style:0.7>, lake
Negative prompt: lowres
Steps: 30, Sampler: DPM++ 2M Karras, CFG scale: 6, Seed: 5, Size: 832x1216, Model: SemiRealMMv5, Lora hashes: "xianxia_style: 1a2b, other: 3c"`)
  expect(w.prompt).toBe('1girl, hanfu, lake')
  expect(w.params['Lora hashes']).toBe('xianxia_style: 1a2b, other: 3c')
  const r = importWebPrompt(cfg, w, { ...none, checkpoints: ['SemiRealMMv5.safetensors'] })
  expect(r.view).toBe('studio')
  expect(r.values).toMatchObject({
    prompt_override: '1girl, hanfu, lake',
    negative: 'lowres',
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    size: 'portrait',
    model: 'SemiRealMMv5.safetensors',
    variation: 0,
    'toggle.hires': false,
  })
  expect(r.notes).toEqual(['Chưa có LoRA "xianxia_style"'])
})
