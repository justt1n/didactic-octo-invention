# The reveal scale ("Độ gợi cảm")

Handover notes for the part of Tiên Hiệp Studio that picks how revealing an outfit is: which tags and weights a level turns
into, where the numbers live, and what to edit to add a tier.

## Files

| File | Role |
|---|---|
| `app.json` → `reveal` block | **Default** tiers (`tiers`: label, last level, tags) and weights. Reload the page after editing; no build needed. |
| `data/user/default/xianxia_reveal.json` | Tiers edited in **Cài đặt → Bậc độ gợi cảm** (Settings → reveal tiers). When present it replaces `app.json`'s `reveal.tiers`. Deleting it (the "Khôi phục mặc định" / restore defaults button) goes back to the defaults. |
| `app.json` → field `level` | The slider: `max` is the top of the scale (120). |
| `app.json` → field `reveal_gain` | Weight strength, default 0.5. |
| `ui/src/lib/reveal.ts` | Class `RevealScale`, the only place with the logic, and `revealErrors` to validate a tier list. The UI and the graph both go through it. |
| `ui/src/components/RevealEditor.tsx` | The tier editor in Settings. |
| `ui/src/lib/reveal.test.ts` | Tests for the whole mapping. Run them after changing the config. |

## Current mapping

The scale runs from 1 to 120, 12 levels per tier. The highest tier today is 61–72, around level 70; levels 73–120 are free,
room for 4 more tiers. Until those exist, the higher levels stay in tier 5 and only the weight grows, up to its ceiling.

| Tier | Levels | Label (UI) | Tags |
|---|---|---|---|
| 0 | 1–12 | Kín đáo | fully clothed, modest, high collar |
| 1 | 13–24 | Chuẩn · hở vai | bare shoulders, collarbone, loose collar, … |
| 2 | 25–36 | Xẻ sâu · xẻ tà | deep plunging neckline, cleavage, high side slit, … |
| 3 | 37–48 | Xuyên thấu · hở eo | see-through fabric, sheer silk, sideboob, bare midriff, … |
| 4 | 49–60 | Tuột áo · hở lưng | clothes slipping off shoulders, falling robe, underboob, … |
| 5 | 61–72 (and every level above) | Gần như thiếu vải | barely clothed, revealing outfit, bare hips, … |

Each tier's `to` is its last level; the next tier starts at `to + 1`. The last tier's `to` is only its design range: every
higher level still belongs to it. The tier thresholds (`RevealScale.thresholds`) are the `to` of every tier but the last,
currently `[12, 24, 36, 48, 60]`: level 24 is tier 1, level 25 is tier 2.

A tier button in the UI jumps to the middle of its design range (`RevealScale.pick`): tier 5 jumps to 67.

### Weights

```
weight      = min(max_weight, max(0.1, 1 + (level − pivot) × gain / 100))
first pass  = min(weight, base_cap)
```

With the current config (`pivot` 20, `max_weight` 1.3, `base_cap` 1.2, gain 0.5):

| Level | 1 | 20 | 40 | 60 | 80 | 100 | 120 |
|---|---|---|---|---|---|---|---|
| Hires + face fix | 0.91 | 1.0 | 1.1 | 1.2 | 1.3 | 1.3 | 1.3 |
| First pass (layout) | 0.91 | 1.0 | 1.1 | 1.2 | 1.2 | 1.2 | 1.2 |

Why the ceilings:
- **`max_weight` 1.3:** with SDXL, once a tag group's weight goes past about 1.3–1.4 the image starts burning colour, skin
  turns greasy and fabric smears. It is worst in the hires pass.
- **`base_cap` 1.2:** the first pass decides composition, pose and scene. A lower weight there keeps the reveal tags from
  taking over the camera angle and the scene. Hires and face fix apply the full weight.

To make a tier more revealing, edit that tier's **tags**. Pushing the weight up is not the way.

## Node chain in the workflow

```
level (field) ──► 20 PrimitiveInt
                   ├─► 21 ComfyMathExpression  tier   = Σ int(a > threshold)
                   │        └─► 23 ImpactStringSelector  picks the tag line of the tier (one line per tier)
                   └─► 22 ComfyMathExpression  weight (a = level, b = gain)
reveal_gain ─────► 47 PrimitiveFloat ──► 22.b

23 + 22 ──► 27 "(tags:weight)" ──► 67 "{tags}, {prompt}" ──► 4  positive for hires + face fix
22 ──► 60 min(a, base_cap) ──► 61 "(tags:weight)" ──► 62 "{tags}, {prompt}" ──► 63 positive for the first pass
```

- The reveal tags go at the **start** of the prompt (nodes 62, 67). After the main prompt, which is longer than 77 tokens,
  they would land in a later CLIP chunk and lose most of their effect.
- Nodes 21, 22, 60 and `23.strings` are **rewritten on every generation** by `RevealScale.applyTo` from the tier list in use.
  Do not edit them by hand in the workflow; a test checks that the copy in `app.json` matches the generated one.
- Each tier's tags are joined into **one line**: line breaks in tags become spaces. Otherwise `ImpactStringSelector` would
  read them as extra tiers and pick the wrong line for every tier after.

## Locked negative

Every negative prompt gets, at the **end**, after every form value, with the same weight as that pass's reveal tags:
1. **The minor block list.** The words live in `config/minor_words.json` (its `negative` list is the block that is always
   added), re-read on every page load; not in `app.json` or the UI. `guardGraph` also adds it to any negative the template
   does not lock (nodes 5 and 64 are locked with a weight).
2. **`negative_locked.text` in `app.json`**: an optional extra list the UI cannot edit. It currently only blocks
   multi-person images and character sheets; there is no explicit-content block, the reveal scale decides how revealing an
   image is.

Before a graph goes to ComfyUI:
- **Positive prompts are filtered** (every text box except the negative, the tier tags, and finally every positive text of
  the finished graph through `guardGraph`): `_` becomes a space, wildcard syntax `{ } |` is dropped, then words related to
  minors are removed (the `positive` patterns of `config/minor_words.json`: loli, shota, teen, child, toddler, baby,
  schoolgirl, "12 years old", …). The tier editor and the default-values editor report these words as errors.
- **Negatives are filtered**: adult, mature, woman, women and grown are removed, so a negative cannot cancel the adult anchors
  (`mature female, adult woman`) in the main prompt (node 25), the face prompt (node 30) and the style prompt (node 94,
  `STYLE_PROMPT`).

See also [DISCLAIMER.md](../DISCLAIMER.md).

## Adding or editing tiers

**Usual way:** in the UI, **Cài đặt → Bậc độ gợi cảm** (user guide: [ADD_REVEAL_TIER.md](ADD_REVEAL_TIER.md)). Edits are
saved to `data/user/default/xianxia_reveal.json` through ComfyUI's userdata API.

**Changing the shipped defaults:** edit `reveal.tiers` in `app.json`, each tier being `{ "label", "to", "tags" }`, then run
the tests:

```bash
cd ui && npx vitest run
```

Validation rules, shared by the editor and app start-up (`revealErrors`):
- at least 2 tiers;
- every tier has a label and tags;
- `to` is an integer, increasing, and not above the `max` of the `level` field.

If `app.json` is invalid, the app shows an error on open. If the edited copy in `user/` no longer fits (for example the scale
got shorter), the app ignores it, uses the defaults and shows a warning.

Other changes (in `app.json` only):

| To change | Edit |
|---|---|
| Length of the scale | `max` of the `level` field |
| Which level has weight 1.0 | `reveal.pivot` |
| How fast tags strengthen with the level | `default` of the `reveal_gain` field |
| Weight ceilings | `reveal.max_weight`, `reveal.base_cap` |
