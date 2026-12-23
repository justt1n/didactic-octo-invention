# Tiên Hiệp Studio architecture

The blocks between `<!-- gen:… -->` markers are generated from the code (`app.json`, `ui/src/lib/transform.ts`, routes in
`__init__.py`, tabs in `App.tsx`, userdata files in `comfy.ts`). Do not edit them by hand: run `pnpm arch` in `ui/`
(`pnpm build` runs it too). The test `ui/src/lib/architecture.test.ts` fails while this file is stale. Labels that come from
`app.json` (fields, toggles, progress stages) are the app's Vietnamese UI text.

## Overview

<!-- gen:overview -->
```mermaid
flowchart LR
  subgraph app["Tiên Hiệp Studio · this repo (standalone app)"]
    subgraph web["Web UI · ui/ (prebuilt in ui/dist, runs in the browser)"]
      tabs["Tabs<br/>studio · ai · random · characters · edit · upscale · vary · external · library · settings · comfy"]
      build["buildPrompt · lib/graph.ts<br/>form → API graph<br/>guardGraph filters blocked words"]
    end
    routes["Server plugin · __init__.py<br/>loaded by ComfyUI at start<br/>GET /xianxia<br/>GET /xianxia/<br/>GET /xianxia/app.json<br/>GET /xianxia/minor_words.json<br/>GET /xianxia/adult_themes.json<br/>POST /xianxia/reveal<br/>POST /xianxia/tags<br/>POST /xianxia/delete<br/>GET /xianxia/meta<br/>GET /xianxia/progress<br/>GET /xianxia/models"]
    appjson[("app.json<br/>34 fields · 8 toggles · 3 modes<br/>64 nodes · 24 catalog items")]
    minor[("config/minor_words.json<br/>blocked words (minors)")]
    scripts["scripts/<br/>setup.sh · run.sh · studio.zsh"]
  end
  subgraph engine["Image engine · ComfyUI in ./comfyui (installed by setup.sh, pinned)"]
    api["ComfyUI core API · :8188<br/>/prompt · /ws · /queue · /view<br/>/upload/image · /api/userdata"]
    run["Runs the graph<br/>core nodes + Impact-Pack + Subpack"]
    user[("user/default/<br/>xianxia_characters.json<br/>xianxia_defaults.json<br/>xianxia_external.json<br/>xianxia_favorites.json<br/>xianxia_history.json<br/>xianxia_local.json<br/>xianxia_presets.json<br/>xianxia_reveal.json<br/>xianxia_scenes.json<br/>xianxia_settings.json<br/>xianxia_tags.json<br/>xianxia_themes.json")]
    models[("models/<br/>SemiRealMMv5.safetensors<br/>bbox/face_yolov8m.pt<br/>Hyper-SDXL-8steps-CFG-lora.safetensors")]
    out[("output/<br/>xianxia_app*.png")]
  end
  remote["Other GPU (optional)<br/>pc/ · colab/"]
  scripts -- "installs, starts" --> api
  appjson --> routes
  minor --> routes
  routes -- "config, models, progress, delete" --> tabs
  tabs --> build
  build -- "API graph" --> api
  api -- "images, progress (ws)" --> tabs
  user <-- "/api/userdata" --> api
  api --> run
  models --> run
  run --> out
  build -. "same graph, other machine" .-> remote
```
<!-- /gen:overview -->

Tiên Hiệp Studio is a standalone app. This repo holds everything that is the app: the web UI (`ui/`), its configuration
(`app.json`, `config/`), a small server plugin (`__init__.py`) and the install / start scripts (`scripts/`). ComfyUI is its
image engine: a pinned dependency that `scripts/setup.sh` installs into `./comfyui` (gitignored) together with Impact-Pack,
Impact-Subpack, a Python venv and the public models. Users never touch ComfyUI directly; `scripts/run.sh` starts it.

How the two are joined at runtime: `setup.sh` links the repo into `comfyui/custom_nodes/xianxia_app`, so ComfyUI loads
`__init__.py` at start. That plugin adds the `/xianxia/*` routes, which serve the UI from the same origin as ComfyUI's API
(no CORS, one port). It adds no nodes. All graph building happens in the browser; ComfyUI only receives the finished API
graph and runs it.

For development on a machine that already runs ComfyUI, the repo can instead be cloned straight into that ComfyUI's
`custom_nodes/` folder; `scripts/env.sh` detects this and uses that ComfyUI and its venv as they are.

## Components

| Where | Role |
|---|---|
| `__init__.py` | `/xianxia/*` routes: the web page, `app.json` and `minor_words.json` (re-read on every request), model list with each file's model family (read from the safetensors header), job progress, deleting the app's images. On startup it deletes temporary uploads older than 7 days. |
| `app.json` | Shipped defaults: template graph (`workflow`), form fields, toggles, modes, `stages` (step names on the progress bar), builders + catalog of characters / outfits / scenes, reveal scale (`reveal`), locked negative. |
| `config/minor_words.json` | Blocked words (minors). The app does not run if the file is missing or broken. |
| `ui/src/lib/graph.ts` | `buildPrompt`: form values → API graph. Builders, defaults, merging edited config. |
| `ui/src/lib/transform.ts` | Graphs that start from an existing image (variation, upscale): adds nodes in code. |
| `ui/src/lib/reveal.ts` | Reveal scale (tiers, weights) and the blocked-word filter `guardGraph`. |
| `ui/src/lib/prompt.ts` | Reads back the real prompts of a graph (node values, duplicate tags removed). |
| `ui/src/lib/comfy.ts` | ComfyUI API calls: queue, websocket, upload, userdata. |
| `ui/src/components/` | Tabs and the Settings page. |
| `pc/`, `colab/` | Optional remote GPU; the app sends the same graph there. |
| `scripts/setup.sh`, `run.sh`, `env.sh` | Install (ComfyUI into `./comfyui` unless the repo sits in an existing ComfyUI's `custom_nodes/`, extensions and packages at pinned commits, public models) and start. `env.sh` holds the layout detection and the pins; `versions.test.ts` keeps the pins equal to `pc/setup.ps1` and the Colab notebook. |
| `scripts/studio.zsh` | The `studio status / free / stop / restart` command; starts through `run.sh`. |

## Three configuration layers

1. **Defaults:** `app.json` in the repo. Changed only by commits; the app never writes to it.
2. **User edits:** `ComfyUI/user/default/xianxia_*.json` through ComfyUI's userdata API (Settings page, library, history).
   Applied over the defaults at page load, so `git pull` never conflicts with user changes.
3. **Per image:** the form values.

## From form to graph: `buildPrompt`

1. Copy the template graph `app.json → workflow`.
2. Write each field's value into its target nodes (`targets`, as `node.input`).
3. Apply toggles: `set` / `remove` when on, `rewire` / `bypass` / `remove` when off (table below).
4. Hand-written prompts (`prompt_override`, `face_override`) replace the composed ones.
5. Source image: `toUpscale` or `toVariation` adds nodes in code.
6. `reveal`: tier, tags and weight of the reveal scale, locked negative.
7. `flattenPrompts`: composed positive prompts become plain text, duplicate tags removed.
8. `applyModels`: the checkpoint, VAE and LoRAs the user picked.
9. `guardGraph`: last step. Removes blocked words from every positive prompt and adds the block list to every negative,
   wherever the text came from.

Every way of queueing a job (generate, edit, variation, upscale, preview images, ComfyUI tab) goes through this function.

## Graph

Solid arrows: links in the graph. Dotted arrows: links a toggle adds when on / off. `model` / `clip` / `vae` links are not
drawn: they run from the checkpoint (node 1) and the turbo LoRA (40) to almost every sampler, encoder and decoder. A group
named after a toggle holds the nodes that exist only while that toggle is on.

<!-- gen:workflow -->
```mermaid
flowchart LR
  subgraph g0["Model & sampling"]
    n1["1 · CheckpointLoaderSimple<br/>field: Model"]
    n6["6 · EmptyLatentImage"]
    n7["7 · KSampler<br/>Tạo ảnh"]
    n10["10 · VAEDecode"]
    n13["13 · SaveImage"]
    n40["40 · LoraLoaderModelOnly"]
  end
  subgraph g1["Prompt"]
    n4["4 · CLIPTextEncode"]
    n5["5 · CLIPTextEncode<br/>field: Negative"]
    n20["20 · PrimitiveInt<br/>field: Độ gợi cảm"]
    n21["21 · ComfyMathExpression"]
    n22["22 · ComfyMathExpression"]
    n23["23 · ImpactStringSelector"]
    n25["25 · StringFormat"]
    n26["26 · PrimitiveStringMultiline<br/>field: Nhân vật · style · khuôn mặt"]
    n27["27 · StringFormat"]
    n28["28 · PrimitiveStringMultiline<br/>field: Bối cảnh"]
    n29["29 · PrimitiveStringMultiline<br/>field: Bộ đồ"]
    n30["30 · StringFormat"]
    n47["47 · PrimitiveFloat<br/>Độ mạnh trọng số độ hở"]
    n60["60 · ComfyMathExpression<br/>Trọng số độ hở lượt đầu (giới hạn)"]
    n61["61 · StringFormat"]
    n62["62 · StringFormat<br/>Prompt lượt đầu (bố cục)"]
    n63["63 · CLIPTextEncode<br/>Positive lượt đầu"]
    n64["64 · CLIPTextEncode<br/>Negative lượt đầu"]
    n67["67 · StringFormat<br/>Prompt đầy đủ (hires, sửa mặt)"]
    n120["120 · PrimitiveStringMultiline<br/>Số người (field girls)"]
    n130["130 · PrimitiveString<br/>Tag chất lượng (field quality)"]
    n131["131 · PrimitiveString<br/>Tag chất lượng ngắn, sửa mặt (field quality)"]
  end
  subgraph g2["toggle hires · Hires fix ×1.5"]
    n8["8 · LatentUpscaleBy<br/>field: Hires phóng to"]
    n9["9 · KSampler<br/>Hires fix"]
  end
  subgraph g3["toggle face · Sửa mặt (FaceDetailer)"]
    n11["11 · UltralyticsDetectorProvider"]
    n12["12 · FaceDetailer<br/>Sửa mặt"]
  end
  subgraph g4["toggle draft · Hoàn thiện từ ảnh nháp"]
    n31["31 · LoadImage<br/>field: Ảnh nháp"]
    n32["32 · VAEEncode"]
  end
  subgraph g5["toggle edit · Sửa vùng tô"]
    n80["80 · LoadImage<br/>field: Ảnh cần sửa"]
    n81["81 · GrowMask"]
    n82["82 · PrimitiveStringMultiline<br/>field: Mô tả vùng sửa"]
    n83["83 · StringFormat"]
    n84["84 · InpaintModelConditioning"]
    n85["85 · KSampler<br/>Sửa vùng tô"]
    n86["86 · ImageCompositeMasked<br/>field: Vị trí vùng cắt x, Vị trí vùng cắt y"]
    n87["87 · LoadImageMask<br/>field: Vùng tô"]
    n88["88 · LoadImage<br/>field: Ảnh gốc (để ghép lại)"]
    n89["89 · ImageScale<br/>field: Rộng khi vẽ, Cao khi vẽ"]
    n90["90 · MaskToImage"]
    n91["91 · ImageScale<br/>field: Rộng khi vẽ, Cao khi vẽ"]
    n92["92 · ImageToMask"]
    n93["93 · ImageScale<br/>field: Rộng vùng cắt, Cao vùng cắt"]
    n94["94 · PrimitiveStringMultiline"]
    n95["95 · ImageBlur"]
    n96["96 · ImageToMask"]
  end
  subgraph g6["Variation · toVariation"]
    n100["100 · LoadImage"]
    n101["101 · ImageScale"]
    n102["102 · VAEEncode"]
    n103["103 · StringFormat"]
    n140["140 · VAEDecode"]
    n141["141 · ColorTransfer"]
  end
  subgraph g7["Upscale · toUpscale"]
    n110["110 · LoadImage"]
    n111["111 · UpscaleModelLoader"]
    n112["112 · ImageUpscaleWithModel<br/>Phóng to (ESRGAN)"]
    n113["113 · ImageScale"]
    n114["114 · ImpactMakeTileSEGS"]
    n115["115 · DetailerForEach<br/>Thêm chi tiết"]
    n116["116 · CLIPTextEncode"]
  end
  n7 --> n140
  n10 --> n141
  n140 --> n141
  n100 --> n101
  n101 --> n102
  n28 --> n103
  n111 --> n112
  n110 --> n112
  n112 --> n113
  n113 --> n114
  n113 --> n115
  n114 --> n115
  n116 --> n115
  n5 --> n115
  n67 --> n4
  n63 --> n7
  n64 --> n7
  n6 --> n7
  n7 --> n8
  n4 --> n9
  n5 --> n9
  n8 --> n9
  n9 --> n10
  n10 --> n12
  n4 --> n12
  n5 --> n12
  n11 --> n12
  n30 --> n12
  n12 --> n13
  n20 --> n21
  n20 --> n22
  n47 --> n22
  n21 --> n23
  n26 --> n25
  n29 --> n25
  n28 --> n25
  n120 --> n25
  n130 --> n25
  n23 --> n27
  n22 --> n27
  n26 --> n30
  n131 --> n30
  n31 --> n32
  n22 --> n60
  n23 --> n61
  n60 --> n61
  n25 --> n62
  n61 --> n62
  n62 --> n63
  n25 --> n67
  n27 --> n67
  n87 --> n81
  n82 --> n83
  n67 --> n83
  n4 --> n84
  n5 --> n84
  n89 --> n84
  n92 --> n84
  n84 --> n85
  n88 --> n86
  n93 --> n86
  n96 --> n86
  n80 --> n89
  n81 --> n90
  n90 --> n91
  n91 --> n92
  n10 --> n93
  n90 --> n95
  n95 --> n96
  n7 -. "hires off" .-> n10
  n10 -. "face off" .-> n13
  n32 -. "draft on" .-> n8
  n83 -. "edit on" .-> n4
  n85 -. "edit on" .-> n10
  n86 -. "edit on" .-> n13
  n94 -. "edit_ctx off" .-> n83
```
<!-- /gen:workflow -->

### Toggles

<!-- gen:toggles -->
| Toggle | Label (UI) | Default | Requires | When on | When off |
|---|---|---|---|---|---|
| `hires` | Hires fix ×1.5 | on | — | — | removes 8–9; rewires 10.samples |
| `face` | Sửa mặt (FaceDetailer) | on | — | — | removes 11–12; rewires 13.images |
| `turbo` | Tăng tốc (LoRA) | on | — | sets 7, 9, 12, 85 (steps, sampler_name, scheduler) | bypasses 40 |
| `draft` | Hoàn thiện từ ảnh nháp | on | `draft_image` | removes 7, 60–64; sets 8 (samples) | removes 31–32 |
| `edit` | Sửa vùng tô | on | `edit_image` | removes 6–9, 11–12, 31–32, 60–64; sets 4, 10, 13 (text, samples, images) | removes 80–96 |
| `edit_ctx` | Sửa ảnh: dùng prompt gốc | on | — | removes 94 | rewires 83.values.b |
| `candid` | Không nhìn ống kính | off | — | sets 30 (f_string) | — |
| `reveal` | Thêm tag độ hở | on | — | — | rewires 67.f_string, 62.f_string |
<!-- /gen:toggles -->

### Node ids in use

<!-- gen:ids -->
| Group | Node ids |
|---|---|
| Model & sampling | 1, 6–7, 10, 13, 40 |
| Prompt | 4–5, 20–23, 25–30, 47, 60–64, 67, 120, 130–131 |
| toggle hires · Hires fix ×1.5 | 8–9 |
| toggle face · Sửa mặt (FaceDetailer) | 11–12 |
| toggle draft · Hoàn thiện từ ảnh nháp | 31–32 |
| toggle edit · Sửa vùng tô | 80–96 |
| Variation · toVariation | 100–103, 140–141 |
| Upscale · toUpscale | 110–116 |
<!-- /gen:ids -->

Adding a node:

- **In every graph:** add it to `app.json → workflow`. Pick an id in a free range, well away from the ranges above (for
  example starting at a multiple of 10), so parallel changes do not collide.
- **Only for one feature:** list it in that toggle's `off.remove`; the graph drops it when the toggle is off.
- **Built from an existing image:** add it in code in `transform.ts`.
- A sampler that should show on the progress bar needs its id in `stages`.
- Then run `pnpm vitest run`: `toggles.test.ts` checks that no toggle combination × job kind leaves a link to a removed
  node.

## Content safety

`guardGraph` (`reveal.ts`) runs on the finished graph, so it also covers text that never passes through the form (catalog,
`app.json`, transforms). The word list lives in `config/minor_words.json`; the app checks the file at page load and refuses
to run if it is broken. See also [DISCLAIMER.md](DISCLAIMER.md) and
[docs/REVEAL.md](docs/REVEAL.md).

## Checks

```bash
cd ui
pnpm vitest run   # tests, including the check that ARCHITECTURE.md matches the code
pnpm arch         # regenerate the gen blocks in ARCHITECTURE.md
pnpm build        # tsc + build ui/dist + arch
```
