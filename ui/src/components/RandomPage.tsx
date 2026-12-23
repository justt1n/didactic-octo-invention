import { BookOpen, Dices, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LevelPicker, Pills, PromptBox, RunButton } from '@/components/Controls'
import { ok, shortModel, useFiles } from '@/components/ModelPanel'
import { ThemesDialog, type ThemesProps } from '@/components/ThemesEditor'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Character } from '@/lib/comfy'
import type { AppConfig, Values } from '@/lib/graph'
import { ANY_GIRLS, ANY_MIX, ANY_MODEL, ANY_THEME } from '@/lib/random'

const ANY = '__random__'
const OFF = '__off__'

const COUNTS = [1, 4, 8, 16]

type Props = {
  cfg: AppConfig
  /** the 18+ dictionary, opened from the Chủ đề 18+ row */
  themesEdit: ThemesProps
  /** save a reveal tier's tags from the level picker */
  editTier?: (i: number, tags: string) => Promise<void>
  chars: Character[]
  /** level + reveal_gain + girls + extra prompt + count + char (saved character name, '' = random) + mode + size + model ('' = app default), remembered between visits */
  values: Values
  setValues: (v: Values) => void
  onGenerate: (count: number) => void
  /** rough time one image takes in the picked mode, for the batch estimate (0: unknown) */
  secondsPerImage: number
  /** favourite drafts in the grid not finished yet */
  favDrafts: number
  onFinishFavorites: () => void
  /** tags every random image's prompt already holds (template, reveal, the saved character) */
  settled: Set<string>
}

/** Everything random (character, outfit, place, action, gaze, framing); the user sets the reveal level and optional extra prompt. */
export function RandomPage({ cfg, themesEdit, editTier, chars, values, setValues, onGenerate, secondsPerImage, favDrafts, onFinishFavorites, settled }: Props) {
  const count = Number(values.count ?? 4)
  const mode = String(values.mode ?? 'fast')
  // a character deleted since it was picked falls back to random
  const girls = cfg.fields.find((f) => f.id === 'girls')
  const size = cfg.fields.find((f) => f.id === 'size')
  const model = cfg.fields.find((f) => f.id === 'model')
  const char = chars.some((c) => c.name === values.char) ? String(values.char) : ANY
  const models = (useFiles('checkpoints') ?? []).filter((m) => ok(m))
  const themes = cfg.adult_themes ?? []
  const mixable = !!cfg.adult_parts?.place.length
  const theme = values.theme === ANY_THEME || (values.theme === ANY_MIX && mixable) || themes.some((t) => t.id === values.theme) ? String(values.theme) : OFF
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">
        Nhân vật (hoặc một nhân vật đã lưu), trang phục, bối cảnh, hành động, ánh mắt, góc máy và khổ ảnh (trừ khi chọn sẵn) đều bốc ngẫu nhiên. Bạn chỉ chỉnh
        độ gợi cảm và (tuỳ chọn) thêm prompt bổ sung. Ảnh vẫn được lưu vào Thư viện (lọc "Ngẫu nhiên"). Nên tạo ở chế độ Nháp, đánh dấu yêu thích ảnh ưng rồi
        hoàn thiện riêng chúng. Bấm "Dùng lại" để mang một ảnh sang Tạo ảnh chỉnh tiếp.
      </p>
      <div className="space-y-2">
        <Label htmlFor="random-char">Nhân vật</Label>
        <Select value={char} onValueChange={(v) => setValues({ ...values, char: v === ANY ? '' : v })}>
          <SelectTrigger id="random-char" className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Ngẫu nhiên</SelectItem>
            {chars.map((c) => (
              <SelectItem key={c.name} value={c.name}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {char !== ANY && <p className="text-muted-foreground text-xs">Giữ gương mặt và mô tả của {char}; trang phục, bối cảnh, hành động vẫn ngẫu nhiên.</p>}
      </div>
      {girls?.options && (
        <Pills
          label="Số người"
          options={[
            ...girls.options.map((o) => ({ value: o.value, label: o.label })),
            {
              value: ANY_GIRLS,
              label: 'Ngẫu nhiên',
              title: 'Mỗi ảnh bốc 1, 2 hoặc 3 cô',
            },
          ]}
          value={String(values.girls ?? girls.default)}
          onChange={(g) => setValues({ ...values, girls: g })}
        />
      )}
      {size?.options && (
        <Pills
          label="Khung ảnh"
          options={[
            { value: ANY, label: 'Ngẫu nhiên', title: 'Mỗi ảnh bốc một khung (không bốc khung dọc cho 2–3 cô)' },
            ...size.options.map((o) => ({ value: o.value, label: o.label.split(' ')[0], title: o.label })),
          ]}
          value={size.options.some((o) => o.value === values.size) ? String(values.size) : ANY}
          onChange={(s) => setValues({ ...values, size: s === ANY ? '' : s })}
        />
      )}
      {model && models.length > 0 && (
        <Pills
          label="Model"
          options={[
            { value: '', label: `Mặc định (${shortModel(String(model.default))})`, title: String(model.default) },
            ...models.map((m) => ({ value: m.name, label: shortModel(m.name), title: m.name })),
            ...(models.length > 1 ? [{ value: ANY_MODEL, label: 'Ngẫu nhiên', title: 'Mỗi ảnh bốc một model' }] : []),
          ]}
          value={values.model === ANY_MODEL || models.some((m) => m.name === values.model) ? String(values.model) : ''}
          onChange={(m) => setValues({ ...values, model: m })}
        />
      )}
      {themes.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="random-theme">Chủ đề 18+</Label>
          <div className="flex items-center gap-2">
            <Select value={theme} onValueChange={(t) => setValues({ ...values, theme: t === OFF ? '' : t })}>
              <SelectTrigger id="random-theme" className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={OFF}>Tắt</SelectItem>
                {mixable && <SelectItem value={ANY_MIX}>Tự ghép (mỗi ảnh một tổ hợp mới)</SelectItem>}
                <SelectItem value={ANY_THEME}>Ngẫu nhiên trong {themes.length} chủ đề cố định</SelectItem>
                {themes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ThemesDialog cfg={cfg} {...themesEdit}>
              <Button variant="ghost" size="sm">
                <BookOpen /> Từ điển ({themes.length})
              </Button>
            </ThemesDialog>
          </div>
          {theme !== OFF && (
            <p className="text-muted-foreground text-xs">
              Chủ đề tự đặt độ hở, nên thanh độ gợi cảm bên dưới không áp dụng. Chủ đề thay luôn trang phục, địa điểm, tư thế nếu nó tự mô tả những phần đó; góc
              máy, ánh sáng, ánh mắt vẫn bốc ngẫu nhiên. Bấm Từ điển để xem, sửa hoặc thêm chủ đề.
            </p>
          )}
        </div>
      )}
      <LevelPicker cfg={cfg} values={values} setValues={setValues} editTier={editTier} />
      <div className="space-y-2">
        <Label htmlFor="random-extra">Prompt bổ sung</Label>
        <PromptBox
          id="random-extra"
          value={String(values.extra ?? '')}
          onChange={(t) => setValues({ ...values, extra: t })}
          settled={settled}
          placeholder="Tuỳ chọn, tiếng Anh. Thêm vào mọi ảnh, vd: rain, red umbrella, holding a sword"
          text="dark:bg-input/30 border-input block w-full rounded-lg border px-2.5 py-2 text-base md:text-sm"
          box="placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 min-h-16 outline-none focus-visible:ring-3 [field-sizing:content]"
          note="pt-1"
          dupHint={char === ANY ? 'Cụm chất lượng, nét vẽ hoặc mức hở đã có.' : `${char}, cụm chất lượng hoặc mức hở đã có.`}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Pills
          label="Chế độ"
          options={cfg.modes.map((m) => ({
            value: m.id,
            label: m.label,
            title: m.hint,
          }))}
          value={mode}
          onChange={(m) => setValues({ ...values, mode: m })}
        />
        <Pills label="Số ảnh" options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={(n) => setValues({ ...values, count: n })} />
        {secondsPerImage > 0 && (
          <span className="text-muted-foreground text-sm tabular-nums">
            {count} ảnh ≈ {Math.max(1, Math.round((count * secondsPerImage) / 60))} phút
          </span>
        )}
        <span className="flex-1" />
        {favDrafts > 0 && (
          <Button variant="outline" onClick={onFinishFavorites} title="Hires + sửa mặt trên đúng ảnh nháp, không vẽ lại lượt chính">
            <Wand2 /> Hoàn thiện {favDrafts} ảnh yêu thích
          </Button>
        )}
        <RunButton label={`Tạo ${count} ảnh ngẫu nhiên`} icon={<Dices />} onClick={() => onGenerate(count)} />
      </div>
    </div>
  )
}
