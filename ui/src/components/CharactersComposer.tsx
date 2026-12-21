import { Check, Flame, LayoutGrid, Loader2, PencilLine, Plus, RefreshCw, Save, Shirt, Shuffle, Sparkles, Trash2, UsersRound, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BuilderPanel } from '@/components/BuilderPanel'
import { Chip, Composer, LevelPicker, Option, RunButton } from '@/components/Controls'
import { randomSeed, randomVariation } from '@/components/FieldRenderer'
import { thumbUrl, uploadToInput, viewInputUrl, viewUrl, type Character } from '@/lib/comfy'
import { levelLabel, revealOf } from '@/lib/reveal'
import {
  applyBuilder,
  builderState,
  catalogState,
  stateFromRecord,
  withCharacter,
  withExtra,
  type AppConfig,
  type CatalogItem,
  type SetValues,
  type Values,
} from '@/lib/graph'

export type CharTab = 'face' | 'wardrobe'

type Props = {
  cfg: AppConfig
  /** save a reveal tier's tags from the level picker */
  editTier?: (i: number, tags: string) => Promise<void>
  values: Values
  setValues: SetValues
  chars: Character[]
  tab: CharTab
  setTab: (t: CharTab) => void
  /** candidate chosen in the grid (state lives in App, the grid is there) */
  picked: { file: string; seed: number; params: Values } | null
  setPicked: (p: null) => void
  saveChars: (next: Character[], msg: string) => Promise<boolean>
  onGenerate: (batch: Values[]) => void
  /** a character was renamed: carry its generation history over to the new name */
  onRenamed: (from: string, to: string) => void
  /** latest finished trial of the outfit in the form, saved as its thumbnail */
  trialFile?: string
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'nhan-vat'

/** Nhân vật: pick or start a character, then its face (candidates -> commit) or its wardrobe (trials -> save). */
export function CharactersComposer(p: Props) {
  const { cfg, values, setValues, chars, tab, setTab, setPicked, saveChars, onRenamed } = p
  const current = chars.find((c) => c.name === values.characterName)

  const open = (c: Character) => {
    setPicked(null)
    setValues(withCharacter(cfg, values, c))
  }
  const fresh = () => {
    setPicked(null)
    setValues({ ...values, characterName: '', portrait: '' })
    setTab('face')
  }
  const rename = async () => {
    if (!current) return
    const nm = prompt(`Tên mới cho "${current.name}"`, current.name)?.trim()
    if (!nm || nm === current.name) return
    if (chars.some((c) => c.name === nm)) return toast.error(`Đã có nhân vật "${nm}"`)
    if (
      await saveChars(
        chars.map((c) => (c.name === current.name ? { ...c, name: nm } : c)),
        `Đã đổi tên thành "${nm}"`,
      )
    ) {
      setValues((v) => ({ ...v, characterName: nm }))
      onRenamed(current.name, nm)
    }
  }
  const remove = async () => {
    if (!current || !confirm(`Xoá nhân vật "${current.name}" cùng tủ đồ ${current.outfits.length} bộ? Ảnh đã tạo vẫn giữ trong thư viện.`)) return
    if (
      await saveChars(
        chars.filter((c) => c.name !== current.name),
        `Đã xoá "${current.name}"`,
      )
    )
      setValues((v) => ({ ...v, characterName: '', portrait: '' }))
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Nhân vật">
        <button
          onClick={fresh}
          className={`flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-lg border border-dashed p-2 text-xs outline-none transition focus-visible:ring-2 focus-visible:ring-ring ${
            !current ? 'border-primary text-foreground' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <span className="grid size-16 place-items-center">
            <Plus className="size-6" />
          </span>
          Nhân vật mới
        </button>
        {chars.map((c) => (
          <button
            key={c.name}
            onClick={() => open(c)}
            aria-pressed={current?.name === c.name}
            className={`flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-lg border p-2 text-xs outline-none transition focus-visible:ring-2 focus-visible:ring-ring ${
              current?.name === c.name ? 'border-primary bg-primary/10' : 'hover:border-foreground/30'
            }`}
          >
            {c.portrait ? (
              <img src={viewInputUrl(c.portrait)} alt="" className="size-16 rounded object-cover object-top" />
            ) : (
              <span className="bg-muted grid size-16 place-items-center rounded">
                <UsersRound className="text-muted-foreground size-6" />
              </span>
            )}
            <span className="w-full truncate text-center font-medium">{c.name}</span>
            <span className="text-muted-foreground tabular-nums">{c.outfits.length} bộ đồ</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(t) => setTab(t as CharTab)}>
          <TabsList>
            <TabsTrigger value="face">Gương mặt</TabsTrigger>
            <TabsTrigger value="wardrobe" disabled={!current}>
              Tủ đồ{current ? ` · ${current.outfits.length}` : ''}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {current && (
          <div className="ml-auto flex gap-1">
            <Button variant="ghost" size="sm" onClick={rename}>
              <PencilLine /> Đổi tên
            </Button>
            <Button variant="ghost" size="sm" className="hover:text-destructive" onClick={remove}>
              <Trash2 /> Xoá
            </Button>
          </div>
        )}
      </div>

      {/* keyed so the name boxes start from the opened character / loaded outfit */}
      {tab === 'face' || !current ? (
        <Face key={String(values.characterName ?? '')} {...p} />
      ) : (
        <Wardrobe key={`${current.name}|${String(values.outfitName ?? '')}`} {...p} char={current} />
      )}
    </div>
  )
}

function Face({ cfg, values, setValues, chars, picked, saveChars, onGenerate, setTab }: Props) {
  const [name, setName] = useState(String(values.characterName ?? ''))
  const [saving, setSaving] = useState(false)
  const n = cfg.steps.character.candidates ?? 4
  const exists = chars.some((c) => c.name === name.trim())

  const commit = async () => {
    if (!picked) return
    const nm = name.trim()
    setSaving(true)
    try {
      const portrait = await uploadToInput(picked.file, `${slug(nm)}.png`)
      const old = chars.find((c) => c.name === nm)
      const c: Character = {
        name: nm,
        // from the picked candidate, not the form: the description may have been edited since
        character: String(picked.params.character),
        attrs: builderState(cfg.builders, 'character', picked.params),
        seed: picked.seed,
        portrait,
        outfits: old?.outfits ?? [],
      }
      if (await saveChars(old ? chars.map((x) => (x.name === nm ? c : x)) : [...chars, c], `Đã chốt nhân vật "${nm}"`)) {
        setValues((v) => ({
          ...v,
          characterName: nm,
          seed: c.seed,
          portrait,
          variation: 0,
        }))
        setTab('wardrobe')
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Composer
        value={builderState(cfg.builders, 'character', values).extra ?? ''}
        onChange={(t) => setValues(withExtra(cfg, 'character', values, t))}
        placeholder="Mô tả gương mặt, tóc, phụ kiện bằng tiếng Anh. Vd: gentle smile, long silver hair, jade hairpin"
      >
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {picked && (
            <Button variant="outline" className="h-9" onClick={() => onGenerate([values])} title={`Vẽ lại seed ${String(values.seed)} với mô tả hiện tại`}>
              <RefreshCw /> Vẽ lại mặt đã chọn
            </Button>
          )}
          <RunButton
            label={`Tạo ${n} gương mặt`}
            icon={<Sparkles />}
            onClick={() =>
              onGenerate(
                Array.from({ length: n }, () => ({
                  ...values,
                  seed: randomSeed(),
                })),
              )
            }
          />
        </div>
      </Composer>

      {picked ? (
        <div className="bg-card flex flex-wrap items-center gap-3 rounded-xl border p-3">
          <img src={viewUrl(picked.file, true)} alt="" className="size-12 rounded object-cover object-top" />
          <Input
            className="max-w-64"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Đặt tên, vd: Tiên tử Lam Nguyệt"
            aria-label="Tên nhân vật"
          />
          <Button disabled={!name.trim() || saving} onClick={commit}>
            {saving ? <Loader2 className="animate-spin" /> : <Check />} Chốt nhân vật
          </Button>
          <span className="text-muted-foreground text-xs">
            {exists ? 'Trùng tên: cập nhật gương mặt, giữ tủ đồ.' : 'Lưu gương mặt này để dùng ở mọi ảnh sau.'}
          </span>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">Tạo vài gương mặt, bấm chọn một cái ưng ý rồi đặt tên và chốt.</p>
      )}

      <section className="space-y-2" aria-label="Chi tiết gương mặt">
        <p className="text-muted-foreground text-xs">Chi tiết gương mặt, chọn thêm nếu muốn. Ảnh thử là chân dung nửa người, nền trơn, áo trắng.</p>
        <BuilderPanel cfg={cfg} b="character" values={values} setValues={setValues} noExtra />
      </section>
    </>
  )
}

function Wardrobe({ cfg, values, setValues, chars, saveChars, onGenerate, trialFile, char, editTier }: Props & { char: Character }) {
  const [outfitName, setOutfitName] = useState(String(values.outfitName ?? ''))
  const catalog = cfg.builders.outfit.catalog ?? []
  const load = setValues
  const withCatalog = (v: Values, it: CatalogItem): Values =>
    applyBuilder(cfg.builders, 'outfit', { ...v, outfitName: it.name, level: it.level ?? v.level }, catalogState(it))

  const save = async () => {
    const nm = outfitName.trim()
    const old = char.outfits.find((x) => x.name === nm)
    try {
      // a copy in input/xianxia/: the trial image itself may be deleted from the library later
      const thumb = trialFile ? await uploadToInput(trialFile, `thumb_${trialFile}`) : old?.thumb
      const o = {
        name: nm,
        prompt: String(values.outfit),
        attrs: builderState(cfg.builders, 'outfit', values),
        level: Number(values.level),
        thumb,
      }
      const outfits = old ? char.outfits.map((x) => (x.name === nm ? o : x)) : [...char.outfits, o]
      const ok = await saveChars(
        chars.map((c) => (c.name === char.name ? { ...c, outfits } : c)),
        old ? `Đã cập nhật bộ "${nm}"` : `Đã thêm "${nm}" vào tủ đồ của ${char.name}`,
      )
      if (ok) setValues((v) => ({ ...v, outfitName: nm }))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const remove = (nm: string) => {
    if (!confirm(`Xoá bộ "${nm}" khỏi tủ đồ của ${char.name}? Ảnh đã tạo không bị ảnh hưởng.`)) return
    saveChars(
      chars.map((c) => (c.name === char.name ? { ...c, outfits: c.outfits.filter((o) => o.name !== nm) } : c)),
      `Đã xoá bộ "${nm}"`,
    )
  }

  return (
    <>
      {char.outfits.length > 0 && (
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(7rem, 1fr))' }} aria-label={`Tủ đồ của ${char.name}`}>
          {char.outfits.map((o) => {
            const on = values.outfitName === o.name
            return (
              <div
                key={o.name}
                className={`group relative aspect-square overflow-hidden rounded-xl border ${on ? 'border-primary ring-primary ring-1' : 'hover:border-foreground/30'}`}
              >
                <button
                  className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  title={o.prompt}
                  aria-pressed={on}
                  onClick={() =>
                    load(
                      applyBuilder(
                        cfg.builders,
                        'outfit',
                        { ...values, outfitName: o.name, level: o.level ?? values.level },
                        stateFromRecord(cfg.builders.outfit, o.attrs, o.prompt),
                      ),
                    )
                  }
                >
                  {o.thumb ? (
                    <img src={thumbUrl(o.thumb)} alt="" className="size-full object-cover object-top" />
                  ) : (
                    <Shirt className="text-muted-foreground mx-auto size-8" />
                  )}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 to-transparent px-2 pt-5 pb-1.5 text-left text-xs font-medium text-white">
                    {o.name}
                  </span>
                </button>
                <button
                  onClick={() => remove(o.name)}
                  aria-label={`Xoá bộ ${o.name}`}
                  title="Xoá khỏi tủ đồ"
                  className="hover:text-destructive absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      <Composer
        value={builderState(cfg.builders, 'outfit', values).extra ?? ''}
        onChange={(t) => setValues(withExtra(cfg, 'outfit', values, t))}
        placeholder="Mô tả bộ đồ bằng tiếng Anh. Vd: light blue silk hanfu, wide sleeves, silver embroidery"
      >
        {catalog.length > 0 && (
          <Chip title="Mẫu có sẵn" icon={<Shirt />} label={catalog.some((it) => it.name === values.outfitName) ? String(values.outfitName) : 'Mẫu có sẵn'}>
            {(close) =>
              catalog.map((it) => (
                <Option key={it.name} on={values.outfitName === it.name} onClick={() => (load(withCatalog(values, it)), close())}>
                  {it.name}
                </Option>
              ))
            }
          </Chip>
        )}
        <Chip title="Độ hở" icon={<Flame />} label={levelLabel(cfg, values)} wide>
          {() => (
            <div className="p-2">
              <LevelPicker cfg={cfg} values={values} setValues={setValues} editTier={editTier} />
            </div>
          )}
        </Chip>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="ghost"
            className="h-9"
            title={`Mỗi mẫu một ảnh thử: ${catalog.length} ảnh, khoảng ${Math.round(catalog.length * 1.5)} phút`}
            onClick={() =>
              confirm(`Xếp ${catalog.length} ảnh thử, khoảng ${Math.round(catalog.length * 1.5)} phút máy chạy?`) &&
              onGenerate(catalog.map((it) => withCatalog(values, it)))
            }
          >
            <LayoutGrid /> Thử cả {catalog.length} mẫu
          </Button>
          <Button variant="outline" className="h-9" onClick={() => onGenerate([{ ...values, variation: randomVariation() }])}>
            <Shuffle /> Dáng khác
          </Button>
          <RunButton label="Thử bộ đồ" icon={<Sparkles />} onClick={() => onGenerate([values])} />
        </div>
      </Composer>

      {values['toggle.reveal'] !== false && revealOf(cfg).tierOf(Number(values.level)) === 0 && builderState(cfg.builders, 'outfit', values).reveal && (
        <p className="text-xs text-amber-400">
          Mức "{revealOf(cfg).tiers[0].label}" thêm "kín cổ, kín đáo" vào prompt, ngược với các chi tiết gợi cảm đã chọn. Nâng độ hở lên trên{' '}
          {revealOf(cfg).tiers[0].to} hoặc bỏ các chi tiết đó.
        </p>
      )}

      <section className="space-y-2" aria-label="Chi tiết bộ đồ">
        <p className="text-muted-foreground text-xs">Chi tiết bộ đồ, chọn thêm nếu muốn. Ảnh thử: toàn thân, nền trơn, dùng gương mặt của {char.name}.</p>
        <BuilderPanel cfg={cfg} b="outfit" values={values} setValues={setValues} noExtra />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-64"
          value={outfitName}
          onChange={(e) => setOutfitName(e.target.value)}
          placeholder="Tên bộ, vd: Lam y lụa mỏng"
          aria-label="Tên bộ đồ"
        />
        <Button variant="secondary" disabled={!outfitName.trim()} onClick={save}>
          <Save /> Lưu vào tủ đồ
        </Button>
        <span className="text-muted-foreground text-xs">
          {char.outfits.some((o) => o.name === outfitName.trim())
            ? 'Trùng tên: ghi đè bộ này.'
            : 'Lưu thiết kế đang mô tả (kèm ảnh thử mới nhất) để dùng ở Tạo ảnh.'}
        </span>
      </div>
    </>
  )
}
