# Tiên Hiệp Studio

A web UI on top of ComfyUI for generating xianxia (Chinese fantasy) character images, 2.5D style, with SDXL. Pick a character,
outfit and scene in a form; the app builds the ComfyUI graph and queues it. It also does masked area edits (inpaint),
variations, upscaling, and keeps an image library. The UI itself is in Vietnamese.

The app adds no Python nodes: `__init__.py` only serves the web page at `/xianxia/` and a few small endpoints. Image
generation uses ComfyUI core nodes and Impact-Pack.

## Quick start (macOS / Linux)

```bash
git clone https://github.com/justt1n/didactic-octo-invention.git tien-hiep-studio
cd tien-hiep-studio
scripts/setup.sh    # ComfyUI, extensions, Python packages, public models
# add an SDXL checkpoint to data/models/checkpoints/ (see Models)
scripts/run.sh      # then open http://127.0.0.1:8188/xianxia/
```

You need `git`, `curl` and Python 3.10–3.14 (3.13 recommended; `PYTHON=/path/to/python scripts/setup.sh` to pick one).
An NVIDIA GPU (Linux) or Apple Silicon is strongly recommended; on CPU it is very slow.

`scripts/setup.sh`:

- installs [ComfyUI](https://github.com/comfyanonymous/ComfyUI) into `./comfyui` (gitignored), plus
  [ComfyUI-Impact-Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack) and
  [ComfyUI-Impact-Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack) (FaceDetailer, face detection), all at
  pinned commits (`scripts/env.sh`) that the app's graph is tested with;
- creates `comfyui/venv` and installs the Python packages (PyTorch included);
- downloads the public models below;
- can be run again at any time: it only adds what is missing.

**Already have ComfyUI?** Clone this repo into its `custom_nodes/` folder as `xianxia_app` instead
(`git clone … ComfyUI/custom_nodes/xianxia_app`). `scripts/setup.sh` then uses that ComfyUI and its `venv` as they are:
it adds the two extensions and the models if missing, installs packages, and never changes your ComfyUI's version. Your ComfyUI must be recent enough to have the `ComfyMathExpression`,
`StringFormat` and `PrimitiveStringMultiline` nodes (tested at commit `dd79c643`).

The UI is prebuilt in `ui/dist`; running it needs no Node.js.

## Your data: one folder

Everything you make or add lives in `data/` inside this folder (gitignored): ComfyUI's `user/` (settings, characters,
outfits, history, favourites, presets, and the page state: open tab, layout, filters, the form being written),
`input/` (portraits, imported images), `output/` (the images) and `models/`. `scripts/run.sh` starts ComfyUI with
`--user-directory`, `--input-directory`, `--output-directory` and `--models-directory` pointing there.

- **Moving to another machine:** copy this whole folder (with `data/`), run `scripts/setup.sh` once there (ComfyUI,
  extensions, packages; models are already in `data/models`), then `scripts/run.sh`. It opens as it was.
- **First run after updating to this layout:** `run.sh` / `setup.sh` copies your ComfyUI's `user/`, `input/` and
  `output/` into `data/` (the originals stay; delete them yourself once happy) and moves `models/` (too big to copy;
  ComfyUI's empty model folders are restored). A folder already in `data/` is never overwritten.
- Each image also carries its settings inside the PNG, so the library filters (step, character, search) work for every
  image in `data/output`, not only the last 500 the history keeps.
- `STUDIO_DATA=/path scripts/run.sh` puts the data elsewhere. Starting ComfyUI some other way (plain `python main.py`)
  does not see `data/`.

zsh shortcut: `studio status | start | free | stop | restart` starts / stops the server and frees the RAM held by loaded models
without stopping it. Setup and options: [scripts/studio.zsh](scripts/studio.zsh).

## Models

None ship with this repo; follow each model's license. Paths are under `data/models/`.

| File | Folder | Used for | Added by setup.sh |
|---|---|---|---|
| An SDXL checkpoint, default `SemiRealMMv5.safetensors` (Civitai) | `checkpoints/` | Generation; pick another one in Settings | **No, add it yourself** |
| `face_yolov8m.pt` ([Bingsu/adetailer](https://huggingface.co/Bingsu/adetailer)) | `ultralytics/bbox/` | Face fix | Yes |
| `Hyper-SDXL-8steps-CFG-lora.safetensors` ([ByteDance/Hyper-SD](https://huggingface.co/ByteDance/Hyper-SD)) | `loras/` | Turbo mode | Yes |
| `RealESRGAN_x4plus.pth`, `RealESRGAN_x4plus_anime_6B.pth` ([Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/releases)) | `upscale_models/` | Upscale tab | Yes |

## Architecture

Overview diagram, workflow graph, toggle table and node id ranges: [ARCHITECTURE.md](ARCHITECTURE.md). The diagrams are
generated from the code, so they always match the current version.

## Configuration

- `app.json`: shipped defaults (graph, form fields, toggles, character / outfit / scene catalog, reveal scale). Read on every
  page load; no build needed.
- Whatever users change in the Settings page is saved to `data/user/default/xianxia_*.json`, never to `app.json`, so
  `git pull` does not overwrite it.
- `config/minor_words.json`: blocked words related to minors. Read on every page load like `app.json`; if the file is
  missing or broken the app shows an error and does not run.
- Reveal scale: [docs/REVEAL.md](docs/REVEAL.md) (how it works), [docs/ADD_REVEAL_TIER.md](docs/ADD_REVEAL_TIER.md) (editing tiers in the UI).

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

Read [DISCLAIMER.md](DISCLAIMER.md) before use. In short: adult, fictional
characters only. Every graph the app sends goes through a filter for words related to minors (list in
`config/minor_words.json`, applied on page reload; logic in `ui/src/lib/reveal.ts` → `guardGraph`). It is a word list, not
an image classifier, and it does not cover graphs you run yourself in the ComfyUI tab.

## License

[GPL-3.0](LICENSE), same as ComfyUI.
