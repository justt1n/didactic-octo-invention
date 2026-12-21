# Tiên Hiệp Studio

A web UI on top of ComfyUI for generating xianxia (Chinese fantasy) character images, 2.5D style, with SDXL. Pick a character,
outfit and scene in a form; the app builds the ComfyUI graph and queues it. It also does masked area edits (inpaint),
variations, upscaling, and keeps an image library. The UI itself is in Vietnamese.

The app adds no Python nodes: `__init__.py` only serves the web page at `/xianxia/` and a few small endpoints. Image
generation uses ComfyUI core nodes and Impact-Pack.

## Requirements

- [ComfyUI](https://github.com/comfyanonymous/ComfyUI), tested at commit `dd79c643`. Older versions may lack the
  `ComfyMathExpression`, `StringFormat` and `PrimitiveStringMultiline` nodes.
- [ComfyUI-Impact-Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack) and
  [ComfyUI-Impact-Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack) (FaceDetailer, face detection).
- Models. None ship with this repo; download them yourself and follow each model's license:

| File | Folder under `ComfyUI/models/` | Used for |
|---|---|---|
| An SDXL checkpoint, default `SemiRealMMv5.safetensors` | `checkpoints/` | Generation; pick another one in Settings |
| `face_yolov8m.pt` ([Bingsu/adetailer](https://huggingface.co/Bingsu/adetailer)) | `ultralytics/bbox/` | Face fix |
| `Hyper-SDXL-8steps-CFG-lora.safetensors` ([ByteDance/Hyper-SD](https://huggingface.co/ByteDance/Hyper-SD)) | `loras/` | Turbo mode |
| `RealESRGAN_x4plus.pth`, `RealESRGAN_x4plus_anime_6B.pth` ([Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/releases)) | `upscale_models/` | Upscale tab |

## Install

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/justt1n/didactic-octo-invention.git xianxia_app
cd .. && python main.py
```

Open <http://127.0.0.1:8188/xianxia/>. On Apple Silicon Macs, add `--use-pytorch-cross-attention` (about 11–17% faster).

The UI is prebuilt in `ui/dist`; running it needs no Node.js.

zsh shortcut: `studio status | free | stop | restart` starts / stops the server and frees the RAM held by loaded models
without stopping it. Setup and options: [scripts/studio.zsh](scripts/studio.zsh).

## Architecture

Overview diagram, workflow graph, toggle table and node id ranges: [ARCHITECTURE.md](ARCHITECTURE.md). The diagrams are
generated from the code, so they always match the current version.

## Configuration

- `app.json`: shipped defaults (graph, form fields, toggles, character / outfit / scene catalog, reveal scale). Read on every
  page load; no build needed.
- Whatever users change in the Settings page is saved to `ComfyUI/user/default/xianxia_*.json`, never to `app.json`, so
  `git pull` does not overwrite it.
- `config/minor_words.json`: blocked words related to minors. Read on every page load like `app.json`; if the file is
  missing or broken the app shows an error and does not run.
- Reveal scale: [REVEAL.md](REVEAL.md), [HUONG_DAN_THEM_BAC.md](HUONG_DAN_THEM_BAC.md) (Vietnamese).

## UI development

```bash
cd ui
pnpm install
pnpm dev          # dev server, talks to the running ComfyUI
pnpm vitest run   # tests
pnpm build        # rebuild ui/dist (commit it with your change) and the generated parts of ARCHITECTURE.md
```

## Running on another GPU (optional)

- `pc/`: turns a Windows PC with an NVIDIA GPU on the LAN into the image server (`pc/serve.sh` on the Mac, `setup.ps1` on
  the PC). ComfyUI on the PC listens on `0.0.0.0` with **no password**: every machine on the LAN can call its API. Use it
  only on a trusted network.
- `colab/`: runs ComfyUI on Google Colab, exposed through a Cloudflare Tunnel. The tunnel URL is **public with no password**:
  anyone with the URL can queue jobs, upload files and view images. Do not share it, and stop the runtime when done. Check
  Colab's terms of use for your plan.

## Content safety

Read [MIEN_TRU_TRACH_NHIEM.md](MIEN_TRU_TRACH_NHIEM.md) (disclaimer, Vietnamese) before use. In short: adult, fictional
characters only. Every graph the app sends goes through a filter for words related to minors (list in
`config/minor_words.json`, applied on page reload; logic in `ui/src/lib/reveal.ts` → `guardGraph`). It is a word list, not
an image classifier, and it does not cover graphs you run yourself in the ComfyUI tab.

## License

[GPL-3.0](LICENSE), same as ComfyUI.
