# Kiến trúc Tiên Hiệp Studio

Các khối giữa `<!-- gen:… -->` được sinh từ code (`app.json`, `ui/src/lib/transform.ts`, route trong `__init__.py`, tab trong
`App.tsx`, file userdata trong `comfy.ts`). Không sửa tay: chạy `pnpm arch` trong `ui/` (`pnpm build` cũng tự chạy). Test
`ui/src/lib/architecture.test.ts` fail khi tài liệu cũ so với code.

## Tổng quan

<!-- gen:overview -->
```mermaid
flowchart LR
  subgraph browser["Trình duyệt · /xianxia/ (ui/dist, React)"]
    tabs["Tab<br/>studio · random · characters · edit · upscale · vary · library · settings · comfy"]
    build["buildPrompt · lib/graph.ts<br/>form → graph API<br/>guardGraph lọc từ cấm"]
  end
  subgraph server["ComfyUI :8188"]
    routes["__init__.py<br/>GET /xianxia<br/>GET /xianxia/<br/>GET /xianxia/app.json<br/>GET /xianxia/minor_words.json<br/>POST /xianxia/delete<br/>GET /xianxia/progress<br/>GET /xianxia/models"]
    api["API gốc ComfyUI<br/>/prompt · /ws · /queue · /view<br/>/upload/image · /api/userdata"]
    run["Thực thi graph<br/>node core + Impact-Pack"]
  end
  appjson[("app.json<br/>33 field · 8 toggle · 3 chế độ<br/>60 node · 24 mục catalog")]
  minor[("config/minor_words.json<br/>từ cấm (vị thành niên)")]
  user[("user/default/<br/>xianxia_characters.json<br/>xianxia_defaults.json<br/>xianxia_favorites.json<br/>xianxia_history.json<br/>xianxia_presets.json<br/>xianxia_reveal.json<br/>xianxia_scenes.json<br/>xianxia_settings.json<br/>xianxia_tags.json")]
  models[("models/<br/>SemiRealMMv5.safetensors<br/>bbox/face_yolov8m.pt<br/>Hyper-SDXL-8steps-CFG-lora.safetensors")]
  out[("output/<br/>xianxia_app*.png")]
  remote["GPU khác (tuỳ chọn)<br/>pc/ · colab/"]
  appjson --> routes
  minor --> routes
  routes -- "cấu hình, models, progress, delete" --> tabs
  tabs --> build
  build -- "graph API" --> api
  api -- "ảnh, tiến độ (ws)" --> tabs
  user <-- "/api/userdata" --> api
  api --> run
  models --> run
  run --> out
  build -. "cùng graph, máy khác" .-> remote
```
<!-- /gen:overview -->

App không có node Python riêng. `__init__.py` chỉ phục vụ trang web và vài API nhỏ trên chính server ComfyUI (cùng origin,
không cần CORS). Mọi logic dựng graph nằm trong trình duyệt; ComfyUI chỉ nhận graph dạng API và chạy nó.

## Thành phần

| Ở đâu | Vai trò |
|---|---|
| `__init__.py` | Route `/xianxia/*`: trang web, `app.json`, `minor_words.json` (đọc lại mỗi request), danh sách model kèm họ model (đọc header safetensors), tiến độ job, xoá ảnh của app. Lúc khởi động xoá ảnh tải lên tạm cũ hơn 7 ngày. |
| `app.json` | Cấu hình mặc định: graph mẫu (`workflow`), field của form, toggle, chế độ, `stages` (tên bước trên thanh tiến độ), builder + catalog nhân vật / trang phục / bối cảnh, thang độ gợi cảm (`reveal`), negative khoá. |
| `config/minor_words.json` | Danh sách từ chặn (vị thành niên). App không chạy nếu file thiếu hoặc hỏng. |
| `ui/src/lib/graph.ts` | `buildPrompt`: giá trị form → graph API. Builder, mặc định, gộp cấu hình đã sửa. |
| `ui/src/lib/transform.ts` | Graph bắt đầu từ ảnh có sẵn (biến thể, phóng to): thêm node bằng code. |
| `ui/src/lib/reveal.ts` | Thang độ gợi cảm (bậc, trọng số) và bộ lọc từ cấm `guardGraph`. |
| `ui/src/lib/prompt.ts` | Đọc lại prompt thật của một graph (giá trị node, gộp tag trùng). |
| `ui/src/lib/comfy.ts` | Gọi API ComfyUI: queue, websocket, upload, userdata. |
| `ui/src/components/` | Các tab và trang Cài đặt. |
| `pc/`, `colab/` | Tuỳ chọn chạy GPU ở máy khác; app gửi cùng một graph sang đó. |
| `scripts/studio.zsh` | Lệnh `studio status / free / stop / restart`. |

## Ba lớp cấu hình

1. **Mặc định:** `app.json` trong repo. Chỉ sửa qua commit; app không bao giờ ghi vào file này.
2. **Người dùng chỉnh:** `ComfyUI/user/default/xianxia_*.json` qua API userdata của ComfyUI (trang Cài đặt, thư viện, lịch sử).
   Đè lên mặc định lúc tải trang, nên `git pull` không bao giờ conflict với chỉnh sửa của người dùng.
3. **Mỗi lần tạo ảnh:** giá trị form.

## Từ form tới graph: `buildPrompt`

1. Chép graph mẫu `app.json → workflow`.
2. Ghi giá trị field vào node đích (`targets`, dạng `node.input`).
3. Áp toggle: `set` / `remove` khi bật, `rewire` / `bypass` / `remove` khi tắt (bảng dưới).
4. Prompt gõ tay (`prompt_override`, `face_override`) thay prompt ghép.
5. Ảnh nguồn: `toUpscale` hoặc `toVariation` thêm node bằng code.
6. `reveal`: bậc, tag và trọng số độ gợi cảm, negative khoá.
7. `flattenPrompts`: ghép prompt dương thành chữ thường, bỏ tag trùng.
8. `applyModels`: checkpoint, VAE, LoRA người dùng chọn.
9. `guardGraph`: bước cuối, loại từ cấm khỏi mọi prompt dương và thêm khối chặn vào mọi negative, bất kể chữ đến từ đâu.

Mọi đường gửi job (tạo ảnh, sửa, biến thể, phóng to, ảnh minh hoạ, tab ComfyUI) đều đi qua hàm này.

## Graph

Mũi tên liền: link trong graph. Mũi tên chấm: link một toggle thêm vào khi bật / tắt. Không vẽ dây `model` / `clip` / `vae`:
chúng đi từ checkpoint (node 1) và LoRA tăng tốc (40) tới gần như mọi sampler, encoder và decoder. Nhóm theo toggle là các node chỉ tồn
tại khi toggle đó bật.

<!-- gen:workflow -->
```mermaid
flowchart LR
  subgraph g0["Model & sinh ảnh"]
    n1["1 · CheckpointLoaderSimple<br/>field: Model"]
    n6["6 · EmptyLatentImage"]
    n7["7 · KSampler<br/>Tạo ảnh"]
    n10["10 · VAEDecode"]
    n13["13 · SaveImage"]
    n40["40 · LoraLoaderModelOnly"]
  end
  subgraph g1["Prompt"]
    n4["4 · CLIPTextEncode"]
    n5["5 · CLIPTextEncode<br/>field: Negative"]
    n20["20 · PrimitiveInt<br/>field: Độ gợi cảm"]
    n21["21 · ComfyMathExpression"]
    n22["22 · ComfyMathExpression"]
    n23["23 · ImpactStringSelector"]
    n25["25 · StringFormat"]
    n26["26 · PrimitiveStringMultiline<br/>field: Nhân vật · style · khuôn mặt"]
    n27["27 · StringFormat"]
    n28["28 · PrimitiveStringMultiline<br/>field: Bối cảnh"]
    n29["29 · PrimitiveStringMultiline<br/>field: Bộ đồ"]
    n30["30 · StringFormat"]
    n47["47 · PrimitiveFloat<br/>Độ mạnh trọng số độ hở"]
    n60["60 · ComfyMathExpression<br/>Trọng số độ hở lượt đầu (giới hạn)"]
    n61["61 · StringFormat"]
    n62["62 · StringFormat<br/>Prompt lượt đầu (bố cục)"]
    n63["63 · CLIPTextEncode<br/>Positive lượt đầu"]
    n64["64 · CLIPTextEncode<br/>Negative lượt đầu"]
    n67["67 · StringFormat<br/>Prompt đầy đủ (hires, sửa mặt)"]
    n120["120 · PrimitiveStringMultiline<br/>Số người (field girls)"]
  end
  subgraph g2["Hires fix ×1.5 · toggle hires"]
    n8["8 · LatentUpscaleBy<br/>field: Hires phóng to"]
    n9["9 · KSampler<br/>Hires fix"]
  end
  subgraph g3["Sửa mặt (FaceDetailer) · toggle face"]
    n11["11 · UltralyticsDetectorProvider"]
    n12["12 · FaceDetailer<br/>Sửa mặt"]
  end
  subgraph g4["Hoàn thiện từ ảnh nháp · toggle draft"]
    n31["31 · LoadImage<br/>field: Ảnh nháp"]
    n32["32 · VAEEncode"]
  end
  subgraph g5["Sửa vùng tô · toggle edit"]
    n80["80 · LoadImage<br/>field: Ảnh cần sửa"]
    n81["81 · GrowMask"]
    n82["82 · PrimitiveStringMultiline<br/>field: Mô tả vùng sửa"]
    n83["83 · StringFormat"]
    n84["84 · InpaintModelConditioning"]
    n85["85 · KSampler<br/>Sửa vùng tô"]
    n86["86 · ImageCompositeMasked<br/>field: Vị trí vùng cắt x, Vị trí vùng cắt y"]
    n87["87 · LoadImageMask<br/>field: Vùng tô"]
    n88["88 · LoadImage<br/>field: Ảnh gốc (để ghép lại)"]
    n89["89 · ImageScale<br/>field: Rộng khi vẽ, Cao khi vẽ"]
    n90["90 · MaskToImage"]
    n91["91 · ImageScale<br/>field: Rộng khi vẽ, Cao khi vẽ"]
    n92["92 · ImageToMask"]
    n93["93 · ImageScale<br/>field: Rộng vùng cắt, Cao vùng cắt"]
    n94["94 · PrimitiveStringMultiline"]
    n95["95 · ImageBlur"]
    n96["96 · ImageToMask"]
  end
  subgraph g6["Biến thể · toVariation"]
    n100["100 · LoadImage"]
    n101["101 · ImageScale"]
    n102["102 · VAEEncode"]
    n103["103 · StringFormat"]
  end
  subgraph g7["Phóng to · toUpscale"]
    n110["110 · LoadImage"]
    n111["111 · UpscaleModelLoader"]
    n112["112 · ImageUpscaleWithModel<br/>Phóng to (ESRGAN)"]
    n113["113 · ImageScale"]
    n114["114 · ImpactMakeTileSEGS"]
    n115["115 · DetailerForEach<br/>Thêm chi tiết"]
    n116["116 · CLIPTextEncode"]
  end
  n100 --> n101
  n101 --> n102
  n28 --> n103
  n111 --> n112
  n110 --> n112
  n112 --> n113
  n113 --> n114
  n113 --> n115
  n114 --> n115
  n116 --> n115
  n5 --> n115
  n67 --> n4
  n63 --> n7
  n64 --> n7
  n6 --> n7
  n7 --> n8
  n4 --> n9
  n5 --> n9
  n8 --> n9
  n9 --> n10
  n10 --> n12
  n4 --> n12
  n5 --> n12
  n11 --> n12
  n30 --> n12
  n12 --> n13
  n20 --> n21
  n20 --> n22
  n47 --> n22
  n21 --> n23
  n26 --> n25
  n29 --> n25
  n28 --> n25
  n120 --> n25
  n23 --> n27
  n22 --> n27
  n26 --> n30
  n31 --> n32
  n22 --> n60
  n23 --> n61
  n60 --> n61
  n25 --> n62
  n61 --> n62
  n62 --> n63
  n25 --> n67
  n27 --> n67
  n87 --> n81
  n82 --> n83
  n67 --> n83
  n4 --> n84
  n5 --> n84
  n89 --> n84
  n92 --> n84
  n84 --> n85
  n88 --> n86
  n93 --> n86
  n96 --> n86
  n80 --> n89
  n81 --> n90
  n90 --> n91
  n91 --> n92
  n10 --> n93
  n90 --> n95
  n95 --> n96
  n7 -. "hires tắt" .-> n10
  n10 -. "face tắt" .-> n13
  n32 -. "draft bật" .-> n8
  n83 -. "edit bật" .-> n4
  n85 -. "edit bật" .-> n10
  n86 -. "edit bật" .-> n13
  n94 -. "edit_ctx tắt" .-> n83
```
<!-- /gen:workflow -->

### Toggle

<!-- gen:toggles -->
| Toggle | Tên | Mặc định | Cần giá trị | Khi bật | Khi tắt |
|---|---|---|---|---|---|
| `hires` | Hires fix ×1.5 | bật | — | — | bỏ node 8–9; nối lại 10.samples |
| `face` | Sửa mặt (FaceDetailer) | bật | — | — | bỏ node 11–12; nối lại 13.images |
| `turbo` | Tăng tốc (LoRA) | bật | — | đặt 7, 9, 12, 85 (steps, sampler_name, scheduler) | bỏ qua 40 |
| `draft` | Hoàn thiện từ ảnh nháp | bật | `draft_image` | bỏ node 7, 60–64; đặt 8 (samples) | bỏ node 31–32 |
| `edit` | Sửa vùng tô | bật | `edit_image` | bỏ node 6–9, 11–12, 31–32, 60–64; đặt 4, 10, 13 (text, samples, images) | bỏ node 80–96 |
| `edit_ctx` | Sửa ảnh: dùng prompt gốc | bật | — | bỏ node 94 | nối lại 83.values.b |
| `candid` | Không nhìn ống kính | tắt | — | đặt 30 (f_string) | — |
| `reveal` | Thêm tag độ hở | bật | — | — | nối lại 67.f_string, 62.f_string |
<!-- /gen:toggles -->

### Node id đang dùng

<!-- gen:ids -->
| Nhóm | Node id |
|---|---|
| Model & sinh ảnh | 1, 6–7, 10, 13, 40 |
| Prompt | 4–5, 20–23, 25–30, 47, 60–64, 67, 120 |
| Hires fix ×1.5 · toggle hires | 8–9 |
| Sửa mặt (FaceDetailer) · toggle face | 11–12 |
| Hoàn thiện từ ảnh nháp · toggle draft | 31–32 |
| Sửa vùng tô · toggle edit | 80–96 |
| Biến thể · toVariation | 100–103 |
| Phóng to · toUpscale | 110–116 |
<!-- /gen:ids -->

Thêm node:

- **Node có sẵn trong mọi graph:** thêm vào `app.json → workflow`. Chọn id ở một dải còn trống, cách xa các dải trên (ví dụ bắt
  đầu ở bội số của 10), để các thay đổi song song không trùng id.
- **Node chỉ có ở một tính năng:** cho vào `off.remove` của toggle đó, graph sẽ tự gỡ khi tắt.
- **Node dựng từ ảnh có sẵn:** thêm bằng code trong `transform.ts`.
- Sampler nào cần hiện trên thanh tiến độ thì thêm id vào `stages`.
- Sau đó chạy `pnpm vitest run`: `toggles.test.ts` kiểm tra mọi tổ hợp toggle × mọi kiểu job không để lại link tới node đã gỡ.

## An toàn nội dung

`guardGraph` (`reveal.ts`) chạy trên graph đã dựng xong, nên bao luôn chữ không đi qua form (catalog, `app.json`, transform).
Danh sách từ ở `config/minor_words.json`; app kiểm tra file lúc tải trang và không chạy nếu file hỏng. Xem thêm
[MIEN_TRU_TRACH_NHIEM.md](MIEN_TRU_TRACH_NHIEM.md).

## Kiểm tra

```bash
cd ui
pnpm vitest run   # test, gồm cả kiểm tra ARCHITECTURE.md còn khớp code
pnpm arch         # sinh lại các khối gen trong ARCHITECTURE.md
pnpm build        # tsc + build ui/dist + docs
```
