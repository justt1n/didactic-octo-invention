import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { buildPrompt, defaults, type AppConfig } from './graph'
import { RevealScale, minorWordsErrors, minorWordsIn, revealErrors, revealOf, setMinorWords, withoutMinorWords, type RevealTier } from './reveal'

const cfg: AppConfig = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8'))
const scale = revealOf(cfg)
const lock = revealOf(cfg).lockText()
const withTiers = (tiers: RevealTier[]): AppConfig => ({ ...cfg, reveal: { ...cfg.reveal, tiers } })

test('shipped config: 6 tiers 12 levels wide on a 1–120 scale', () => {
  expect(scale.tierCount).toBe(6)
  expect(scale.levelMax).toBe(120)
  expect(scale.thresholds).toEqual([12, 24, 36, 48, 60])
})

test('editor errors name the tier and the problem', () => {
  const t = cfg.reveal.tiers
  expect(revealErrors(t, 120)).toEqual([])
  expect(revealErrors(t.slice(0, 1), 120)).toEqual(['Cần ít nhất 2 bậc.'])
  expect(revealErrors([t[0], { ...t[1], to: 12 }], 120)).toEqual(['Bậc 1: "đến mức" phải lớn hơn bậc trước (12).'])
  expect(revealErrors([t[0], { ...t[1], to: 130 }], 120)).toEqual(['Bậc 1: "đến mức" vượt thang (120).'])
  expect(revealErrors([{ ...t[0], label: ' ', tags: '' }, { ...t[1], to: NaN }], 120)).toEqual([
    'Bậc 0: chưa có tên.',
    'Bậc 0: chưa có tag.',
    'Bậc 1: "đến mức" phải là số nguyên từ 1.',
  ])
  expect(() => new RevealScale(withTiers(t.slice(0, 1)))).toThrow(/ít nhất 2 bậc/)
})

test('level -> tier: current top tier sits around 70 of 120', () => {
  expect([1, 12, 13, 24, 25, 36, 37, 48, 49, 60, 61, 72, 120].map((l) => scale.tierOf(l))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5])
  expect([scale.range(0), scale.range(5)]).toEqual([
    [1, 12],
    [61, 72],
  ])
  expect(scale.labelOf(70)).toBe(cfg.reveal.tiers[5].label)
  // tier buttons jump to the middle of the designed range
  expect([0, 1, 4, 5].map((i) => scale.pick(i))).toEqual([7, 19, 55, 67])
})

test('level -> weight: pivot 1.0, linear in strength, capped for both passes', () => {
  expect([scale.weight(20, 0.5), scale.weight(40, 0.5), scale.weight(60, 0.5), scale.weight(120, 0.5)]).toEqual([1, 1.1, 1.2, 1.3])
  expect([scale.weight(1, 10), scale.weight(250, 2)]).toEqual([0.1, cfg.reveal.max_weight])
  expect(scale.baseWeight(120, 2)).toBe(cfg.reveal.base_cap)
})

test('built graph carries the same mapping as the class', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), level: 55, reveal_gain: 0.5 })
  expect(g['20'].inputs.value).toBe(55)
  expect(g['47'].inputs.value).toBe(0.5)
  expect(g['21'].inputs.expression).toBe('int(a > 12) + int(a > 24) + int(a > 36) + int(a > 48) + int(a > 60)')
  expect(String(g['23'].inputs.strings).split('\n')).toEqual(cfg.reveal.tiers.map((t) => t.tags))
  expect(g['22'].inputs.expression).toBe('round(min(1.3, max(0.1, 1 + (a - 20) * b / 100)), 2)')
  expect(g['60'].inputs.expression).toBe('min(a, 1.2)')
  // stored workflow agrees too, for anyone reading app.json directly
  for (const [n, k] of [['21', 'expression'], ['22', 'expression'], ['60', 'expression'], ['23', 'strings']])
    expect(cfg.workflow[n].inputs[k]).toBe(g[n].inputs[k])
})

test('an added tier reaches the graph; a line break in its tags cannot shift the tiers', () => {
  const more = withTiers([...cfg.reveal.tiers, { label: 'Bậc 6', to: 84, tags: 'tag 1,\n tag 2' }])
  const s = revealOf(more)
  expect([s.tierOf(72), s.tierOf(73), s.range(6), s.pick(6)]).toEqual([5, 6, [73, 84], 79])
  const g = buildPrompt(more, defaults(more))
  expect(g['21'].inputs.expression).toMatch(/int\(a > 72\)$/)
  const lines = String(g['23'].inputs.strings).split('\n')
  expect([lines.length, lines[6]]).toEqual([7, 'tag 1, tag 2'])
})

test('locked negative weighs as much as the reveal phrase of its pass', () => {
  const neg = (level: number, reveal_gain: number) => {
    const g = buildPrompt(cfg, { ...defaults(cfg), negative: 'USER', level, reveal_gain })
    return [String(g['5'].inputs.text), String(g['64'].inputs.text)]
  }
  // the default "1 cô" adds its own negative right after the user's
  const solo = cfg.fields.find((f) => f.id === 'girls')!.options!.find((o) => o.value === '1')!.negative
  expect(neg(20, 1)).toEqual([`USER, ${solo}, ${lock}`, `USER, ${solo}, ${lock}`])
  expect(neg(60, 0.5)).toEqual([`USER, ${solo}, (${lock}:1.2)`, `USER, ${solo}, (${lock}:1.2)`])
  expect(neg(250, 2)).toEqual([`USER, ${solo}, (${lock}:${cfg.reveal.max_weight})`, `USER, ${solo}, (${lock}:${cfg.reveal.base_cap})`])
})

test('minor block lives in code: still applied when app.json lists nothing', () => {
  expect(cfg.negative_locked.text).not.toMatch(/loli|underage/)
  const bare: AppConfig = { ...cfg, negative_locked: { ...cfg.negative_locked, text: '' } }
  for (const g of [buildPrompt(bare, defaults(bare)), buildPrompt(cfg, defaults(cfg))])
    for (const n of ['5', '64']) expect(String(g[n].inputs.text)).toContain(revealOf(bare).lockText())
})

test('minor words are cut from every positive prompt, never from the negative', () => {
  expect(minorWordsIn('Loli, kids, teenagers, flat-chested, kidney, petite')).toEqual(['loli', 'kids', 'teenagers', 'flat-chested', 'petite'])
  expect(withoutMinorWords('1girl, (loli:1.2), smile, child, red hair')).toBe('1girl, smile, red hair')
  const g = buildPrompt(cfg, { ...defaults(cfg), scene: 'loli, garden', outfit: 'petite, red dress', negative: 'child' })
  const pos = [g['26'], g['28'], g['29']].map((n) => String(n.inputs.value)).join(' | ')
  expect(minorWordsIn(pos)).toEqual([])
  expect(String(g['5'].inputs.text).startsWith('child, ')).toBe(true)
})

test('a tier asking for minors cannot be saved, and its tags never reach the graph', () => {
  const t = cfg.reveal.tiers
  expect(revealErrors([t[0], { ...t[1], tags: 'loli, smile' }], 120)).toEqual(['Bậc 1: tag có từ bị cấm (loli).'])
  const sneaky: AppConfig = { ...cfg, reveal: { ...cfg.reveal, tiers: t } }
  sneaky.reveal.tiers = t.map((x, i) => (i === 1 ? { ...x, tags: 'bare shoulders, child' } : x))
  // the constructor refuses it; buildPrompt on a config that slipped past would still scrub it
  expect(() => new RevealScale(sneaky)).toThrow(/bị cấm/)
})


test('minor filter: every variant is caught, underscores read as spaces, nothing left dangling', () => {
  const caught = [
    'loli', 'lolita', 'lolicon', 'shota', 'shotacon', 'teen', 'teen girl', 'preteen', 'pre-teen', 'teenager', 'child',
    'children', 'childlike', 'child-like', 'kid', 'kids', 'toddler', 'infant', 'baby', 'babies', 'schoolgirl', 'aged down',
    'flat chest', 'flat-chested', 'flatchest', 'flat_chest', 'teen_girl', 'loli_body', '12 years old', '12-year-old', '12yo',
    '5 yo', '17 y/o', 'underage', 'young girl', 'little girl', 'small boy', 'school uniform', 'sailor uniform', 'serafuku',
    'student', 'students', 'jk', 'middle school', 'high school student', 'elementary school', 'adolescent', 'adolescence',
    'minor', 'tween', 'prepubescent', 'puberty', 'fifteen years old', 'aged 15', 'younger sister', 'imouto', 'schoolboy',
    'kindergarten',
  ]
  for (const w of caught) {
    expect(minorWordsIn(w), w).not.toEqual([])
    expect(withoutMinorWords(`1girl, ${w}, smile`), w).toMatch(/^1girl, (girl, |body, |student, )?smile$/)
  }
  expect(withoutMinorWords('1girl, child-like body, smile')).toBe('1girl, body, smile')
  // adults and ordinary words stay
  for (const ok of ['young adult woman', 'mature female', 'adult woman', '18 years old', '25yo', '100 years old', 'kidney', '1girl', 'young woman', 'small waist',
    'minority', 'studio lighting', 'sect disciple', 'eighteen years old', 'aged 25'])
    expect(minorWordsIn(ok), ok).toEqual([])
  // the minor block itself is all minor words, so the two lists cannot drift apart
  const bare: AppConfig = { ...cfg, negative_locked: { ...cfg.negative_locked, text: '' } }
  expect(withoutMinorWords(revealOf(bare).lockText())).toBe('')
})

test("the app's own builder tags pass the minor filter unchanged", () => {
  for (const b of Object.values(cfg.builders))
    for (const t of [b.base ?? '', ...b.attrs.flatMap((a) => a.options.map((o) => o.tags))]) expect(withoutMinorWords(t), t).toBe(t.trim())
})

test('wildcard syntax is dropped from positive boxes, so FaceDetailer cannot rebuild a cut word', () => {
  expect(withoutMinorWords('{lo|lo}li, __loli__, red hair')).toBe('lololi, red hair')
  const g = buildPrompt(cfg, { ...defaults(cfg), character: '{lo|lo}li, {chi|chi}ld, red hair' })
  expect(String(g['26'].inputs.value)).not.toMatch(/[{}|]/)
})

test('a negative cannot cancel the adult anchors', () => {
  const g = buildPrompt(cfg, { ...defaults(cfg), negative: 'blurry, (mature female, adult woman:1.5), grown-up, adult_women' })
  for (const n of ['5', '64']) {
    const text = String(g[n].inputs.text)
    expect(text.startsWith('blurry, (female:1.5), '), text).toBe(true)
    expect(text.endsWith(lock), text).toBe(true)
    expect(text).not.toMatch(/adult|mature|woman|women|grown/i)
  }
})

test('a broken minor word file is refused with a readable reason, and the list in use stays', () => {
  const ok = JSON.parse(readFileSync(new URL('../../../config/minor_words.json', import.meta.url), 'utf8'))
  expect(minorWordsErrors(ok)).toEqual([])
  expect(minorWordsErrors(null)).toHaveLength(2)
  expect(minorWordsErrors({ ...ok, positive: [] })).toEqual(['"positive" phải là danh sách chuỗi, không rỗng.'])
  expect(minorWordsErrors({ ...ok, positive: [...ok.positive, 'loli('] })[0]).toMatch(/dòng \d+ \("loli\("\) không phải regex hợp lệ/)
  expect(minorWordsErrors({ ...ok, positive: [...ok.positive, 'x*'] })[0]).toMatch(/chuỗi rỗng/)
  expect(minorWordsErrors({ ...ok, negative: [...ok.negative, 'cat'] })).toEqual(['negative "cat" không khớp dòng nào trong positive.'])
  expect(() => setMinorWords({ ...ok, positive: ['loli('] })).toThrow(/minor_words\.json/)
  expect(minorWordsIn('loli, cat')).toEqual(['loli'])
})
