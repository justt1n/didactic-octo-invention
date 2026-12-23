import {
  Bookmark,
  Clapperboard,
  Cpu,
  Dices,
  Download,
  Flame,
  Frame,
  Gauge,
  Image as ImageIcon,
  Images,
  Languages,
  Layers,
  LoaderCircle,
  RotateCcw,
  Save,
  Shirt,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { BuilderPanel } from '@/components/BuilderPanel'
import { useClashConfirm } from '@/components/ClashConfirm'
import { KeywordsButton } from '@/components/KeywordsDialog'
import { WebPromptButton } from '@/components/WebPromptDialog'
import { Chip, Composer, LevelPicker, MenuLabel, Option, RunButton, Tile, TileGrid } from '@/components/Controls'
import { FieldRenderer, randomVariation } from '@/components/FieldRenderer'
import { ModelPanel, ok as okModel, shortModel, useFiles } from '@/components/ModelPanel'
import { handWritten, PromptPanel } from '@/components/PromptPanel'
import { loadPresets, loadScenes, savePresets, saveScenes, thumbUrl, uploadToInput, viewInputUrl, writeTags, type Character, type Scene } from '@/lib/comfy'
import {
  applyBuilder,
  blankForm,
  builderState,
  NO_BASE,
  catalogState,
  lorasOf,
  stateFromRecord,
  toggleOn,
  withCharacter,
  withExtra,
  type AppConfig,
  type BuilderState,
  type Graph,
  type Values,
} from '@/lib/graph'
import { dedupeTags, promptsOf, tagSet } from '@/lib/prompt'
import { clashesOf, composeTheme, diversify, randomState, undrawn, withTheme } from '@/lib/random'
import { levelLabel } from '@/lib/reveal'

// presets used to live in this browser's localStorage; moved once to user/default/ on first load
const LEGACY_PRESET_KEY = 'xianxia.presets'
const COUNTS = [1, 2, 4, 8]
/** this browser: open the prompt review before every Tạo ảnh ('0' = straight to the queue) */
const ASK_KEY = 'xianxia.reviewPrompt'

type Props = {
  cfg: AppConfig
  values: Values
  setValues: (v: Values) => void
  onGenerate: (jobs: Values[]) => void
  chars: Character[]
  /** open the Nhân vật page */
  onManage: () => void
  /** latest finished image of the scene in the form, saved as its thumbnail */
  sceneFile?: string
  /** save a reveal tier's tags (Độ hở menu) */
  editTier: (i: number, tags: string) => Promise<void>
  /** the graph a form would be sent as (saved character applied, step forced) */
  graphOf: (v: Values) => Graph
  /** a prompt copied from the web, with its parameters; resolves false when nothing in it was usable */
  onImport: (text: string) => Promise<boolean>
}

/** A folded builder row's summary: labels of its picks, then its free text unless that is shown elsewhere. */
const pickedLabels = (cfg: AppConfig, b: string, values: Values, extra = true) => {
  const st = builderState(cfg.builders, b, values)
  const labels = (cfg.builders[b]?.attrs ?? []).flatMap((a) =>
    (st[a.id] ?? '')
      .split(',')
      .filter(Boolean)
      .map((id) => a.options.find((o) => o.id === id)?.label),
  )
  return [...labels, extra && st.extra?.trim()].filter(Boolean).join(' · ')
}

/** Tạo ảnh: one description box, a row of quick choices, and the rest as square tiles right under it. */
export function StudioComposer({ cfg, values, setValues, onGenerate, chars, onManage, sceneFile, editTier, graphOf, onImport }: Props) {
  const [count, setCount] = useState(1)
  const [locked, setLocked] = useState(false)
  const clashAsk = useClashConfirm(cfg)
  const [writing, setWriting] = useState(false)
  // the one settings tile whose panel is open
  const [tile, setTile] = useState<string | null>(null)
  const [review, setReview] = useState(false)
  const [askFirst, setAskFirstRaw] = useState(() => localStorage.getItem(ASK_KEY) !== '0')
  const setAskFirst = (on: boolean) => (setAskFirstRaw(on), localStorage.setItem(ASK_KEY, on ? '1' : '0'))
  // opened from a chip menu: the tile's dialog
  const showTile = setTile
  const set = (id: string, v: string | number | boolean) => setValues({ ...values, [id]: v })
  const sceneB = Object.keys(cfg.builders).find((id) => cfg.builders[id].target === 'scene')

  // ---- quick choices
  const char = chars.find((c) => c.name === values.characterName)
  const catalog = cfg.builders.outfit?.catalog ?? []
  const wear = (name: string, level: number | undefined, st: BuilderState) =>
    // wearing an outfit also sets its own reveal level
    setValues(applyBuilder(cfg.builders, 'outfit', { ...values, outfitName: name, level: level ?? values.level }, st))
  // free text typed in the menu: no picks, no saved name, only the builder's extra text
  const outfitSt = builderState(cfg.builders, 'outfit', values)
  const freeOutfit = !values.outfitName && Object.keys(outfitSt).every((k) => k === 'extra' || k === NO_BASE)
  const randomOutfit = !!values.randomOutfit
  const size = cfg.fields.find((f) => f.id === 'size')
  const girls = cfg.fields.find((f) => f.id === 'girls')
  const sizeLabel = size?.options?.find((o) => o.value === values.size)?.label.split(' ')[0] ?? 'Khung'
  const mode = cfg.modes.find((m) => Object.entries(m.toggles).every(([t, on]) => values[`toggle.${t}`] === on))
  const models = (useFiles('checkpoints') ?? []).filter((m) => okModel(m))
  const seedField = cfg.fields.find((f) => f.id === 'seed')
  const variation = cfg.fields.find((f) => f.id === 'variation')

  // ---- generate: N images, each its own layout unless the layout is locked
  const generate = (levels?: number[]) => {
    const start = Number(values.variation)
    const batch: Values[] = levels
      ? levels.map((level) => ({ ...values, level }))
      : Array.from({ length: count }, (_, i) => ({
          ...values,
          variation: locked ? start + i : randomVariation(),
        }))
    if (!batch.length) return toast.error('Danh sách mức trống (nhập số từ 1, cách nhau bởi dấu phẩy)')
    if (!locked) setValues(batch[batch.length - 1])
    // unticked "Chọn bộ đồ": a new random outfit per image (a level sweep keeps one, so only the reveal changes);
    // saved as a picked outfit, so Dùng lại brings back that exact outfit
    const one = randomState(cfg, 'outfit')
    const dress = (v: Values) => applyBuilder(cfg.builders, 'outfit', { ...v, outfitName: '', randomOutfit: false }, levels ? one : randomState(cfg, 'outfit'))
    const make = (v: Values) => {
      const x = values.diverse ? diversify(cfg, v) : v
      return randomOutfit ? dress(x) : x
    }
    const made = batch.map(make)
    // semi-random: a drawn clashing pair asks first; pairs the user set up are only the warning line
    if (!values.diverse) return onGenerate(made)
    void clashAsk.ask(made, (i) => make(batch[i]), clash).then((b) => b && onGenerate(b))
  }

  // ---- the description box: tags the rest of the form already sends, and face tags that would override the character
  const sceneText = sceneB ? (builderState(cfg.builders, sceneB, values).extra ?? '') : String(values.scene)
  const setScene = (t: string) => setValues(sceneB ? withExtra(cfg, sceneB, values, t) : { ...values, scene: t })
  const settled = tagSet(promptsOf(graphOf(sceneB ? withExtra(cfg, sceneB, values, '') : { ...values, scene: '' })).positive[0]?.text ?? '')

  // semi-random redraws its attributes anyway, so only what stays can clash
  const clash = clashesOf(cfg, values.diverse ? undrawn(cfg, values) : values)
  const runLabel = count > 1 ? `Tạo ${count} ảnh` : 'Tạo ảnh'
  const run = () => (setReview(false), generate())

  return (
    <>
      <Composer
        value={sceneText}
        onChange={setScene}
        settled={settled}
        placeholder="Mô tả cảnh, tư thế, ánh sáng bằng tiếng Anh. Vd: sitting on a rock by a waterfall, looking back over shoulder, moonlight. Gõ tiếng Việt thì bấm Viết tag từ tiếng Việt"
      >
        <Chip
          title="Nhân vật"
          icon={
            char?.portrait ? <img src={viewInputUrl(char.portrait)} alt="" className="-ml-1.5 size-6 rounded-full object-cover object-top" /> : <UserRound />
          }
          label={char?.name ?? 'Tự mô tả'}
        >
          {(close) => (
            <>
              {chars.map((c) => (
                <Option
                  key={c.name}
                  on={c.name === char?.name}
                  hint={`${c.outfits.length} bộ`}
                  onClick={() => (setValues(withCharacter(cfg, values, c)), close())}
                >
                  {c.portrait ? (
                    <img src={viewInputUrl(c.portrait)} alt="" className="size-7 rounded object-cover object-top" />
                  ) : (
                    <UserRound className="size-7 p-1" />
                  )}
                  <span className="truncate">{c.name}</span>
                </Option>
              ))}
              <Option on={!char} onClick={() => (setValues({ ...values, characterName: '', portrait: '' }), close())}>
                <span className="text-muted-foreground">Không dùng nhân vật đã lưu</span>
              </Option>
              <div className="mt-1 border-t pt-1">
                <Option onClick={() => (close(), onManage())}>Tạo / quản lý nhân vật…</Option>
              </div>
            </>
          )}
        </Chip>

        <label className="text-muted-foreground flex h-8 cursor-pointer items-center gap-1.5 text-sm" title="Bỏ chọn: mỗi ảnh một bộ đồ ngẫu nhiên">
          <input type="checkbox" className="accent-primary size-4" checked={!randomOutfit} onChange={(e) => set('randomOutfit', !e.target.checked)} />
          {randomOutfit ? 'Bộ đồ ngẫu nhiên' : 'Chọn bộ đồ'}
        </label>
        <label
          className="text-muted-foreground flex h-8 cursor-pointer items-center gap-1.5 text-sm"
          title="Mỗi ảnh bốc lại góc máy, tư thế/hành động, ánh mắt, ánh sáng, thời gian và biểu cảm; giữ nhân vật, bộ đồ, địa điểm"
        >
          <input type="checkbox" className="accent-primary size-4" checked={!!values.diverse} onChange={(e) => set('diverse', e.target.checked)} />
          Bán ngẫu nhiên
        </label>
        {!randomOutfit && (
          <Chip title="Bộ đồ" icon={<Shirt />} label={String(values.outfitName || (freeOutfit && outfitSt.extra ? 'Tự nhập' : 'Bộ đồ tự mô tả'))} wide>
            {(close) => (
              <>
                <MenuLabel>Nhập tự do</MenuLabel>
                <div className="px-2 pb-1">
                  <Textarea
                    className="min-h-16 text-sm"
                    value={freeOutfit ? (outfitSt.extra ?? '') : ''}
                    onChange={(e) => setValues(applyBuilder(cfg.builders, 'outfit', { ...values, outfitName: '' }, { extra: e.target.value }))}
                    placeholder={
                      freeOutfit
                        ? 'Tiếng Anh, vd: white hanfu, gold embroidery, red sash'
                        : 'Gõ để thay bộ đang chọn. Tiếng Anh, vd: white hanfu, gold embroidery'
                    }
                    aria-label="Mô tả bộ đồ tự do"
                  />
                </div>
                {char && char.outfits.length > 0 && <MenuLabel>Tủ đồ của {char.name}</MenuLabel>}
                {char?.outfits.map((o) => (
                  <Option
                    key={o.name}
                    on={values.outfitName === o.name}
                    onClick={() => (wear(o.name, o.level, stateFromRecord(cfg.builders.outfit, o.attrs, o.prompt)), close())}
                  >
                    {o.thumb ? <img src={thumbUrl(o.thumb)} alt="" className="size-7 rounded object-cover object-top" /> : <Shirt className="size-7 p-1.5" />}
                    <span className="truncate">{o.name}</span>
                  </Option>
                ))}
                {catalog.length > 0 && <MenuLabel>Mẫu có sẵn</MenuLabel>}
                {catalog.map((it) => (
                  <Option key={it.name} on={values.outfitName === it.name} onClick={() => (wear(it.name, it.level, catalogState(it)), close())}>
                    {it.name}
                  </Option>
                ))}
                <div className="mt-1 border-t pt-1">
                  <Option onClick={() => (close(), showTile('outfit'))}>Tự thiết kế chi tiết…</Option>
                </div>
              </>
            )}
          </Chip>
        )}

        <Chip title="Độ hở" icon={<Flame />} label={levelLabel(cfg, values)} wide>
          {() => (
            <div className="p-2">
              <LevelPicker cfg={cfg} values={values} setValues={setValues} editTier={editTier} />
            </div>
          )}
        </Chip>

        {size?.options && (
          <Chip title="Khung ảnh" icon={<Frame />} label={sizeLabel}>
            {(close) =>
              size.options!.map((o) => (
                <Option key={o.value} on={values.size === o.value} onClick={() => (set('size', o.value), close())}>
                  {o.label}
                </Option>
              ))
            }
          </Chip>
        )}

        {girls?.options && (
          <Chip title="Số người" icon={<UsersRound />} label={girls.options.find((o) => o.value === String(values.girls ?? girls.default))?.label ?? '1 cô'}>
            {(close) => (
              <>
                {girls.options!.map((o) => (
                  <Option key={o.value} on={String(values.girls ?? girls.default) === o.value} onClick={() => (set('girls', o.value), close())}>
                    {o.label}
                  </Option>
                ))}
                <p className="text-muted-foreground max-w-56 px-2 pt-1 text-xs">{girls.hint}</p>
              </>
            )}
          </Chip>
        )}

        {models.length > 0 && (
          <Chip title="Model" icon={<Cpu />} label={shortModel(String(values.model || ''))}>
            {(close) => (
              <>
                {models.map((m) => (
                  <Option key={m.name} on={values.model === m.name} onClick={() => (set('model', m.name), close())}>
                    <span className="truncate" title={m.name}>
                      {m.name.replace(/\.safetensors$/, '')}
                    </span>
                  </Option>
                ))}
                <div className="mt-1 border-t pt-1">
                  <Option onClick={() => (close(), showTile('model'))}>LoRA, sampler…</Option>
                </div>
              </>
            )}
          </Chip>
        )}

        <Chip title="Seed" icon={<Dices />} label={`Seed ${String(values.seed)}${locked ? ` · khoá ${String(values.variation)}` : ''}`} wide>
          {() => (
            <div className="space-y-3 p-2">
              {char ? (
                <p className="text-muted-foreground text-xs">
                  Gương mặt theo {char.name} (seed {String(values.seed)}). Đổi gương mặt ở trang Nhân vật.
                </p>
              ) : (
                seedField && <FieldRenderer cfg={cfg} field={seedField} value={Number(values.seed)} onChange={(v) => set('seed', v)} />
              )}
              {variation && (
                <FieldRenderer
                  cfg={cfg}
                  field={variation}
                  value={Number(values.variation)}
                  onChange={(v) => set('variation', v)}
                  seedLocked={locked}
                  onSeedLock={setLocked}
                />
              )}
            </div>
          )}
        </Chip>

        <Chip title="Chất lượng" icon={<Gauge />} label={mode?.label ?? 'Tuỳ chỉnh'}>
          {(close) =>
            cfg.modes.map((m) => (
              <Option
                key={m.id}
                on={mode?.id === m.id}
                hint={m.hint}
                onClick={() => (
                  setValues({
                    ...values,
                    ...Object.fromEntries(Object.entries(m.toggles).map(([t, on]) => [`toggle.${t}`, on])),
                  }),
                  close()
                )}
              >
                {m.label}
              </Option>
            ))
          }
        </Chip>

        <Chip title="Số ảnh" icon={<Images />} label={`${count} ảnh`}>
          {(close) => (
            <>
              {COUNTS.map((n) => (
                <Option key={n} on={count === n} onClick={() => (setCount(n), close())}>
                  {n} ảnh
                </Option>
              ))}
              <p className="text-muted-foreground px-2 pt-1 text-xs">Mỗi ảnh một bố cục mới, cùng gương mặt.</p>
            </>
          )}
        </Chip>

        <WebPromptButton onImport={onImport} />
        <KeywordsButton
          cfg={cfg}
          onUse={(t) => {
            const prev = values
            setScene(dedupeTags([sceneText, t].filter(Boolean).join(', ')))
            toast.success('Đã thêm tag vào mô tả cảnh', { action: { label: 'Hoàn tác', onClick: () => setValues(prev) } })
          }}
        />
        <Button
          variant="outline"
          className="h-8 gap-1.5"
          disabled={!cfg.adult_themes?.length && !cfg.adult_parts?.place.length}
          title="Bốc một chủ đề trong từ điển 18+ (chủ đề cố định hoặc tự ghép): tag của nó vào mô tả cảnh, thay bộ đồ / địa điểm / tư thế nếu chủ đề tự mô tả, tắt tag độ hở. Bấm lại để bốc chủ đề khác"
          onClick={() => {
            // half the time a fixed theme, half a Tự ghép one (when the dictionary has pieces)
            const all = cfg.adult_themes ?? []
            const others = all.filter((t) => t.tags !== values.theme_tags)
            const pool = others.length ? others : all
            const mixed = cfg.adult_parts && (!pool.length || Math.random() < 0.5) ? composeTheme(cfg.adult_parts) : undefined
            const theme = mixed ?? pool[Math.floor(Math.random() * pool.length)]
            if (!theme) return
            const prev = values
            setValues(withTheme(cfg, values, theme))
            toast.success(`Chủ đề: ${theme.label}`, { action: { label: 'Hoàn tác', onClick: () => setValues(prev) } })
          }}
        >
          <Dices /> Chủ đề 18+ ngẫu nhiên
        </Button>
        <Button
          variant="outline"
          className="h-8 gap-1.5"
          disabled={writing || !sceneText.trim()}
          title="Gõ mô tả cảnh bằng tiếng Việt vào ô trên rồi bấm: AI trên máy (Qwen3 4B) viết lại thành tag tiếng Anh. Tag tiếng Anh có sẵn được giữ"
          onClick={() => {
            const prev = values
            setWriting(true)
            writeTags(sceneText)
              .then((t) => (setScene(t), toast.success('Đã viết tag từ mô tả', { action: { label: 'Hoàn tác', onClick: () => setValues(prev) } })))
              .catch((e: Error) => toast.error(e.message))
              .finally(() => setWriting(false))
          }}
        >
          {writing ? <LoaderCircle className="animate-spin" /> : <Languages />} Viết tag từ tiếng Việt
        </Button>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {clash.length > 0 && (
            <span className="max-w-72 truncate text-xs text-amber-300" title={`Đi chung dễ ra ảnh vô lý:\n${clash.join('\n')}`}>
              Mâu thuẫn: {clash.join(' · ')}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            title="Làm mới: xoá prompt nhân vật, bộ đồ, cảnh; tắt tag độ hở; negative về mặc định. Giữ model, seed, khung ảnh"
            aria-label="Làm mới prompt"
            onClick={() => {
              const prev = values
              setValues(blankForm(cfg, values))
              toast.success('Đã làm mới prompt', { action: { label: 'Hoàn tác', onClick: () => setValues(prev) } })
            }}
          >
            <RotateCcw />
          </Button>
          <RunButton label={runLabel} icon={<Sparkles />} onClick={() => (askFirst ? setReview(true) : generate())} />
        </div>
      </Composer>

      {clashAsk.dialog}
      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.repeat) (e.preventDefault(), run())
          }}
        >
          <DialogTitle>Prompt sẽ gửi đi</DialogTitle>
          <DialogDescription>
            {count > 1 ? `${count} ảnh, mỗi ảnh một bố cục, cùng prompt.` : 'Sửa ở đây là sửa luôn form.'}
            {randomOutfit && ' Bộ đồ ngẫu nhiên: mỗi ảnh một bộ khác, phần trang phục dưới đây chỉ là ví dụ (trừ khi sửa tay).'}
            {!!values.diverse && ' Bán ngẫu nhiên: góc máy, tư thế, ánh sáng, biểu cảm bốc lại cho từng ảnh, prompt dưới đây chỉ là ví dụ.'}
          </DialogDescription>
          <PromptPanel values={values} setValues={setValues} graphOf={graphOf} />
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <AskFirst on={askFirst} set={setAskFirst} />
            <Button variant="ghost" className="ml-auto" onClick={() => setReview(false)}>
              Huỷ
            </Button>
            <Button className="gap-2 font-semibold" onClick={run}>
              <Sparkles /> {runLabel}
              <span className="kbd hidden sm:inline">{/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} ↵</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="mt-4">
        <MoreOptions
          cfg={cfg}
          values={values}
          setValues={setValues}
          sceneB={sceneB}
          hasChar={!!char}
          sceneFile={sceneFile}
          onSweep={generate}
          tile={tile}
          setTile={setTile}
          graphOf={graphOf}
          askFirst={askFirst}
          setAskFirst={setAskFirst}
        />
      </div>
    </>
  )
}

/** Everything that is not needed every time. */
function MoreOptions({
  cfg,
  values,
  setValues,
  sceneB,
  hasChar,
  sceneFile,
  onSweep,
  tile,
  setTile,
  graphOf,
  askFirst,
  setAskFirst,
}: {
  cfg: AppConfig
  values: Values
  setValues: (v: Values) => void
  sceneB?: string
  hasChar: boolean
  sceneFile?: string
  onSweep: (levels: number[]) => void
  tile: string | null
  setTile: (t: string | null) => void
  graphOf: (v: Values) => Graph
  askFirst: boolean
  setAskFirst: (on: boolean) => void
}) {
  const fold = (id: string) => ({
    id: `tile-${id}`,
    open: tile === id,
    onToggle: () => setTile(tile === id ? null : id),
    modal: true,
  })
  const set = (id: string, v: string | number | boolean) => setValues({ ...values, [id]: v })

  // ---- saved scenes
  const [scenes, setScenes] = useState<Scene[]>([])
  const [sceneName, setSceneName] = useState('')
  useEffect(() => {
    loadScenes()
      .then(setScenes)
      .catch((e) => toast.error((e as Error).message))
  }, [])
  const storeScenes = (next: Scene[], msg: string) =>
    saveScenes(next)
      .then(() => (setScenes(next), toast.success(msg)))
      .catch((e) => toast.error((e as Error).message))
  const saveScene = async () => {
    const nm = sceneName.trim()
    const old = scenes.find((x) => x.name === nm)
    try {
      // a copy in input/xianxia/: the sample image itself may be deleted from the library later
      const thumb = sceneFile ? await uploadToInput(sceneFile, `thumb_${sceneFile}`) : old?.thumb
      const sc: Scene = {
        name: nm,
        prompt: String(values.scene),
        attrs: sceneB ? builderState(cfg.builders, sceneB, values) : undefined,
        thumb,
      }
      storeScenes(old ? scenes.map((x) => (x.name === nm ? sc : x)) : [...scenes, sc], old ? `Đã cập nhật cảnh "${nm}"` : `Đã lưu cảnh "${nm}"`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const loadScene = (sc: Scene) => {
    setValues(sceneB ? applyBuilder(cfg.builders, sceneB, values, stateFromRecord(cfg.builders[sceneB], sc.attrs, sc.prompt)) : { ...values, scene: sc.prompt })
    setSceneName(sc.name)
  }
  const currentScene = scenes.find((x) => x.prompt === values.scene)

  // ---- presets (whole form snapshots)
  const [presets, setPresets] = useState<Record<string, Values>>({})
  const [presetName, setPresetName] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    loadPresets()
      .then(async (p) => {
        const legacy = JSON.parse(localStorage.getItem(LEGACY_PRESET_KEY) ?? '{}')
        if (Object.keys(legacy).length) {
          p = { ...legacy, ...p }
          await savePresets(p)
          localStorage.removeItem(LEGACY_PRESET_KEY)
        }
        setPresets(p)
      })
      .catch((e) => toast.error((e as Error).message))
  }, [])
  const updatePresets = (p: Record<string, Values>) => {
    setPresets(p)
    savePresets(p).catch((e) => toast.error((e as Error).message))
  }
  const exportPresets = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(presets, null, 2)], {
        type: 'application/json',
      }),
    )
    a.download = 'xianxia-presets.json'
    a.click()
  }
  const importPresets = async (file: File) => {
    try {
      updatePresets({ ...presets, ...JSON.parse(await file.text()) })
      toast.success('Đã nhập preset')
    } catch {
      toast.error('File preset không hợp lệ')
    }
  }

  const [sweep, setSweep] = useState('10, 50, 100, 150')
  const levels = sweep
    .split(/[,\s]+/)
    .map(Number)
    .filter((n) => n >= 1)
  const advanced = cfg.fields.filter((f) => f.group === 'advanced')

  const on = cfg.toggles.filter((t) => !t.hidden && toggleOn(t, values)).map((t) => t.label.replace(/\s*\(.*\)$/, ''))
  const loras = lorasOf(values).length
  const outfitSummary = [String(values.outfitName || ''), pickedLabels(cfg, 'outfit', values)].filter(Boolean).join(' · ')

  const sceneSummary = sceneB ? pickedLabels(cfg, sceneB, values, false) : ''
  const charSummary = pickedLabels(cfg, 'character', values)
  const modelSummary = [String(values.model || '').replace(/\.safetensors$/, ''), loras ? `${loras} LoRA` : ''].filter(Boolean).join(' · ')
  const presetCount = Object.keys(presets).length

  return (
    <TileGrid>
      {sceneB && (
        <Tile {...fold('scene')} icon={<Clapperboard />} title="Gợi ý cảnh" summary={sceneSummary} active={!!sceneSummary}>
          <p className="text-muted-foreground text-xs">Chọn thêm nếu muốn; được ghép cùng mô tả ở khung trên.</p>
          <BuilderPanel cfg={cfg} b={sceneB} values={values} setValues={setValues} noExtra />
        </Tile>
      )}

      <Tile {...fold('outfit')} icon={<Shirt />} title="Thiết kế bộ đồ" summary={outfitSummary} active={!!outfitSummary}>
        <BuilderPanel cfg={cfg} b="outfit" values={values} setValues={setValues} extraPlaceholder="vd: butterfly hairpin, gradient skirt" />
      </Tile>

      {!hasChar && (
        <Tile {...fold('character')} icon={<UserRound />} title="Mô tả nhân vật" summary={charSummary} active={!!charSummary}>
          <BuilderPanel cfg={cfg} b="character" values={values} setValues={setValues} extraPlaceholder="vd: beauty mark under eye, lotus hair ornament" />
        </Tile>
      )}

      <Tile {...fold('post')} icon={<SlidersHorizontal />} title="Hậu kỳ & thông số" summary={on.join(' · ') || 'Tắt hết'}>
        {cfg.toggles
          .filter((t) => !t.hidden)
          .map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor={`toggle.${t.id}`}>{t.label}</Label>
                {t.hint && <p className="text-muted-foreground text-xs">{t.hint}</p>}
              </div>
              <Switch
                id={`toggle.${t.id}`}
                checked={toggleOn(t, values)}
                disabled={!!t.requires && !values[t.requires]}
                onCheckedChange={(on) => set(`toggle.${t.id}`, on)}
              />
            </div>
          ))}
        {advanced.map((f) => (
          <FieldRenderer key={f.id} cfg={cfg} field={f} value={values[f.id] as string | number} onChange={(v) => set(f.id, v)} />
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setValues({
              ...values,
              ...Object.fromEntries(advanced.map((f) => [f.id, f.default])),
            })
          }
        >
          Khôi phục mặc định
        </Button>
      </Tile>

      <Tile
        {...fold('prompt')}
        icon={<ScrollText />}
        title="Prompt tổng"
        summary={handWritten(values) ? 'Đang sửa tay' : 'Xem & sửa prompt gửi đi'}
        active={handWritten(values)}
      >
        <PromptPanel values={values} setValues={setValues} graphOf={graphOf} />
        <AskFirst on={askFirst} set={setAskFirst} />
      </Tile>

      {cfg.fields.some((f) => f.group === 'model') && (
        <Tile {...fold('model')} icon={<Cpu />} title="Model & LoRA" summary={modelSummary} active={loras > 0}>
          <ModelPanel cfg={cfg} values={values} setValues={setValues} />
        </Tile>
      )}

      <Tile
        {...fold('saved')}
        icon={<Bookmark />}
        title="Cảnh đã lưu"
        summary={currentScene?.name ?? (scenes.length ? `${scenes.length} cảnh` : 'Chưa có')}
        active={!!currentScene}
      >
        {scenes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {scenes.map((sc) => (
              <span
                key={sc.name}
                className={`inline-flex items-center rounded-full border text-sm ${currentScene?.name === sc.name ? 'border-primary bg-primary/10' : 'hover:border-foreground/30'}`}
              >
                <button
                  className="flex items-center gap-1.5 rounded-full py-1 pl-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title={sc.prompt}
                  onClick={() => loadScene(sc)}
                >
                  {sc.thumb ? (
                    <img src={thumbUrl(sc.thumb)} alt="" className="-ml-2 size-6 rounded-full object-cover" />
                  ) : (
                    <ImageIcon className="size-3.5 opacity-70" />
                  )}{' '}
                  {sc.name}
                </button>
                <button
                  onClick={() =>
                    confirm(`Xoá cảnh "${sc.name}"?`) &&
                    storeScenes(
                      scenes.filter((x) => x.name !== sc.name),
                      `Đã xoá "${sc.name}"`,
                    )
                  }
                  aria-label={`Xoá cảnh ${sc.name}`}
                  className="text-muted-foreground hover:text-destructive rounded-full p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input value={sceneName} onChange={(e) => setSceneName(e.target.value)} placeholder="Tên cảnh, vd: Lầu trăng tím" aria-label="Tên cảnh" />
          <Button variant="secondary" disabled={!sceneName.trim()} onClick={saveScene} title="Lưu cảnh đang mô tả (kèm ảnh mẫu mới nhất)">
            <Save /> Lưu
          </Button>
        </div>
      </Tile>

      <Tile {...fold('sweep')} icon={<Layers />} title="Quét độ hở" summary="Một ảnh mỗi mức, cùng bố cục">
        <div className="flex gap-2">
          <Input value={sweep} onChange={(e) => setSweep(e.target.value)} placeholder="10, 50, 100, 150" aria-label="Các mức độ hở" />
          <Button variant="secondary" disabled={!levels.length} onClick={() => onSweep(levels)} title="Một ảnh cho mỗi mức, cùng bố cục">
            Tạo {levels.length} ảnh
          </Button>
        </div>
      </Tile>

      <Tile {...fold('preset')} icon={<Save />} title="Preset" summary={presetCount ? `${presetCount} preset` : 'Chưa có'}>
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(presets).map((n) => (
            <Button
              key={n}
              variant="outline"
              size="sm"
              onClick={() => (setValues({ ...values, ...presets[n] }), setPresetName(n), toast.success(`Đã nạp preset "${n}"`))}
            >
              {n}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Tên preset" aria-label="Tên preset" />
          <Button
            variant="outline"
            size="icon"
            title="Lưu thiết lập hiện tại thành preset"
            aria-label="Lưu preset"
            disabled={!presetName.trim()}
            onClick={() => (updatePresets({ ...presets, [presetName.trim()]: values }), toast.success(`Đã lưu "${presetName.trim()}"`))}
          >
            <Save />
          </Button>
          <Button
            variant="outline"
            size="icon"
            title="Xoá preset có tên này"
            aria-label="Xoá preset"
            disabled={!(presetName.trim() in presets)}
            onClick={() => {
              const { [presetName.trim()]: _, ...rest } = presets
              updatePresets(rest)
            }}
          >
            <Trash2 />
          </Button>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={exportPresets} disabled={!Object.keys(presets).length}>
            <Download /> Xuất
          </Button>
          <Button variant="ghost" size="sm" onClick={() => importRef.current?.click()}>
            <Upload /> Nhập
          </Button>
          <input ref={importRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importPresets(e.target.files[0])} />
        </div>
      </Tile>
    </TileGrid>
  )
}

function AskFirst({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs">
      <input type="checkbox" className="accent-primary size-4" checked={on} onChange={(e) => set(e.target.checked)} />
      Luôn xem prompt trước khi tạo
    </label>
  )
}
