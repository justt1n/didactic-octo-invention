#!/bin/sh
# Cho PC tải setup.ps1 và các model qua LAN. Chỉ chia sẻ đúng các file này, không phải cả thư mục models.
# Ctrl+C để tắt khi PC tải xong.
set -e
here=$(cd "$(dirname "$0")" && pwd)
models="$here/../../../models"
d=$(mktemp -d)
for f in checkpoints/SemiRealMMv5.safetensors ultralytics/bbox/face_yolov8m.pt \
  loras/Hyper-SDXL-8steps-CFG-lora.safetensors; do
  mkdir -p "$d/$(dirname "$f")"
  ln -s "$(cd "$models" && pwd)/$f" "$d/$f"
done
ln -s "$here/setup.ps1" "$d/setup.ps1"
ip=$(ipconfig getifaddr en0 || echo '<IP-Mac>')
echo "Trên PC (PowerShell):"
echo "  curl.exe -o setup.ps1 http://$ip:8000/setup.ps1"
echo "  powershell -ExecutionPolicy Bypass -File setup.ps1 -Mac $ip"
exec python3 -m http.server 8000 -d "$d"
