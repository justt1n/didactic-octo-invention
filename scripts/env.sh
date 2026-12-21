# Shared by setup.sh and run.sh (sourced, not run): where ComfyUI is, pinned versions, which python.
#
# Two layouts:
#   - this repo cloned into an existing ComfyUI as custom_nodes/xianxia_app -> that ComfyUI is used as is
#   - this repo cloned anywhere else -> setup.sh installs ComfyUI into ./comfyui (gitignored)

XIANXIA_REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
if [ "$(basename "$(dirname "$XIANXIA_REPO")")" = custom_nodes ] && [ -f "$XIANXIA_REPO/../../main.py" ]; then
  XIANXIA_COMFY=$(cd "$XIANXIA_REPO/../.." && pwd -P)
  XIANXIA_LAYOUT=inside
else
  XIANXIA_COMFY=$XIANXIA_REPO/comfyui
  XIANXIA_LAYOUT=standalone
fi
XIANXIA_PY=${STUDIO_PYTHON:-$XIANXIA_COMFY/venv/bin/python}

# Same commits as pc/setup.ps1 and colab/xianxia_colab.ipynb (a test keeps the three equal), so app.json's nodes match.
COMFY_COMMIT=dd79c643a95402136a75a28f6187d843bcf457ed
IMPACT_COMMIT=429d0159ad429e64d2b3916e6e7be9c22d025c3c
SUBPACK_COMMIT=50c7b71a6a224734cc9b21963c6d1926816a97f1
