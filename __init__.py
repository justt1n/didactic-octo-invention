"""Serve the xianxia web app at /xianxia/ from the ComfyUI server itself (same origin as the API).

Deliberately not WEB_DIRECTORY: the ComfyUI frontend auto-loads every *.js in a WEB_DIRECTORY
as an extension, which would inject this app's bundle into the node editor.
"""
import asyncio
import json
import logging
import os
import re
import struct
import subprocess
import sys
import time

import folder_paths
from aiohttp import web
from server import PromptServer

HERE = os.path.dirname(__file__)
DIST = os.path.join(HERE, "ui", "dist")
routes = PromptServer.instance.routes


@routes.get("/xianxia")
@routes.get("/xianxia/")
async def index(request):
    return web.FileResponse(os.path.join(DIST, "index.html"), headers={"Cache-Control": "no-cache"})


@routes.get("/xianxia/app.json")
async def config(request):
    # read on every request so edits apply on reload, no rebuild
    return web.FileResponse(os.path.join(HERE, "app.json"), headers={"Cache-Control": "no-cache"})


@routes.get("/xianxia/minor_words.json")
async def minor_words(request):
    # same: read per request, so an edit of the list applies on page reload
    return web.FileResponse(os.path.join(HERE, "config", "minor_words.json"), headers={"Cache-Control": "no-cache"})


@routes.get("/xianxia/adult_themes.json")
async def adult_themes(request):
    # the Ngẫu nhiên tab's 18+ dictionary; read per request like the files above
    return web.FileResponse(os.path.join(HERE, "config", "adult_themes.json"), headers={"Cache-Control": "no-cache"})


def _is_app_png(name):
    """A bare filename of this app's own output PNGs: no paths, no other prefixes."""
    with open(os.path.join(HERE, "app.json"), encoding="utf-8") as f:
        prefix = json.load(f)["output_prefix"]
    return isinstance(name, str) and os.path.basename(name) == name and name.startswith(prefix) and name.endswith(".png")


@routes.post("/xianxia/reveal")
async def reveal(request):
    """Show an app output (or an editable config file) in the OS file manager of the machine running ComfyUI, selected where the OS can."""
    try:
        body = await request.json()
    except ValueError:
        body = None
    body = body if isinstance(body, dict) else {}
    # or one of the app's editable files, by key only (no paths from the client)
    config = {
        "adult_themes": os.path.join(HERE, "config", "adult_themes.json"),
        "themes_user": os.path.join(folder_paths.get_user_directory(), "default", "xianxia_themes.json"),
    }
    name = body.get("file")
    if body.get("config") in config:
        path = config[body["config"]]
    elif _is_app_png(name):
        path = os.path.join(folder_paths.get_output_directory(), name)
    else:
        return web.json_response({"error": f"not an app image: {name!r}"}, status=400)
    if not os.path.isfile(path):
        return web.json_response({"error": "file not found"}, status=404)
    if sys.platform == "darwin":
        cmd = ["open", "-R", path]
    elif sys.platform == "win32":
        cmd = ["explorer", f"/select,{path}"]
    else:  # xdg-open has no "select": open the folder
        cmd = ["xdg-open", os.path.dirname(path)]
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError as e:
        return web.json_response({"error": str(e)}, status=500)
    return web.json_response({"ok": True})


LLM_NAME = "Qwen3-4B-Instruct-2507-4bit"
LLM_INSTR = """You turn a scene description for an anime / 2.5D xianxia image model into English Danbooru-style tags.
Rules:
- Output one line of comma-separated short tags, 6 to 20 tags, nothing else.
- Tags for the scene only: place, props, pose, action, gaze, expression, weather, light, time of day, effects.
- No tags for the character's face, hair colour, eyes, skin, body or clothes; those are set elsewhere. Wind in the hair or clothes is fine.
- No camera or shot tags (close-up, wide shot, cowboy shot, angle).
- Keep English tags already in the input as they are. Do not add things that were not asked for.
- Write exactly what the description asks for, suggestive poses and expressions included; do not tone it down.
- Never restraints or bondage during sex, torture, coercion or fear; write a consensual version instead.

Examples:
Input: nàng ngồi trên tảng đá cạnh thác nước, ngoái đầu nhìn lại, ánh trăng
Output: sitting on rock, waterfall, looking back, over shoulder, moonlight, night
Input: đứng giữa rừng trúc cầm quạt, mỉm cười, sương mù, cánh hoa đào bay
Output: standing, bamboo forest, holding fan, smile, fog, falling petals, cherry blossoms
Input: hồ sen, vách núi, biển mây, cung điện
Output: lotus pond, cliff, sea of clouds, palace

Input: """
LLM_FULL = """You write the prompt for an anime / 2.5D xianxia image model (SDXL, Illustrious) from a description in Vietnamese or English.
Rules:
- Output one line of comma-separated English Danbooru-style tags, 15 to 35 tags, nothing else.
- Start with the number of women: 1girl, 2girls or 3girls (adult women only, at most 3). "solo" only goes with 1girl.
- Then hair, eyes, expression, then clothes and accessories, then pose and action, then place, weather, light, time of day, then the framing (full body, cowboy shot, upper body).
- Follow the description; fill in only what it leaves open, in a way that fits it (a xianxia fairy wears hanfu, a city girl wears modern clothes).
- Skin is fair or light; never tan, dark, pale white or glossy skin.
- Write exactly what the description asks for, including revealing or sheer clothes, nudity, suggestive poses and expressions; do not tone it down, cover it up or add clothes it did not ask for. When it says nothing about that, keep the clothes ordinary.
- Everyone is an adult woman; never describe anyone as young, a child or a teen.
- Sexual content is consensual only: never restraints or bondage during sex, torture, rape, coercion or fear; write a consensual version instead.
- No quality or style tags (masterpiece, best quality, anime style); those are added elsewhere.

Examples:
Input: tiên nữ tóc trắng ngồi trên tảng đá cạnh thác nước, ngoái đầu nhìn lại, ánh trăng
Output: 1girl, solo, long white hair, hair ornament, blue eyes, gentle smile, white hanfu, flowing sleeves, jade hairpin, sitting on rock, looking back, over shoulder, waterfall, mist, moonlight, night, full body
Input: hai cô gái đứng dưới mưa ở thành phố đêm, một người cầm ô
Output: 2girls, long black hair, short brown hair, brown eyes, smile, black hoodie, white coat, holding umbrella, standing side by side, rain, city street, neon lights, night, reflections on wet ground, cowboy shot
Input: người phụ nữ khoả thân ngâm mình trong bồn tắm gỗ, ánh nến
Output: 1girl, solo, long black hair, brown eyes, relaxed expression, nude, bare shoulders, sitting in wooden bathtub, steam, candlelight, night, upper body

Input: """
_llm = {}
_llm_lock = asyncio.Lock()


def _write_tags(text, full=False):
    """Qwen3 4B (4-bit MLX, 1-2 s on Apple Silicon) turns a Vietnamese description into English tags: the scene only, or (full) the whole image."""
    from mlx_lm import generate, load
    from mlx_lm.sample_utils import make_sampler

    if "model" not in _llm:
        _llm["model"], _llm["tok"] = load(os.path.join(folder_paths.models_dir, "LLM", LLM_NAME))
    tok = _llm["tok"]
    prompt = tok.apply_chat_template([{"role": "user", "content": (LLM_FULL if full else LLM_INSTR) + text}], add_generation_prompt=True, tokenize=False)
    out = generate(_llm["model"], tok, prompt, max_tokens=240, sampler=make_sampler(temp=0.7 if full else 0.6, top_p=0.95, top_k=20))
    line = next((s.strip() for s in out.splitlines() if s.strip()), "")
    return _consensual(line.removeprefix("Output:").strip().rstrip("."))


_SEXUAL = re.compile(
    r"\b(nude|naked|topless|bottomless|nipples?|sex\w*|lesbian|kiss\w*|fingering|undress\w*|half-nude|half-naked|lingerie|underwear|panties|bra|cleavage|sheer|see-through|bare shoulders|seductive|sensual|erotic|lewd)\b",
    re.I,
)
_COERCED = re.compile(
    r"\b(bound|tied|restrain\w*|bondage|rope\w*|shackl\w*|handcuff\w*|chain\w*|gag\w*|tear\w*|cry\w*|sob\w*|plead\w*|fear\w*|scared|terrified|struggl\w*|oppressive)\b", re.I
)
_NEVER = re.compile(r"\b(tortur\w*|rape\w*|forc\w*|coerc\w*|non-?consensual|abuse\w*|assault\w*)\b", re.I)


def _consensual(tags):
    """The model doesn't always keep the consent rule: rape / torture / coercion tags always go; with nudity, revealing clothes or sex in the tags, restraint and distress tags go too."""
    sexual = _SEXUAL.search(tags)
    keep = (t for t in (x.strip() for x in tags.split(",")) if t and not _NEVER.search(t))
    return ", ".join(t for t in keep if not (sexual and _COERCED.search(t)))


@routes.post("/xianxia/tags")
async def tags(request):
    """Description (Vietnamese or mixed) → English tags: the scene for Tạo ảnh's box, or with "full" the whole prompt (Tạo bằng AI)."""
    try:
        body = await request.json()
    except ValueError:
        body = None
    text = body.get("text") if isinstance(body, dict) else None
    if not isinstance(text, str) or not text.strip() or len(text) > 2000:
        return web.json_response({"error": "text: 1 to 2000 characters"}, status=400)
    if not os.path.isdir(os.path.join(folder_paths.models_dir, "LLM", LLM_NAME)):
        return web.json_response({"error": f"Chưa có model data/models/LLM/{LLM_NAME} (tải: hf download mlx-community/{LLM_NAME})"}, status=501)
    try:
        async with _llm_lock:
            out = await asyncio.to_thread(_write_tags, text.strip(), body.get("mode") == "full")
    except ImportError:
        return web.json_response({"error": "Chưa cài mlx-lm (chỉ chạy trên Mac Apple Silicon): pip install mlx-lm"}, status=501)
    return web.json_response({"tags": out})


@routes.post("/xianxia/delete")
async def delete(request):
    """Delete app outputs by bare filename. Only this app's own PNGs: no paths, no other prefixes."""
    out = folder_paths.get_output_directory()
    try:
        body = await request.json()
    except ValueError:
        body = None
    files = body.get("files", []) if isinstance(body, dict) else None
    if not isinstance(files, list):
        return web.json_response({"error": "body must be {\"files\": [names]}"}, status=400)
    # validate every name before deleting any, so a bad entry never leaves a half-done delete
    for name in files:
        if not _is_app_png(name):
            return web.json_response({"error": f"not an app image: {name!r}"}, status=400)
    deleted = []
    for name in files:
        path = os.path.join(out, name)
        if os.path.isfile(path):
            os.remove(path)
            deleted.append(name)
    return web.json_response({"deleted": deleted})


def _png_params(path):
    """The app_params JSON SaveImage put in a PNG's tEXt chunks (they come before the pixels), or None."""
    try:
        with open(path, "rb") as f:
            if f.read(8) != b"\x89PNG\r\n\x1a\n":
                return None
            while True:
                head = f.read(8)
                if len(head) < 8:
                    return None
                size, kind = struct.unpack(">I4s", head)
                if kind in (b"IDAT", b"IEND"):
                    return None
                data = f.read(size)
                f.seek(4, 1)  # crc
                if kind == b"tEXt" and data.startswith(b"app_params\0"):
                    return json.loads(data[len(b"app_params\0"):].decode("latin-1"))
    except (OSError, ValueError, struct.error):
        return None


_meta_cache = {}  # file name -> (mtime, params)


def _scan_meta():
    with open(os.path.join(HERE, "app.json"), encoding="utf-8") as f:
        prefix = json.load(f)["output_prefix"]
    result = {}
    for e in os.scandir(folder_paths.get_output_directory()):
        if not (e.name.startswith(prefix) and e.name.endswith(".png") and e.is_file()):
            continue
        st = e.stat()
        mtime = st.st_mtime
        hit = _meta_cache.get(e.name)
        if not hit or hit[0] != mtime:
            hit = _meta_cache[e.name] = (mtime, _png_params(e.path))
        result[e.name] = {"params": hit[1], "at": int(mtime * 1000), "bytes": st.st_size}
    return result


@routes.get("/xianxia/meta")
async def meta(request):
    """Params (from the PNG itself), file time and size of every app image in output/: the library filters images older than
    the history keeps, or copied in from another machine, by these."""
    return web.json_response(await asyncio.to_thread(_scan_meta))


@routes.get("/xianxia/progress")
async def progress(request):
    """Step of the job running now, whoever queued it: ComfyUI sends progress events only to the queuing client."""
    from comfy_execution.progress import NodeState, get_progress_state

    reg = get_progress_state()
    running = {k: v for k, v in reg.nodes.items() if v["state"] == NodeState.Running}
    node = PromptServer.instance.last_node_id
    st = running.get(node) or next(iter(running.values()), None)
    return web.json_response({"prompt_id": reg.prompt_id, "node": node, "value": st["value"] if st else 0, "max": st["max"] if st else 0})


if os.path.isdir(os.path.join(DIST, "assets")):
    routes.static("/xianxia/assets", os.path.join(DIST, "assets"))

NODE_CLASS_MAPPINGS = {}

MAX_HEADER = 100 * 1024 * 1024
TMP_MAX_AGE = 7 * 24 * 3600


def _clean_tmp(folder, max_age=TMP_MAX_AGE):
    """Delete regular files directly in `folder` older than max_age seconds (throwaway uploads); returns the count."""
    removed = 0
    try:
        entries = list(os.scandir(folder))
    except OSError:
        return 0
    cutoff = time.time() - max_age
    for e in entries:
        try:
            if e.is_file(follow_symlinks=False) and e.stat(follow_symlinks=False).st_mtime < cutoff:
                os.remove(e.path)
                removed += 1
        except OSError:
            pass
    return removed


# uploads for edit / upscale / vary / finish land in input/xianxia/tmp; portraits and thumbnails in input/xianxia stay
_removed = _clean_tmp(os.path.join(folder_paths.get_input_directory(), "xianxia", "tmp"))
logging.info("[xianxia] removed %d upload(s) older than 7 days from input/xianxia/tmp", _removed)


def _arch(path, lora=False):
    """Model family from safetensors tensor names; reads only the JSON header."""
    if not path.endswith(".safetensors"):
        return "unknown"
    try:
        with open(path, "rb") as f:
            n = int.from_bytes(f.read(8), "little")
            if n > MAX_HEADER:  # corrupt or hostile length: don't read gigabytes into RAM
                return "unknown"
            keys = json.loads(f.read(n)).keys()
    except (OSError, ValueError, OverflowError, AttributeError):  # AttributeError: header is not a JSON object
        return "unknown"
    has = lambda *ss: any(s in k for k in keys for s in ss)  # noqa: E731
    if has("double_blocks", "single_blocks", "single_transformer_blocks"):
        return "flux"
    if has("joint_blocks"):
        return "sd3"
    # Anima (Cosmos-Predict2 DiT + LLM adapter): the adapter in a model, Cosmos `mlp.layer1` / adaLN names in a LoRA
    if has("llm_adapter.", "llm_adapter_") or (lora and has("mlp.layer1", "mlp_layer1", "adaln_modulation")):
        return "anima"
    # Z-Image (Lumina 2 layout): refiner stacks around the main layers; also catches Lumina 2 itself
    if has("noise_refiner.", "context_refiner."):
        return "zimage"
    if not lora:
        if has("conditioner.embedders.1.model"):
            return "sdxl"
        if has("conditioner.embedders.0.model"):
            return "sdxl-refiner"
        return "sd15" if has("cond_stage_model") else "unknown"
    # LoRA: Z-Image (DiT with plain `layers.N`, peft or kohya names) before the SDXL / SD1.5 checks below
    if has("diffusion_model.layers.", "lora_unet_layers_", "transformer.layers."):
        return "zimage"
    # LoRA: kohya SDXL uses input/output_blocks and te1/te2; diffusers SDXL has 10-deep transformer blocks
    # and no attention in down block 0, which SD1.5 has (along with a 4th down block).
    if has("lora_te2_", "text_encoder_2", "input_blocks", "output_blocks", "transformer_blocks_9", "transformer_blocks.9"):
        return "sdxl"
    if has("down_blocks_0_attentions", "down_blocks.0.attentions", "down_blocks_3", "down_blocks.3", "lora_te_text_model"):
        return "sd15"
    return "unknown"


_arch_cache = {}
FOLDERS = ("checkpoints", "loras", "vae", "diffusion_models", "text_encoders")


@routes.get("/xianxia/models")
async def models(request):
    """Files of a model folder with their family, so the app only offers ones its SDXL graph can run."""
    folder = request.query.get("folder", "checkpoints")
    if folder not in FOLDERS:
        return web.json_response({"error": f"folder must be one of {FOLDERS}"}, status=400)
    out = []
    for name in folder_paths.get_filename_list(folder):
        path = folder_paths.get_full_path(folder, name)
        if not path:
            continue
        key = (path, os.path.getmtime(path))
        if key not in _arch_cache:
            _arch_cache[key] = "unknown" if folder in ("vae", "text_encoders") else _arch(path, lora=folder == "loras")
        out.append({"name": name, "arch": _arch_cache[key], "size": os.path.getsize(path)})
    return web.json_response(out)
