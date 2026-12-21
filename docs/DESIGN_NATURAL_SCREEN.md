# Design: "Mô tả tự nhiên" (natural description) screen

Status: **retired** (2026-12-21): phase 1 skeleton built (Turbo and Anima engines), but Anima ran ~16 s/step at 832×1216
on the M1 Pro (bf16, DiT), too slow to use; model files deleted. Its menu slot is now **Tạo bằng AI** (create with AI,
`components/AiPage.tsx`): a local MLX LLM writes the SDXL prompt from a Vietnamese description. The Z-Image / Anima graph
code (`buildNatural`, app.json `natural` / `anima`) is left in place, unused; old images' Dùng lại loads their sentence
into Tạo bằng AI. Original design below.

A second image screen next to Tạo ảnh (create image) that runs Z-Image-Turbo from a
plain-sentence description instead of SDXL tags.

## Why a separate screen

Everything on Tạo ảnh is built for SDXL: one checkpoint file, danbooru tags, weights `(tag:1.2)`, the reveal scale made of
weights, a negative prompt that does real work, SDXL LoRAs and the Hyper-SDXL speed LoRA. Z-Image-Turbo shares none of it:

| | Tạo ảnh (SDXL) | Mô tả tự nhiên (Z-Image-Turbo) |
|---|---|---|
| Model files | 1 checkpoint | 3 files: `z_image_turbo_bf16` (diffusion_models), `qwen_3_4b` (text_encoders), `ae` (vae) |
| Prompt | tags, weights | sentences; weights do little |
| Negative | locked block, minor block, defaults | none: `ConditioningZeroOut` at CFG 1 |
| Sampling | 30 steps, CFG 5 (or Hyper 8 steps) | 8 steps, CFG 1, `res_multistep` / `simple`, `ModelSamplingAuraFlow` shift 3 |
| Latent | `EmptyLatentImage` | `EmptySD3LatentImage` |

Folding this into the SDXL graph would add a toggle to every SDXL node. A second, small graph is simpler and keeps the
SDXL screen untouched.

## Phase 0: spike (before any code)

Run ComfyUI's own template `blueprints/Text to Image (Z-Image-Turbo).json` in the ComfyUI tab (only when :8188 has
no other session's jobs queued). Measure on the M1 Pro:

- seconds per 1024×1024 image, cold (models loading) and warm;
- memory with SDXL also loaded; time to switch back to Tạo ảnh (ComfyUI unloads one family to load the other);
- the look against the target (cinematic 2.5D CG, fair-rosy or natural Asian skin, no oily skin);
- Vietnamese prompts: Qwen3-4B is the text encoder, so test whether Vietnamese sentences work or English is needed;
- safety: what the model draws from borderline adult prompts with no negative at all.

FP8 files do not run on Apple Silicon (Metal has no `float8_e4m3fn`): use bf16, or GGUF through ComfyUI-GGUF if bf16
is too heavy. **Go / no-go here.** If Turbo cannot be made safe without a negative, see "Turbo or Base" below.

## Phase 1: the screen

### UI (Vietnamese labels, modern neutral style like the rest of the app)

- Nav entry **Mô tả tự nhiên** under Tạo ảnh.
- One large textarea: "Mô tả bức ảnh bằng câu văn" (describe the image in sentences), e.g. *A young woman in a flowing
  white hanfu stands on a misty cliff at dawn, wind lifting her long black hair, soft golden light*.
- Chips like Tạo ảnh: Khung ảnh (size), Số ảnh (count), Seed with lock, Chất lượng (steps 8 / 12).
- Model panel: the three file pickers, each listing only files of the right family.
- No reveal slider, no outfit / scene builders, no LoRA in phase 1.
- Run button, results in the same grid; images land in Thư viện (library) like every other job.

### Config

- `app.json` gets a `natural` section: `{ workflow, fields, stages }`. The graph is ComfyUI's template in API form:
  CLIPLoader (`lumina2`) → CLIPTextEncode → ConditioningZeroOut (negative), UNETLoader → ModelSamplingAuraFlow →
  KSampler, VAELoader, EmptySD3LatentImage, VAEDecode, SaveImage (`filename_prefix: xianxia_app`).
- Shipping it inside `app.json` needs no server restart and no new route.

### Code

- `lib/natural.ts`: `buildNaturalPrompt(cfg, values)` fills `natural.workflow` from `natural.fields` the same way
  `buildPrompt` fills fields, then **ends with `guardGraph`** like every job. `architecture.test.ts` /
  `toggles.test.ts` get a case for this job kind.
- Params saved with each image carry `step: 'natural'`, so Dùng lại (reuse) in the library opens this screen with
  the same sentence, seed and size, and the library can filter by it.
- `__init__.py`: `_arch` learns `zimage` (Z-Image keys such as `noise_refiner.*` / `context_refiner.*`; check
  against the real file) and `qwen3` text encoders; `FOLDERS` adds `diffusion_models` and `text_encoders`. This
  needs a ComfyUI restart, only when `/queue` is empty.
- Phóng to (upscale) and Biến thể (variation) already work on any image (they run the SDXL graph on it), so Z-Image
  results can go there unchanged.

### Content safety

Half of today's guard is the negative block; at CFG 1 it does nothing. On this screen:

1. `guardGraph` still strips minor words from the positive text (whole-word regexes work on sentences too).
2. A locked positive sentence is always appended, e.g. *"The woman is an adult in her mid-twenties."*, in
   `natural.locked` (like `negative_locked`), so no form value can drop it.
3. The whole sentence is checked with the minor-word list before queueing; a hit blocks the job with a message
   instead of silently editing the sentence.
4. The disclaimer and the minor-word file stay the single source (`config/minor_words.json`).

### Turbo or Base

`blueprints/Text to Image (Z-Image-Base).json` is the non-distilled model: real CFG and a working negative, but
many more steps. If phase 0 shows Turbo drifts unsafely without a negative, ship Base on this screen (slower,
negative block restored) or offer both with Base as the default.

## Reference workflow (added to phase 1)

Settings taken from a community Z-Image-Turbo text-to-image workflow (Civitai model 2199345, "t2i V2", 2026-01-19); its
sample prompts were not used. Kept: euler / simple, 8 steps, CFG 1, shift 3; **Hires ×1.2** (latent bislerp ×1.2, then
8 steps at denoise 0.65, which its notes call the floor before blur) and **Sửa mặt** (FaceDetailer, guide 512, 2 steps,
denoise 0.5, crop factor 4, feather 7), both toggles in `natural.toggles`, on by default. Changed: the face detector is
the app's `face_yolov8m.pt` instead of `face_yolov9c.pt`, and the face fix reads the main sentence instead of a second
prompt. Left out: its LoRA (via LoRA Manager), 4x-UltraSharp (Phóng to covers upscaling), and its helper nodes (rgthree,
Easy-Use GPU cleanup, sound).

## Second engine: Anima (added to phase 1)

A **Bộ máy** (engine) choice on the screen: Z-Image Turbo (`natural` in `app.json`) or Anima (`anima`, same shape plus
`negative`). Anima (CircleStone Labs, ~2B, Cosmos-Predict2 DiT with a Qwen3 0.6B text encoder) is natively supported by
this ComfyUI; settings follow its blueprint `Text to Image (Anima).json`: `qwen_3_06b_base` (CLIPLoader type
`stable_diffusion`), `qwen_image_vae`, 30 steps, CFG 4, `er_sde` / `simple`, no `ModelSamplingAuraFlow` (the model's own
shift is 3). Unlike Turbo it has a **real negative**: a Negative field (blueprint default) plus `negative_locked` and,
through `guardGraph`, the minor block. Hires is off by default (15 steps at denoise 0.5 on top of 30); face fix runs
10 steps at denoise 0.4. Each engine keeps its own form (`Ui.natural`, `Ui.anima`); only the description carries over
when switching. Jobs carry `engine`, so Dùng lại reopens the right one. `_arch` labels Anima models (`llm_adapter.`)
and LoRAs (Cosmos `mlp.layer1` / adaLN names) as `anima`.

## Phase 2 (after phase 1 is used for a while)

- **Character:** a "Nhân vật" chip that inserts a saved character's description as a sentence prefix. Seeds do not
  carry over between model families, so the face will differ from the SDXL character; say so in the chip.
- **Reveal:** tiers as phrases (no weights), e.g. "modest silk robe" → "robe slipping off one shoulder"; a test like
  `reveal.test.ts` keeps them free of minor words.
- **FaceDetailer:** Impact's FaceDetailer takes any model; test it with the Z-Image model at 8 steps, CFG 1.
- **Vietnamese input:** if phase 0 shows Z-Image needs English, translate with the local text model from
  [PLAN_PROMPT_LLM.md](PLAN_PROMPT_LLM.md) (Qwen 3.5 4B), keeping the English text in the image params.

## Open questions for the user

1. Turbo only, Base only, or both?
2. Does this screen need the reveal slider, or is it for scenes and portraits only?
3. Vietnamese input in phase 1, or English first?

## Estimate

Phase 0: ~1 hour. Phase 1: ~1–2 days including tests and the library wiring. Phase 2: per item, ~half a day each.
