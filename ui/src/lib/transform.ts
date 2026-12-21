// Graphs that start from an existing image instead of noise. buildPrompt applies them to the normal graph
// (model chain, prompts, toggles already resolved), so queueing, Colab and the ComfyUI page all see the same thing.
import type { Graph, Link, Values } from './graph'

/**
 * Prompt for tiles and for images made outside the app: a tile only shows a patch, the scene prompt would paint the
 * character into it. Same text as workflow node 94 (style prompt of Sửa ảnh); a test keeps the two equal.
 */
export const STYLE_PROMPT =
  'masterpiece, best quality, very aesthetic, semi-realistic, 2.5d cg illustration, cinematic lighting, ultra detailed, intricate details, sharp focus, mature female, adult woman'

/** A photo or another app's image: no default character on the face (26 feeds the face prompt 30), no forced gaze. */
function outsideFace(g: Graph) {
  if (g['26']) g['26'].inputs.value = ''
  if (g['30']) g['30'].inputs.f_string = String(g['30'].inputs.f_string).replace(/\s*\b(?:seductive gaze|looking at viewer),?/g, '')
}

/** Every input linked to `from` now reads `to`. */
function rewire(g: Graph, from: Link, to: Link) {
  for (const n of Object.values(g))
    for (const [k, v] of Object.entries(n.inputs)) if (Array.isArray(v) && v[0] === from[0] && v[1] === from[1]) n.inputs[k] = to
}

const GENERATE = ['6', '7', '8', '9', '31', '32', '60', '61', '62', '63', '64']

/**
 * Upscale `up_image` to up_w × up_h: ESRGAN (`up_model`, ×4) then lanczos to the exact size. With `up_redraw` > 0 the
 * result is redrawn tile by tile (768 px tiles painted at 1024) at that denoise, which adds real detail at any size.
 * The face fix (node 12) runs after if its toggle is on. `up_ctx` false: the image has no app prompt, use style tags.
 */
export function toUpscale(g: Graph, v: Values, style = STYLE_PROMPT) {
  const base = g['7']?.inputs
  const decode = g['10']
  if (!base || !decode) return
  const vae = decode.inputs.vae as Link
  const clip = g['4'].inputs.clip as Link
  g['110'] = { class_type: 'LoadImage', inputs: { image: String(v.up_image) } }
  g['111'] = { class_type: 'UpscaleModelLoader', inputs: { model_name: String(v.up_model) } }
  g['112'] = { class_type: 'ImageUpscaleWithModel', inputs: { upscale_model: ['111', 0], image: ['110', 0] } }
  g['113'] = { class_type: 'ImageScale', inputs: { image: ['112', 0], upscale_method: 'lanczos', width: Number(v.up_w), height: Number(v.up_h), crop: 'disabled' } }
  let out: Link = ['113', 0]
  const redraw = Number(v.up_redraw ?? 0)
  if (redraw > 0) {
    g['114'] = {
      class_type: 'ImpactMakeTileSEGS',
      inputs: { images: out, bbox_size: 768, crop_factor: 1.33, min_overlap: 128, filter_segs_dilation: 20, mask_irregularity: 0, irregular_mask_mode: 'Reuse fast' },
    }
    g['116'] = { class_type: 'CLIPTextEncode', inputs: { clip, text: style } }
    g['115'] = {
      class_type: 'DetailerForEach',
      inputs: {
        image: out, segs: ['114', 0], model: base.model, clip, vae,
        guide_size: 1024, guide_size_for: true, max_size: 1024,
        seed: base.seed, steps: base.steps, cfg: base.cfg, sampler_name: base.sampler_name, scheduler: base.scheduler,
        positive: ['116', 0], negative: ['5', 0], denoise: redraw,
        feather: 24, noise_mask: true, force_inpaint: true, wildcard: '', cycle: 1,
      },
    }
    out = ['115', 0]
  }
  if (v.up_ctx === false) {
    g['4'].inputs.text = style
    outsideFace(g)
  }
  rewire(g, ['10', 0], out)
  delete g['10']
  for (const n of GENERATE) delete g[n]
}

/**
 * New images built on `var_image`: it is resized to var_w × var_h (~1 MP, its own ratio) and replaces the empty
 * latent of the base pass, which keeps `var_strength` of noise (1 = ignore the image). Hires and face fix follow as usual.
 */
export function toVariation(g: Graph, v: Values, style = STYLE_PROMPT) {
  const base = g['7']
  if (!base || !g['10']) return
  g['100'] = { class_type: 'LoadImage', inputs: { image: String(v.var_image) } }
  g['101'] = { class_type: 'ImageScale', inputs: { image: ['100', 0], upscale_method: 'lanczos', width: Number(v.var_w), height: Number(v.var_h), crop: 'disabled' } }
  g['102'] = { class_type: 'VAEEncode', inputs: { pixels: ['101', 0], vae: g['10'].inputs.vae } }
  base.inputs.latent_image = ['102', 0]
  base.inputs.denoise = Number(v.var_strength ?? 0.6)
  delete g['6']
  if (v.outside) {
    // no "1girl, solo" scene prompt or reveal tags (node 25 / tiers) on a photo or landscape: the user's text (node 28,
    // so the minor-word filter still sees it) + style tags, for every pass
    g['103'] = { class_type: 'StringFormat', inputs: { 'values.a': ['28', 0], f_string: `{a}, ${style}` } }
    for (const n of ['4', '63']) if (g[n]) g[n].inputs.text = ['103', 0]
    outsideFace(g)
  }
}

/**
 * Hires (node 9) redraws the base image at denoise ~0.4. Some checkpoints (Unholy Desire Mix, AWF blend) drift to a
 * yellow-green cast in that pass whatever the prompt, LoRA, sampler or scale (measured 2026-12-22: blue 51 → 21). Like
 * A1111's img2img colour correction, the hires image is matched (LAB mean / spread) to the image it started from: the
 * base pass, or the draft being finished. Detail from hires stays; only the colour balance is pulled back.
 */
export function matchHiresColors(g: Graph) {
  const up = g['8']
  const decode = g['10']
  if (!up || !g['9'] || !decode || (decode.inputs.samples as Link)[0] !== '9') return
  g['140'] = { class_type: 'VAEDecode', inputs: { samples: up.inputs.samples, vae: decode.inputs.vae } }
  rewire(g, ['10', 0], ['141', 0])
  g['141'] = {
    class_type: 'ColorTransfer',
    inputs: { image_target: ['10', 0], image_ref: ['140', 0], method: 'reinhard_lab', source_stats: 'per_frame', strength: 1 },
  }
}
