# Installs ComfyUI on a Windows PC with an NVIDIA GPU, as the image server for Tiên Hiệp Studio.
# Same commits as the Mac and the Colab notebook, so the nodes in app.json behave exactly the same.
#
# Needed first: NVIDIA driver, Git, Python 3.12 (open a new PowerShell after installing):
#   winget install -e --id Git.Git
#   winget install -e --id Python.Python.3.12
# On the Mac run pc/serve.sh, then type on the PC the two commands it prints.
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

function Run { & $args[0] $args[1..($args.Count - 1)]; if ($LASTEXITCODE) { throw "Failed: $args" } }

foreach ($c in 'git', 'py', 'nvidia-smi') {
    if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "Missing '$c' - see 'Needed first' at the top of this file" }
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
# CUDA torch first, otherwise pip installs the CPU-only build. cu128 still supports RTX 20xx (Turing).
Run $py -m pip install -q torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu128
Run $py -m pip install -q -r requirements.txt -r custom_nodes\ComfyUI-Impact-Pack\requirements.txt -r custom_nodes\ComfyUI-Impact-Subpack\requirements.txt
Run $py -c "import torch; assert torch.cuda.is_available(), 'torch does not see the GPU'; print('GPU:', torch.cuda.get_device_name(0))"

foreach ($f in $MODELS) {
    $dst = "$Dir\models\$($f -replace '/', '\')"
    if (Test-Path $dst) { continue }
    New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
    Write-Host "Downloading $f from the Mac..."
    Run curl.exe -f --progress-bar -o "$dst.part" "http://${Mac}:8000/$f"
    Move-Item "$dst.part" $dst
}

# Only the app page opened at http://127.0.0.1:8188 on the Mac may call this PC.
@"
@echo off
cd /d "%~dp0"
venv\Scripts\python.exe main.py --listen 0.0.0.0 --enable-cors-header http://127.0.0.1:8188 --preview-method latent2rgb
pause
"@ | Set-Content -Encoding ascii "$Dir\run.bat"

Write-Host "`nDone. Run $Dir\run.bat to start ComfyUI." -ForegroundColor Green
