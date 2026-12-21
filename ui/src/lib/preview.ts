import { applyBuilder, applyStep, buildPrompt, defaults, type AppConfig, type Graph, type StepId, type Values } from './graph'

/**
 * Illustrations of builder options, shown on hover. Saved at the top of ComfyUI's output folder (its file listing does
 * not look into subfolders) as `xianxia_pv.<builder>.<attr>.<option>_NNNNN_.png`; the library only lists the app's
 * own prefix, so they never show up there.
 */
export const PREVIEW_PREFIX = 'xianxia_pv.'
/** one seed for every option: the images then differ by the option, not by the layout */
const PREVIEW_SEED = 20261221
/** each builder is shown through the step that isolates it: a portrait, a full-body trial, a scene */
const STEP: Record<string, StepId> = { character: 'character', outfit: 'wardrobe', scene: 'scene' }

export const previewKey = (b: string, attr: string, option: string) => `${b}.${attr}.${option}`

/** Newest illustration per option key, from output file names (a regenerated one gets a higher counter). */
export function previewFiles(names: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const n of [...names].sort()) {
    if (!n.startsWith(PREVIEW_PREFIX)) continue
    out[n.slice(PREVIEW_PREFIX.length).replace(/_\d+_\.png$/, '')] = n
  }
  return out
}

/** Form for one option's illustration: app defaults, only that option picked, a quick draft at a fixed seed. */
export function previewValues(cfg: AppConfig, b: string, attr: string, option: string): Values {
  let v: Values = { ...defaults(cfg), seed: PREVIEW_SEED, variation: 0, 'toggle.hires': false, 'toggle.turbo': true }
  if (b === 'outfit') v.level = attr === 'reveal' ? 50 : 20
  if (b === 'scene') {
    // a plain outfit and a wide frame, so the place, light or action is what the image is about
    v = applyBuilder(cfg.builders, 'outfit', { ...v, level: 20, size: 'landscape' }, { extra: 'simple white hanfu' })
  }
  v = applyBuilder(cfg.builders, b, v, { [attr]: option })
  return { ...applyStep(cfg, v, STEP[b] ?? 'scene'), characterName: '', outfitName: '' }
}

/** The graph for one option's illustration, saved under its preview name. */
export function previewPrompt(cfg: AppConfig, b: string, attr: string, option: string): { graph: Graph; values: Values } {
  const values = previewValues(cfg, b, attr, option)
  const graph = buildPrompt(cfg, values)
  for (const n of Object.values(graph)) if (n.class_type === 'SaveImage') n.inputs.filename_prefix = PREVIEW_PREFIX + previewKey(b, attr, option)
  return { graph, values }
}
