# Plan: local text model for prompt generation

Status: **parked** until the UI work is done. Pick this up from here.

## Why

The dictionary (`app.json` builders, ~400 options) already covers:

- exact-duplicate tags: `dedupeTags` at send time, "Bỏ trùng" (remove repeats) in the text boxes (`lib/prompt.ts`, `Controls.tsx`);
- random combos: Ngẫu nhiên (random) tab (`randomForm`) and the Bán ngẫu nhiên (semi-random) switch (`diversify`) in `lib/random.ts`;
- clashing picks: a rule table (`clashesOf`, in progress at the time of writing).

What it cannot do:

1. turn a free Vietnamese description ("nàng đứng dưới mưa chờ người", "she stands in the rain, waiting for someone") into SDXL tags;
2. write scenes outside the dictionary;
3. judge clashes by meaning for hand-typed tags the dictionary doesn't know (`hand on railing` + sword dance).

## Candidates (M1 Pro, 32 GB)

| | TIPO-500M | Qwen 3.5 4B (Q4) | Qwen 3.5 9B (Q4) |
|---|---|---|---|
| Size | ~1 GB | ~2.5 GB | ~5.5 GB |
| Est. time per prompt | 1–2 s | 2–4 s | 5–9 s |
| Vietnamese input | no | yes | yes |
| Reproducible | yes (seed) | only at temperature 0 + fixed seed | same |
| Runs in | ComfyUI node (`z-tipo-extension`) | Ollama / LM Studio (MLX) | same |
| Risk | danbooru training pulls toward anime | refusals on reveal content (Gemma refuses more) | slower |

Times are estimates from public llama.cpp M1 Pro numbers, not measured here.

Notes:

- Qwen: **disable thinking mode**, or each prompt costs 10–30 s.
- The system prompt (rules + dictionary) stays the same between calls; Ollama caches it, so only the first call pays to read it.
- An LLM and SDXL share the GPU: generate every prompt of a batch first, then queue the images.

## Eval (~30–60 min per model)

1. Install the runtime and model (TIPO: ComfyUI node and a :8188 restart, checking that no other session has jobs queued; Qwen: Ollama + `qwen3.5:4b`).
2. Script: 30 prompts from ~6 Vietnamese descriptions plus the default scene. Record:
   - wall time per prompt (cold and warm);
   - refusals;
   - rule breaks: `NEVER` options (tan/ghost-white/glowing skin, wink, close-up, from behind), face tags fighting the saved character, `clashesOf` hits;
   - tag format (danbooru-style, no sentences, no duplicates after `dedupeTags`).
3. Render ~10 images per model with the same character seed; compare variety and style drift against the cinematic 2.5D target.
4. Decide: TIPO only / Qwen only / both (TIPO for semi-random, Qwen for Vietnamese input) / neither.

## Integration sketch (after the eval)

- Output always goes through the existing filters: `dedupeTags`, `stripFace`, `NEVER`, `clashesOf`.
- Save the generated tags in the image params so "Dùng lại" (reuse) rebuilds the same image without calling the model again.
- Model down or slow → fall back to the dictionary draw; never block image generation.
