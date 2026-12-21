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

# Everything the user makes or adds lives in data/ (gitignored): ComfyUI's user (settings, characters, history...),
# input, output and models folders, which run.sh points ComfyUI at. Copy this repo folder with its data/ to another
# machine and it opens the same.
XIANXIA_DATA=${STUDIO_DATA:-$XIANXIA_REPO/data}

# First run with data/: copy ComfyUI's own user, input and output in (the originals stay) and move models (too big to
# copy). A folder already in data/ is never touched, so a data/ brought from another machine wins.
xianxia_data_init() {
  mkdir -p "$XIANXIA_DATA"
  XIANXIA_DATA=$(cd "$XIANXIA_DATA" && pwd -P)
  local d
  for d in user input output; do
    [ -d "$XIANXIA_DATA/$d" ] && continue
    if [ -d "$XIANXIA_COMFY/$d" ]; then
      echo "data/: copying ComfyUI $d/ in..."
      rm -rf "$XIANXIA_DATA/$d.part"
      cp -Rp "$XIANXIA_COMFY/$d" "$XIANXIA_DATA/$d.part"
      mv "$XIANXIA_DATA/$d.part" "$XIANXIA_DATA/$d"
    else
      mkdir -p "$XIANXIA_DATA/$d"
    fi
  done
  [ -d "$XIANXIA_DATA/models" ] && return
  if [ -d "$XIANXIA_COMFY/models" ] && [ ! -L "$XIANXIA_COMFY/models" ]; then
    echo "data/: moving ComfyUI models/ in..."
    mv "$XIANXIA_COMFY/models" "$XIANXIA_DATA/models"
    # ComfyUI tracks the empty model folders: put them back so its checkout stays clean
    git -C "$XIANXIA_COMFY" checkout -q -- models 2>/dev/null || mkdir -p "$XIANXIA_COMFY/models"
  else
    mkdir -p "$XIANXIA_DATA/models"
  fi
}

# Same commits as pc/setup.ps1 and colab/xianxia_colab.ipynb (a test keeps the three equal), so app.json's nodes match.
COMFY_COMMIT=dd79c643a95402136a75a28f6187d843bcf457ed
IMPACT_COMMIT=429d0159ad429e64d2b3916e6e7be9c22d025c3c
SUBPACK_COMMIT=50c7b71a6a224734cc9b21963c6d1926816a97f1
