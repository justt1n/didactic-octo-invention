# Disclaimer — Tiên Hiệp Studio

The app shows the same terms, in Vietnamese, at the top of its **Cài đặt** (Settings) page.

1. **Responsibility for content.** Images are made by an AI model from the prompts and settings the user enters. The user is
   fully responsible for:
   - the content they create;
   - how that content is used and shared;
   - complying with the law where they live, the licenses of the models (SemiRealMMv5 / Illustrious and any LoRAs used) and
     the rules of wherever they post it.
2. **Adults only.** Characters are always fictional adults. Content related to minors is always blocked by default: the
   filter lives in the code and its own config file, not in `app.json`, and the UI has no switch to turn it off. It is a word
   list, not an image classifier: it cannot catch every phrasing, and it does not apply to graphs sent straight to the
   ComfyUI API or to modified source code.
3. **Real people.** Do not use the app to make images of identifiable real people without their consent. This includes using
   a reference photo of a face. Do not use it to impersonate or defame anyone.
4. **As is.** The software is provided as is, without warranty. The developers are not responsible for:
   - content users create;
   - changes users make to the source code, `app.json`, the workflow or settings, including graphs run directly in the
     ComfyUI tab (that tab is outside the app's filters).

## Built-in filters

| Layer | Where | Can it be changed? |
|---|---|---|
| Minor-content block: the `negative` list added to every negative prompt, blocked words removed from every positive prompt of the final graph (`guardGraph`), adult anchors that a negative cannot cancel | Word list: `config/minor_words.json` (read on every page load); logic: `ui/src/lib/reveal.ts` | Not in `app.json` or the UI. Only by editing the file. If the file is missing or broken the app does not run. |
| Extra locked negative (optional; currently only blocks multi-person images / character sheets, **not** explicit content) | `app.json` → `negative_locked.text` | Not from the UI. |
| Default negative | Settings → Default values | Yes. |

Blocked words in tier tags or default prompts are reported as errors when saving. Every graph the app sends to ComfyUI
(generate, edit, variation, upscale, preview images) goes through a final filter: blocked words are removed from every
positive prompt, whether they came from the form, the catalog or `app.json`.
