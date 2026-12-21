import { applyBuilder, defaults, type AppConfig, type BuilderState, type Values } from './graph'

/** Attribute rules for a fully random image; everything else in the builders is picked freely. */
// the user's target look (cinematic 2.5D CG); other styles drift away from it
const PIN: Record<string, Record<string, string>> = { character: { style: 'cinematic' } }
// the reveal slider is the only control: no random reveal details on top of it; the action implies the pose
// (a random pose fought it: lying + sword dance)
const SKIP: Record<string, string[]> = { outfit: ['reveal'], scene: ['pose'] }
/**
 * options never picked: close-up crops the action away, from-behind hides the gaze, eye expressions fight the gaze;
 * skin only fair-rosy or natural asian (the user dislikes tan, ghost-white and shiny "glowing" skin)
 */
const NEVER: Record<string, string[]> = {
  'scene.shot': ['closeup', 'behind'],
  'character.expression': ['closed', 'wink'],
  'character.skin': ['tan', 'olive', 'porcelain', 'glowing'],
}
/** chance an attribute is left out: effects and "pro" details now and then */
const KEEP: Record<string, number> = { 'scene.fx': 0.3, 'scene.weather': 0.5, 'outfit.accessories': 0.6, 'character.makeup': 0.5 }
const PRO_KEEP = 0.5
/** option picked this often, the rest share what is left: race had 1 human in 11, so most random girls were fox/dragon */
const FAVOR: Record<string, [string, number]> = { 'character.race': ['human', 0.7] }
const NO_EYE_CONTACT = 'looking at viewer, eye contact'
/** the picked action is weighted up: outfit and reveal tags crowded it out (2 of 5 test images lost it at 1.0) */
const ACTION_WEIGHT = 1.2

/** hires scale of random images; reuse puts the studio's own default back (graph.ts reuseForm) */
export const RANDOM_HIRES = 1.3

type Rng = () => number
const pick = <T>(xs: T[], rng: Rng) => xs[Math.floor(rng() * xs.length)]

/** Labels of what was picked, shown under the image ("Pha trà · Nhìn xa xăm · Hồ sen"). */
const CAPTION = ['scene.action', 'scene.gaze', 'scene.place']

/** `girls` value the Ngẫu nhiên tab sends for "any count" (field `girls` options otherwise). */
export const ANY_GIRLS = 'random'

/** Random picks for one builder under the rules above; labels of CAPTION attributes go into `caption`. */
export function randomState(cfg: AppConfig, b: string, rng: Rng = Math.random, caption: string[] = []): BuilderState {
  const st: BuilderState = {}
  for (const a of cfg.builders[b].attrs) {
    const key = `${b}.${a.id}`
    if (SKIP[b]?.includes(a.id)) continue
    const pinned = PIN[b]?.[a.id]
    if (pinned && a.options.some((o) => o.id === pinned)) {
      st[a.id] = pinned
      continue
    }
    if (rng() > (KEEP[key] ?? (a.pro ? PRO_KEEP : 1))) continue
    const fav = FAVOR[key]
    const favored = fav && a.options.some((o) => o.id === fav[0]) ? rng() < fav[1] : undefined
    const opts = a.options.filter((o) => !NEVER[key]?.includes(o.id) && (favored === undefined || (o.id === fav[0]) === favored))
    if (!opts.length) continue
    const n = a.multi ? 1 + Math.floor(rng() * 2) : 1
    const ids = [...new Set(Array.from({ length: n }, () => pick(opts, rng).id))]
    st[a.id] = ids.join(',')
    if (CAPTION.includes(key)) caption[CAPTION.indexOf(key)] = a.options.find((o) => o.id === ids[0])?.label ?? ''
  }
  return st
}

/**
 * A complete form with random character, outfit, scene, action, gaze, size and seed. From the user only the
 * reveal settings (`level`, `reveal_gain`, `toggle.reveal`) and `extra`, free text added to every image's scene prompt.
 * The face fix drops its "looking at viewer" and the negative pushes eye contact away unless the gaze is `viewer`
 * or `extra` asks for eye contact.
 */
export function randomForm(cfg: AppConfig, user: Values, rng: Rng = Math.random): Values {
  let v: Values = defaults(cfg)
  const caption: string[] = []
  for (const b of ['character', 'outfit', 'scene']) if (cfg.builders[b]) v = applyBuilder(cfg.builders, b, v, randomState(cfg, b, rng, caption))
  const extra = String(user.extra ?? '').trim()
  // an extra prompt asking for eye contact wins over the picked gaze
  const candid = v['b.scene.gaze'] !== 'viewer' && !/looking at viewer|eye contact/i.test(extra)
  const action = cfg.builders.scene?.attrs.find((a) => a.id === 'action')?.options.find((o) => o.id === v['b.scene.action'])?.tags
  if (action) v.scene = String(v.scene).replace(action, `(${action}:${ACTION_WEIGHT})`)
  const counts = cfg.fields.find((f) => f.id === 'girls')?.options ?? []
  const girls = user.girls === ANY_GIRLS && counts.length ? pick(counts, rng) : counts.find((o) => o.value === String(user.girls ?? ''))
  // 2–3 girls need the width: no portrait frame
  const sizes = cfg.fields.find((f) => f.id === 'size')?.options ?? []
  const size = Number(girls?.value ?? 1) > 1 ? sizes.filter((o) => o.value !== 'portrait') : sizes
  if (Number(girls?.value ?? 1) > 1) caption.unshift(girls!.label)
  return {
    ...v,
    level: user.level ?? v.level,
    reveal_gain: user.reveal_gain ?? v.reveal_gain,
    'toggle.reveal': user['toggle.reveal'] ?? v['toggle.reveal'],
    ...(girls ? { girls: girls.value } : {}),
    scene: [v.scene, extra].filter(Boolean).join(', '),
    step: 'random',
    // ×1.3 instead of ×1.5: −20% time, details hold at normal size (measured 2026-12-21); Tạo ảnh keeps ×1.5
    hires_scale: RANDOM_HIRES,
    characterName: '',
    outfitName: '',
    ...(size.length ? { size: pick(size, rng).value } : {}),
    seed: Math.floor(rng() * 2 ** 32),
    variation: 0,
    'toggle.candid': candid,
    negative: candid ? `${String(v.negative ?? '').replace(/,\s*$/, '')}, ${NO_EYE_CONTACT}` : v.negative,
    random_caption: caption.filter(Boolean).join(' · '),
  }
}

/**
 * What every random form holds whatever is drawn: the template, the pinned picks, the user's reveal settings and a
 * fixed head count. Its prompt is what the Prompt bổ sung box is checked against for repeats.
 */
export function fixedForm(cfg: AppConfig, user: Values): Values {
  let v: Values = defaults(cfg)
  for (const b of ['character', 'outfit', 'scene']) if (cfg.builders[b]) v = applyBuilder(cfg.builders, b, v, { ...PIN[b] })
  return {
    ...v,
    level: user.level ?? v.level,
    reveal_gain: user.reveal_gain ?? v.reveal_gain,
    'toggle.reveal': user['toggle.reveal'] ?? v['toggle.reveal'],
    ...(user.girls != null && user.girls !== ANY_GIRLS ? { girls: user.girls } : {}),
    step: 'random',
  }
}
