# Cài ComfyUI cho PC Windows có GPU NVIDIA, làm máy tạo ảnh cho Tiên Hiệp Studio.
# Cùng commit với máy Mac và notebook Colab, để các node trong app.json chạy y hệt.
#
# Cần có trước: driver NVIDIA, Git, Python 3.12 (mở PowerShell mới sau khi cài):
#   winget install -e --id Git.Git
#   winget install -e --id Python.Python.3.12
# Trên Mac chạy pc/serve.sh, rồi gõ trên PC đúng hai lệnh nó in ra.
param(
    [Parameter(Mandatory)][string]$Mac,
    [string]$Dir = "$HOME\ComfyUI"
)
$ErrorActionPreference = 'Stop'
$COMFY = 'dd79c643a95402136a75a28f6187d843bcf457ed'
$IMPACT = '429d0159ad429e64d2b3916e6e7be9c22d025c3c'
$SUBPACK = '50c7b71a6a224734cc9b21963c6d1926816a97f1'
$MODELS = 'checkpoints/SemiRealMMv5.safetensors', 'ultralytics/bbox/face_yolov8m.pt',
    'loras/Hyper-SDXL-8steps-CFG-lora.safetensors'

function Run { & $args[0] $args[1..($args.Count - 1)]; if ($LASTEXITCODE) { throw "Lỗi khi chạy: $args" } }

foreach ($c in 'git', 'py', 'nvidia-smi') {
    if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "Chưa có '$c' - xem phần 'Cần có trước' ở đầu file" }
}
Run nvidia-smi --query-gpu=name,memory.total --format=csv

function Fetch($url, $dir, $commit) {
    if (-not (Test-Path $dir)) { Run git clone -q $url $dir }
    Run git -C $dir fetch -q origin
    Run git -C $dir checkout -q $commit
}
Fetch https://github.com/comfyanonymous/ComfyUI $Dir $COMFY
Fetch https://github.com/ltdrdata/ComfyUI-Impact-Pack "$Dir\custom_nodes\ComfyUI-Impact-Pack" $IMPACT
Fetch https://github.com/ltdrdata/ComfyUI-Impact-Subpack "$Dir\custom_nodes\ComfyUI-Impact-Subpack" $SUBPACK

Set-Location $Dir
if (-not (Test-Path venv)) { Run py -3.12 -m venv venv }
$py = "$Dir\venv\Scripts\python.exe"
# Torch bản CUDA trước, nếu không pip sẽ cài bản chỉ chạy CPU. cu128 vẫn hỗ trợ RTX 20xx (Turing).
Run $py -m pip install -q torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu128
Run $py -m pip install -q -r requirements.txt -r custom_nodes\ComfyUI-Impact-Pack\requirements.txt -r custom_nodes\ComfyUI-Impact-Subpack\requirements.txt
Run $py -c "import torch; assert torch.cuda.is_available(), 'torch không thấy GPU'; print('GPU:', torch.cuda.get_device_name(0))"

foreach ($f in $MODELS) {
    $dst = "$Dir\models\$($f -replace '/', '\')"
    if (Test-Path $dst) { continue }
    New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
    Write-Host "Tải $f từ Mac..."
    Run curl.exe -f --progress-bar -o "$dst.part" "http://${Mac}:8000/$f"
    Move-Item "$dst.part" $dst
}

# Chỉ trang app mở ở http://127.0.0.1:8188 trên Mac được gọi sang PC này.
@"
@echo off
cd /d "%~dp0"
venv\Scripts\python.exe main.py --listen 0.0.0.0 --enable-cors-header http://127.0.0.1:8188 --preview-method latent2rgb
pause
"@ | Set-Content -Encoding ascii "$Dir\run.bat"

Write-Host "`nXong. Chạy $Dir\run.bat để bật ComfyUI." -ForegroundColor Green
