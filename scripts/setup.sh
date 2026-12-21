#!/usr/bin/env bash
# One-time install for Tiên Hiệp Studio (macOS / Linux): ComfyUI when this repo is not already inside one, Impact-Pack and
# Impact-Subpack, the Python packages, and the public models. Safe to run again: it only adds what is missing and never
# moves an existing ComfyUI or extension to another commit. The SDXL checkpoint is the one model you add yourself.
#
# Options: PYTHON = python used to create the venv (default: the first of python3.13, 3.12, 3.14, 3.11, 3.10).
set -euo pipefail
. "$(dirname "$0")/env.sh"
C=$XIANXIA_COMFY
echo "Layout: $XIANXIA_LAYOUT · ComfyUI: $C"

for c in git curl; do command -v $c >/dev/null || { echo "Missing '$c': install it and run again." >&2; exit 1; }; done

# Clone at a pinned commit; anything already there is left alone.
fetch() { # url dir commit
  [ -e "$2" ] && return
  echo "Cloning $(basename "$1")..."
  rm -rf "$2.part" # left by an interrupted run
  git clone -q "$1" "$2.part"
  git -C "$2.part" checkout -q "$3"
  mv "$2.part" "$2"
}
fetch https://github.com/comfyanonymous/ComfyUI "$C" "$COMFY_COMMIT"
fetch https://github.com/ltdrdata/ComfyUI-Impact-Pack "$C/custom_nodes/ComfyUI-Impact-Pack" "$IMPACT_COMMIT"
fetch https://github.com/ltdrdata/ComfyUI-Impact-Subpack "$C/custom_nodes/ComfyUI-Impact-Subpack" "$SUBPACK_COMMIT"
# standalone: ComfyUI loads this repo through a link in its custom_nodes
[ "$XIANXIA_LAYOUT" = inside ] || [ -e "$C/custom_nodes/xianxia_app" ] || ln -s "$XIANXIA_REPO" "$C/custom_nodes/xianxia_app"

if [ ! -x "$XIANXIA_PY" ]; then
  py=${PYTHON:-}
  if [ -z "$py" ]; then
    for v in python3.13 python3.12 python3.14 python3.11 python3.10; do command -v $v >/dev/null && { py=$v; break; }; done
  fi
  [ -n "$py" ] || { echo "Need Python 3.10-3.14 (3.13 recommended), or set PYTHON=/path/to/python." >&2; exit 1; }
  echo "Creating $C/venv with $($py --version)..."
  "$py" -m venv "$C/venv"
fi
echo "Installing Python packages (the first time downloads PyTorch, a few GB)..."
"$XIANXIA_PY" -m pip install -q --upgrade pip
"$XIANXIA_PY" -m pip install -q -r "$C/requirements.txt" \
  -r "$C/custom_nodes/ComfyUI-Impact-Pack/requirements.txt" -r "$C/custom_nodes/ComfyUI-Impact-Subpack/requirements.txt"
xianxia_data_init
M=$XIANXIA_DATA/models
"$XIANXIA_PY" -c "import torch; print('PyTorch', torch.__version__, '· device:', 'cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu (slow)')"

dl() { # folder file url
  local dst="$M/$1/$2"
  [ -s "$dst" ] && return
  mkdir -p "$(dirname "$dst")"
  echo "Downloading $2..."
  curl -fL --retry 3 --progress-bar -o "$dst.part" "$3"
  mv "$dst.part" "$dst"
}
dl ultralytics/bbox face_yolov8m.pt https://huggingface.co/Bingsu/adetailer/resolve/main/face_yolov8m.pt
dl loras Hyper-SDXL-8steps-CFG-lora.safetensors https://huggingface.co/ByteDance/Hyper-SD/resolve/main/Hyper-SDXL-8steps-CFG-lora.safetensors
dl upscale_models RealESRGAN_x4plus.pth https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth
dl upscale_models RealESRGAN_x4plus_anime_6B.pth https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth

echo
if ls "$M/checkpoints/"*.safetensors >/dev/null 2>&1; then
  echo "Done. Start with: scripts/run.sh"
else
  echo "Almost done: add an SDXL checkpoint to $M/checkpoints/"
  echo "(the default is SemiRealMMv5.safetensors from Civitai; any SDXL checkpoint works, pick it in the app's Settings)."
  echo "Then start with: scripts/run.sh"
fi
