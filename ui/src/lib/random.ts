import { tagSet } from './prompt'
import {
  applyBuilder,
  builderState,
  defaults,
  withExtra,
  type AdultTheme,
  type AppConfig,
  type BuilderState,
  type AdultDict,
  type ThemePart,
  type ThemeParts,
  type Values,
} from './graph'
import { minorWordsIn } from './reveal'

/** Attribute rules for a fully random image; everything else in the builders is picked freely. */
// the user's target look (cinematic 2.5D CG); other styles drift away from it
const PIN: Record<string, Record<string, string>> = { character: { style: 'cinematic' } }
// the reveal slider is the only control: no random reveal details on top of it; the action implies the pose
// (a random pose fought it: lying + sword dance)
const SKIP: Record<string, string[]> = { outfit: ['reveal'], scene: ['pose'] }
/**
 * options never picked: close-ups (and the beauty / body-study crops) cut the action away, from-behind and the
 * silhouette hide the gaze, eye expressions fight the gaze;
 * skin only fair-rosy or natural asian (the user dislikes tan, ghost-white and shiny "glowing" skin); the ghost race
 * is "ghostly pale skin", the same ghost-white
 */
const NEVER: Record<string, string[]> = {
  'scene.shot': ['closeup', 'behind', 'beauty', 'study', 'back34', 'silhouette'],
  'character.expression': ['closed', 'wink'],
  'character.skin': ['tan', 'olive', 'porcelain', 'glowing'],
  'character.race': ['ghost'],
}
/** chance an attribute is left out: effects and "pro" details now and then */
const KEEP: Record<string, number> = { 'scene.fx': 0.3, 'scene.weather': 0.5, 'outfit.accessories': 0.6, 'character.makeup': 0.5 }
const PRO_KEEP = 0.5
/** option picked this often, the rest share what is left: race had 1 human in 11, so most random girls were fox/dragon */
const FAVOR: Record<string, [string, number]> = { 'character.race': ['human', 0.7] }
const NO_EYE_CONTACT = 'looking at viewer, eye contact'
/** the picked action is weighted up: outfit and reveal tags crowded it out (2 of 5 test images lost it at 1.0) */
const ACTION_WEIGHT = 1.2

/** `builder.attr.id1,id2` → the option keys it names */
const keysOf = (s: string) => {
  const [b, a, list] = s.split('.')
  return list.split(',').map((id) => `${b}.${a}.${id}`)
}
const INDOOR = 'scene.place.palace,bedchamber,teahouse,library,cave,bath'
/** indoors with no open side: SDXL draws a palace hall or teahouse open, with snow or stars past the pillars */
const ENCLOSED = 'scene.place.bedchamber,library,cave,bath'
const POSES = 'scene.pose.standing,sitting,kneeling,lying,reclining,side_lying,leaning,lookback,stretch,hair,hug_knees,floating,dance,crossed,on_back,bathing'
const DRY = 'scene.place.peak,palace,bedchamber,bamboo,peach,sect,cave,battle,market,teahouse,snow,desert,heaven,garden,library'
/**
 * Picks that make no sense together, only warned about (never blocked: an odd pair can still make a good image):
 * any option on the left with any on the right. Body shape and outfit pairs are
 * left out on purpose: the user wants those free (slender + large breasts, a held fan while pouring tea are a taste).
 */
const CLASH: [string, string][] = [
  // sky and light
  ['scene.time.day,golden,dawn', 'scene.light.moon'],
  ['scene.time.day,dawn', 'scene.weather.fireflies'],
  ['scene.time.day', 'scene.light.lantern'],
  ['scene.time.day', 'scene.action.skylantern'],
  ['scene.time.stars', 'scene.weather.rain,snow'],
  ['scene.weather.rain', 'scene.action.skylantern'],
  ['scene.place.market,underworld', 'scene.time.day,dawn'],
  ['scene.time.stars', 'scene.action.umbrella'],
  ['scene.place.desert', 'scene.weather.snow,rain,fireflies'],
  ['scene.place.desert', 'scene.action.umbrella'],
  [ENCLOSED, 'scene.weather.rain,snow,leaves,wind,clouds'],
  [ENCLOSED, 'scene.time.stars'],
  [INDOOR, 'scene.action.umbrella,skylantern,flysword,koi,water,bathe_feet,flowers,herbs,wind'],
  ['scene.place.bath', 'scene.action.sword,stroll,alchemy,go,paint,letter,embroider,guqin,cat'],
  // water
  [DRY, 'scene.action.koi,water,bathe_feet'],
  [DRY, 'scene.pose.bathing'],
  ['scene.place.peak,bamboo,peach,waterfall,desert,snow,hotspring,lotus,boat', 'scene.pose.leaning'],
  // battlefield
  ['scene.place.battle', 'scene.action.tea,embroider,go,doze,comb,mirror,letter,paint,incense,koi,bathe_feet,cat'],
  ['scene.place.battle', 'scene.mood.serene,romantic,sensual'],
  // eyes
  ['scene.gaze.closed', 'scene.action.read,paint,embroider,letter,go,mirror,butterfly,koi,alchemy'],
  ['scene.gaze.closed', 'character.expression.wink'],
  ['character.expression.closed', 'scene.gaze.viewer,away,distance,down,up,side,task,dreamy'],
  ['scene.gaze.task', 'scene.action.stroll,wind,doze,beckon,flysword'],
  // no action to watch: semi-random draws a pose instead of an action half the time
  ['scene.gaze.task', POSES],
  ['scene.action.doze', 'scene.gaze.viewer,distance,up,task'],
  ['scene.action.mirror', 'scene.gaze.viewer,distance,up'],
  ['scene.action.beckon', 'scene.gaze.away,distance,down,side,closed'],
  ['character.vibe.fierce,seductive,proud', 'scene.gaze.closed,dreamy'],
  ['character.vibe.proud', 'scene.gaze.up'],
  // mood
  // a sad, icy or menacing smile and tears on a proud face draw well: only the playful faces clash
  ['character.vibe.fierce', 'scene.mood.serene,romantic'],
  ['character.vibe.demonic', 'scene.mood.serene'],
  ['character.vibe.shy,playful', 'scene.mood.dark'],
  ['character.expression.tearful', 'character.vibe.playful,seductive'],
  ['character.expression.tongue,wink', 'character.vibe.melancholy,fierce,cold'],
  ['scene.mood.sad', 'character.expression.tongue,wink'],
  ['character.expression.pout', 'character.vibe.gentle,seductive,demonic'],
  // the mouth is on the flute
  ['scene.action.flute', 'character.expression.lip_bite,pout,tongue,smirk'],
  ['scene.action.comb', 'character.hairstyle.bun,twin,braid,ponytail,twintails'],
  ['scene.mood.sad', 'character.vibe.playful'],
  // framing: the action or pose falls out of the frame, or is too small to read
  ['scene.shot.closeup,upper,portrait85,three_quarter', 'scene.action.bathe_feet,flysword'],
  ['scene.shot.closeup', 'scene.action.stroll'],
  ['scene.shot.cowboy', 'scene.action.bathe_feet'],
  ['scene.shot.closeup,upper,portrait85,three_quarter', 'scene.pose.crossed,hug_knees,kneeling'],
  ['scene.shot.wide,overhead', 'scene.action.embroider,letter'],
  ['character.hairlen.short', 'character.hairstyle.braid,ponytail,twintails,sidelock'],
]
/** option key → the option keys it clashes with, both ways */
export const CLASHES = new Map<string, Set<string>>()
for (const [l, r] of CLASH)
  for (const x of keysOf(l))
    for (const y of keysOf(r)) {
      CLASHES.set(x, (CLASHES.get(x) ?? new Set()).add(y))
      CLASHES.set(y, (CLASHES.get(y) ?? new Set()).add(x))
    }

/**
 * Option keys a form holds: its picks, and options typed into a builder's free text (an option counts when its
 * first tag is there: "night" is Ban đêm, "looking down" is Nhìn xuống).
 */
export function picksOf(cfg: AppConfig, v: Values): Set<string> {
  const out = new Set<string>()
  for (const [b, bd] of Object.entries(cfg.builders)) {
    const st = builderState(cfg.builders, b, v)
    const typed = tagSet(st.extra ?? '')
    for (const a of bd.attrs) {
      const picked = (st[a.id] ?? '').split(',')
      for (const o of a.options) if (picked.includes(o.id) || typed.has(o.tags.split(',')[0].trim().toLowerCase())) out.add(`${b}.${a.id}.${o.id}`)
    }
  }
  return out
}

/** Clashing pairs in a form, picked or typed, as labels ("Ban ngày ↔ Ánh trăng"). */
export function clashesOf(cfg: AppConfig, v: Values): string[] {
  const picks = [...picksOf(cfg, v)]
  const label = (k: string) => {
    const [b, a, id] = k.split('.')
    return cfg.builders[b].attrs.find((x) => x.id === a)?.options.find((o) => o.id === id)?.label ?? id
  }
  return picks.flatMap((x, i) =>
    picks
      .slice(i + 1)
      .filter((y) => CLASHES.get(x)?.has(y))
      .map((y) => `${label(x)} ↔ ${label(y)}`),
  )
}

/** hires scale of random images; reuse puts the studio's own default back (graph.ts reuseForm) */
export const RANDOM_HIRES = 1.3

type Rng = () => number
const pick = <T>(xs: T[], rng: Rng) => xs[Math.floor(rng() * xs.length)]

/** Labels of what was picked, shown under the image ("Pha trà · Nhìn xa xăm · Hồ sen"). */
const CAPTION = ['scene.action', 'scene.gaze', 'scene.place']

/** `girls` value the Ngẫu nhiên tab sends for "any count" (field `girls` options otherwise). */
export const ANY_GIRLS = 'random'
/** `theme` value for "a different 18+ theme each image" (app.json adult_themes ids otherwise, '' = none). */
export const ANY_THEME = 'random'
/** `theme` value for "a theme pieced together each image" (Tự ghép, from the dictionary's parts). */
export const ANY_MIX = 'mix'
/** `model` value for "a different checkpoint each image" ('' = the app default). */
export const ANY_MODEL = '__random__'

/**
 * config/adult_themes.json → theme list. The file names its `replaces` lists once (presets) and leaves `reveal` out
 * (themes set the nudity themselves: reveal tags off unless `"reveal": true`). Throws with every problem.
 */
export function parseThemes(file: unknown): AdultTheme[] {
  const f = file as { replaces?: Record<string, string[]>; themes?: unknown[] } | null
  if (!Array.isArray(f?.themes)) throw new Error('config/adult_themes.json: thiếu danh sách "themes".')
  const presets = f.replaces ?? {}
  const errs: string[] = []
  const themes = f.themes.map((x, i) => {
    const t = (x ?? {}) as Record<string, unknown>
    const r = t.replaces
    const replaces = typeof r === 'string' ? presets[r] : Array.isArray(r) ? (r as string[]) : []
    if (typeof r === 'string' && !replaces) errs.push(`chủ đề ${i + 1}: không có bộ replaces "${r}".`)
    if (typeof t.id !== 'string' || !t.id) errs.push(`chủ đề ${i + 1}: thiếu "id".`)
    return {
      id: String(t.id ?? ''),
      label: String(t.label ?? ''),
      tags: String(t.tags ?? ''),
      replaces: replaces ?? [],
      ...(t.reveal === true ? {} : { reveal: false }),
      ...(typeof t.girls === 'string' && t.girls ? { girls: t.girls } : {}),
    }
  })
  errs.push(...themeErrors(themes))
  if (errs.length) throw new Error(`config/adult_themes.json: ${errs.join(' ')}`)
  return themes
}

/**
 * The Tạo ảnh form with an 18+ theme (button "Chủ đề 18+ ngẫu nhiên"): what the theme replaces is cleared, its tags
 * lead the scene text, reveal tags off when it says so. A theme that sets the place takes over the whole scene text
 * (the typed place, pose and action would fight it); one that only sets pose and action goes in front of it, in place of
 * the theme put there before (`theme_tags`).
 */
export function withTheme(cfg: AppConfig, values: Values, theme: AdultTheme): Values {
  const drop = theme.replaces ?? []
  let v: Values = { ...values }
  for (const b of Object.keys(cfg.builders)) {
    const attrs = drop.filter((d) => d.startsWith(`${b}.`)).map((d) => d.split('.')[1])
    if (!drop.includes(b) && !attrs.length) continue
    const st = drop.includes(b) ? {} : builderState(cfg.builders, b, v)
    for (const a of attrs) delete st[a]
    v = applyBuilder(cfg.builders, b, v, st)
  }
  if (drop.includes('outfit')) v = { ...v, outfitName: '', randomOutfit: false }
  const sceneB = Object.keys(cfg.builders).find((id) => cfg.builders[id].target === 'scene')
  const text = sceneB ? (builderState(cfg.builders, sceneB, v).extra ?? '') : String(v.scene ?? '')
  const prev = String(values.theme_tags ?? '')
  const rest = drop.includes('scene.place') ? '' : prev && text.startsWith(prev) ? text.slice(prev.length).replace(/^,\s*/, '') : text
  const scene = [theme.tags, rest].filter(Boolean).join(', ')
  v = sceneB ? withExtra(cfg, sceneB, v, scene) : { ...v, scene }
  return { ...v, theme_tags: theme.tags, ...(theme.reveal === false ? { 'toggle.reveal': false } : {}), ...(theme.girls ? { girls: theme.girls } : {}) }
}

/** Problems with an 18+ theme list, worded for the person editing it; empty when it is usable. */
export function themeErrors(themes: AdultTheme[]): string[] {
  const errs: string[] = []
  const ids = new Set<string>()
  themes.forEach((t, i) => {
    const n = t.label.trim() || `Chủ đề ${i + 1}`
    if (!t.label.trim()) errs.push(`Chủ đề ${i + 1}: chưa có tên.`)
    if (!t.tags.trim()) errs.push(`${n}: chưa có tag.`)
    const banned = minorWordsIn(t.tags)
    if (banned.length) errs.push(`${n}: tag có từ bị cấm (${banned.join(', ')}).`)
    if (ids.has(t.id)) errs.push(`${n}: trùng mã "${t.id}".`)
    ids.add(t.id)
  })
  return errs
}

/** The 18+ theme a random form uses: the one picked, one drawn, or none. */
const themeOf = (cfg: AppConfig, id: unknown, rng: Rng) => {
  const all = cfg.adult_themes ?? []
  if (id === ANY_MIX) return cfg.adult_parts && composeTheme(cfg.adult_parts, rng)
  return id === ANY_THEME && all.length ? pick(all, rng) : all.find((t) => t.id === id)
}

const PART_GROUPS = ['state', 'place', 'pose', 'detail'] as const
/** a piece goes with a place of these kinds */
const fits = (p: ThemePart, kinds: string[]) => !p.on?.length || p.on.some((k) => kinds.includes(k))

/**
 * One Tự ghép theme: a place that has a fitting state and pose, then a state, a pose and 0–2 details that go with it.
 * It replaces the outfit, place, pose and action (and the weather indoors) like a fixed theme; reveal tags off.
 */
export function composeTheme(parts: ThemeParts, rng: Rng = Math.random): AdultTheme | undefined {
  const places = parts.place.filter((pl) => parts.state.some((x) => fits(x, pl.kind ?? [])) && parts.pose.some((x) => fits(x, pl.kind ?? [])))
  if (!places.length) return undefined
  const place = pick(places, rng)
  const kinds = place.kind ?? []
  const state = pick(
    parts.state.filter((x) => fits(x, kinds)),
    rng,
  )
  const pose = pick(
    parts.pose.filter((x) => fits(x, kinds)),
    rng,
  )
  const details = parts.detail.filter((x) => fits(x, kinds))
  const picked: ThemePart[] = []
  for (let n = Math.floor(rng() * 3); n > 0 && details.length; n--) picked.push(details.splice(Math.floor(rng() * details.length), 1)[0])
  const all = [state, place, pose, ...picked]
  return {
    id: ANY_MIX,
    label: all.map((x) => x.label).join(' · '),
    tags: all.map((x) => x.tags).join(', '),
    replaces: ['outfit', 'scene.place', 'scene.pose', 'scene.action', ...(kinds.includes('indoor') ? ['scene.weather'] : [])],
    reveal: false,
  }
}

/** Problems with the Tự ghép pieces, worded for the person editing them; empty when they are usable. */
export function partsErrors(parts: ThemeParts): string[] {
  const NAMES = { state: 'Trạng thái', place: 'Nơi chốn', pose: 'Tư thế', detail: 'Chi tiết' }
  const errs: string[] = []
  for (const g of PART_GROUPS) {
    const ids = new Set<string>()
    if (g !== 'detail' && !parts[g].length) errs.push(`${NAMES[g]}: cần ít nhất một mục.`)
    parts[g].forEach((p, i) => {
      const n = `${NAMES[g]} "${p.label.trim() || i + 1}"`
      if (!p.label.trim()) errs.push(`${NAMES[g]} ${i + 1}: chưa có tên.`)
      if (!p.tags.trim()) errs.push(`${n}: chưa có tag.`)
      const banned = minorWordsIn(p.tags)
      if (banned.length) errs.push(`${n}: tag có từ bị cấm (${banned.join(', ')}).`)
      if (ids.has(p.id)) errs.push(`${n}: trùng mã "${p.id}".`)
      ids.add(p.id)
      if (g === 'place' && !p.kind?.length) errs.push(`${n}: chưa có loại (vd: bed, water, indoor).`)
    })
  }
  for (const pl of parts.place)
    if (pl.kind?.length && !parts.pose.some((x) => fits(x, pl.kind!))) errs.push(`Nơi chốn "${pl.label}": không tư thế nào hợp (${pl.kind.join(', ')}).`)
  return errs
}

/** config/adult_themes.json "parts" → the Tự ghép pieces (empty groups when the file has none). Throws with every problem. */
export function parseParts(file: unknown): ThemeParts {
  const raw = ((file as { parts?: Record<string, unknown> } | null)?.parts ?? {}) as Record<string, unknown>
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined)
  const parts = Object.fromEntries(
    PART_GROUPS.map((g) => [
      g,
      (Array.isArray(raw[g]) ? (raw[g] as Record<string, unknown>[]) : []).map((x) => ({
        id: String(x?.id ?? ''),
        label: String(x?.label ?? ''),
        tags: String(x?.tags ?? ''),
        ...(list(x?.kind) ? { kind: list(x.kind) } : {}),
        ...(list(x?.on) ? { on: list(x.on) } : {}),
      })),
    ]),
  ) as ThemeParts
  if (!PART_GROUPS.some((g) => parts[g].length)) return parts
  const errs = partsErrors(parts)
  if (errs.length) throw new Error(`config/adult_themes.json: ${errs.join(' ')}`)
  return parts
}

/**
 * Random picks for one builder under the rules above; labels of CAPTION attributes go into `caption`. An attribute
 * already in `taken` (option keys in the image, picked or typed) is not drawn again; the picks are added to it. `only`: draw just
 * these attributes (SKIP then does not apply).
 */
export function randomState(
  cfg: AppConfig,
  b: string,
  rng: Rng = Math.random,
  caption: string[] = [],
  taken = new Set<string>(),
  only?: string[],
): BuilderState {
  const st: BuilderState = {}
  for (const a of cfg.builders[b].attrs) {
    const key = `${b}.${a.id}`
    if (only ? !only.includes(a.id) : SKIP[b]?.includes(a.id)) continue
    // already there, picked or typed ("night" in the extra text): a second time of day would fight it
    if (!a.multi && a.options.some((o) => taken.has(`${key}.${o.id}`))) continue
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
    ids.forEach((id) => taken.add(`${key}.${id}`))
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
  const extra = String(user.extra ?? '').trim()
  // what the extra text already says counts as taken: "rain" keeps a starry sky out
  const taken = picksOf(cfg, Object.fromEntries(Object.keys(cfg.builders).map((b) => [`b.${b}.extra`, extra])))
  // an 18+ theme brings its own tags for what it `replaces` (a whole builder, or builder.attr): those are not drawn
  const theme = themeOf(cfg, user.theme, rng)
  const drop = theme?.replaces ?? []
  for (const b of ['character', 'outfit', 'scene']) {
    if (!cfg.builders[b] || drop.includes(b)) continue
    const only = drop.some((d) => d.startsWith(`${b}.`))
      ? cfg.builders[b].attrs.map((a) => a.id).filter((a) => !SKIP[b]?.includes(a) && !drop.includes(`${b}.${a}`))
      : undefined
    v = applyBuilder(cfg.builders, b, v, randomState(cfg, b, rng, caption, taken, only))
  }
  if (drop.includes('outfit')) v.outfit = ''
  if (theme) caption.unshift(theme.label)
  // an extra prompt asking for eye contact wins over the picked gaze
  const candid = v['b.scene.gaze'] !== 'viewer' && !/looking at viewer|eye contact/i.test(extra)
  const action = cfg.builders.scene?.attrs.find((a) => a.id === 'action')?.options.find((o) => o.id === v['b.scene.action'])?.tags
  if (action) v.scene = String(v.scene).replace(action, `(${action}:${ACTION_WEIGHT})`)
  const counts = cfg.fields.find((f) => f.id === 'girls')?.options ?? []
  // "any count" draws 1–3 girls, never the couple; a theme that needs a partner sets its own
  const wanted = theme?.girls ?? user.girls
  const numeric = counts.filter((o) => /^\d+$/.test(o.value))
  const girls = wanted === ANY_GIRLS && numeric.length ? pick(numeric, rng) : counts.find((o) => o.value === String(wanted ?? ''))
  // more than one person needs the width: no portrait frame
  const many = !!girls && girls.value !== '1'
  const sizes = cfg.fields.find((f) => f.id === 'size')?.options ?? []
  const size = many ? sizes.filter((o) => o.value !== 'portrait') : sizes
  if (many) caption.unshift(girls.label)
  return {
    ...v,
    level: user.level ?? v.level,
    reveal_gain: user.reveal_gain ?? v.reveal_gain,
    // a theme that sets its own nudity turns the reveal tags off: "falling robe" fights "completely nude"
    'toggle.reveal': theme?.reveal === false ? false : (user['toggle.reveal'] ?? v['toggle.reveal']),
    ...(girls ? { girls: girls.value } : {}),
    scene: [theme?.tags, v.scene, extra].filter(Boolean).join(', '),
    step: 'random',
    // ×1.3 instead of ×1.5: −20% time, details hold at normal size (measured 2026-12-21); Tạo ảnh keeps ×1.5
    hires_scale: RANDOM_HIRES,
    characterName: '',
    outfitName: '',
    // a frame picked on the page wins (portrait included, even for 2–3 girls); otherwise drawn
    ...(sizes.some((o) => o.value === user.size) ? { size: user.size } : size.length ? { size: pick(size, rng).value } : {}),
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

/** What the Bán ngẫu nhiên (semi-random) switch re-draws per image; character, outfit and place stay. */
const DIVERSE: Record<string, string[]> = { scene: ['shot', 'pose', 'action', 'gaze', 'light', 'time'], character: ['expression'] }

/**
 * The form with camera, pose or action, gaze, light, time and expression drawn again (rules of randomState). Hand-typed tags of those attributes are dropped from the free text so they don't fight
 * the draw; tags no option knows ("hand on railing") stay. A pose and an action fight (lying + sword dance): one of the two.
 */
/** The form without what semi-random redraws: its picks, and its hand-typed tags (what stays is what can clash). */
export function undrawn(cfg: AppConfig, values: Values): Values {
  let v = values
  for (const [b, ids] of Object.entries(DIVERSE)) {
    const bd = cfg.builders[b]
    if (!bd) continue
    const known = new Set(
      bd.attrs.filter((a) => ids.includes(a.id)).flatMap((a) => a.options.flatMap((o) => o.tags.split(',').map((t) => t.trim().toLowerCase()))),
    )
    const st = builderState(cfg.builders, b, v)
    for (const a of ids) delete st[a]
    if (st.extra)
      st.extra = st.extra
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t && !known.has(t.toLowerCase()))
        .join(', ')
    v = applyBuilder(cfg.builders, b, v, st)
  }
  return v
}

export function diversify(cfg: AppConfig, values: Values, rng: Rng = Math.random): Values {
  let v = undrawn(cfg, values)
  const taken = picksOf(cfg, v)
  const skip = rng() < 0.5 ? 'action' : 'pose'
  for (const [b, ids] of Object.entries(DIVERSE))
    if (cfg.builders[b])
      v = applyBuilder(cfg.builders, b, v, {
        ...builderState(cfg.builders, b, v),
        ...randomState(
          cfg,
          b,
          rng,
          [],
          taken,
          ids.filter((a) => a !== skip),
        ),
      })
  const action = cfg.builders.scene?.attrs.find((a) => a.id === 'action')?.options.find((o) => o.id === v['b.scene.action'])?.tags
  if (action) v.scene = String(v.scene).replace(action, `(${action}:${ACTION_WEIGHT})`)
  // same as randomForm: a gaze away from the camera must not get "looking at viewer" back from the face fix
  const candid = !!v['b.scene.gaze'] && v['b.scene.gaze'] !== 'viewer'
  const neg = String(v.negative ?? '')
    .replace(`, ${NO_EYE_CONTACT}`, '')
    .replace(/,\s*$/, '')
  return { ...v, 'toggle.candid': candid, negative: candid ? `${neg}, ${NO_EYE_CONTACT}` : neg }
}

/** config/adult_themes.json → the whole 18+ dictionary (fixed themes and Tự ghép pieces). Throws with every problem. */
export const parseDict = (file: unknown): AdultDict => ({ themes: parseThemes(file), parts: parseParts(file) })

/** Problems with an edited dictionary (Settings), worded for the person editing it; empty when it is usable. */
export const dictErrors = (d: AdultDict) => [...themeErrors(d.themes), ...partsErrors(d.parts)]
