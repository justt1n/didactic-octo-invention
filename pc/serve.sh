#!/bin/sh
# Lets the PC download setup.ps1 and the models over the LAN. Shares only these files, not the whole models folder.
# Ctrl+C once the PC is done.
set -e
here=$(cd "$(dirname "$0")" && pwd)
# data/models since the data folder (scripts/env.sh); the ComfyUI one before
models="$here/../data/models"
[ -d "$models" ] || models="$here/../../../models"
d=$(mktemp -d)
for f in checkpoints/SemiRealMMv5.safetensors ultralytics/bbox/face_yolov8m.pt \
  loras/Hyper-SDXL-8steps-CFG-lora.safetensors; do
  mkdir -p "$d/$(dirname "$f")"
  ln -s "$(cd "$models" && pwd)/$f" "$d/$f"
done
ln -s "$here/setup.ps1" "$d/setup.ps1"
ip=$(ipconfig getifaddr en0 || echo '<IP-Mac>')
echo "On the PC (PowerShell):"
echo "  curl.exe -o setup.ps1 http://$ip:8000/setup.ps1"
echo "  powershell -ExecutionPolicy Bypass -File setup.ps1 -Mac $ip"
exec python3 -m http.server 8000 -d "$d"
