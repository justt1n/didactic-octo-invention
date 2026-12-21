#!/usr/bin/env bash
# Start ComfyUI with Tiên Hiệp Studio (Ctrl+C to stop). Run scripts/setup.sh once first.
# Options: STUDIO_PORT (default 8188), STUDIO_ARGS (flags for main.py), STUDIO_PYTHON.
set -e
. "$(dirname "$0")/env.sh"
[ -x "$XIANXIA_PY" ] || { echo "No ComfyUI python at $XIANXIA_PY: run scripts/setup.sh first." >&2; exit 1; }
port=${STUDIO_PORT:-8188}
xianxia_data_init
echo "Tiên Hiệp Studio: http://127.0.0.1:$port/xianxia/  (ComfyUI in $XIANXIA_COMFY, data in $XIANXIA_DATA)"
cd "$XIANXIA_COMFY"
# --use-pytorch-cross-attention: 11-17% faster on Apple Silicon, same images; harmless elsewhere
# shellcheck disable=SC2086 # STUDIO_ARGS is a list of flags
exec "$XIANXIA_PY" main.py --port "$port" \
  --user-directory "$XIANXIA_DATA/user" --input-directory "$XIANXIA_DATA/input" \
  --output-directory "$XIANXIA_DATA/output" --models-directory "$XIANXIA_DATA/models" \
  ${STUDIO_ARGS:---preview-method latent2rgb --use-pytorch-cross-attention}
