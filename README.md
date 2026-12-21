# Tiên Hiệp Studio

Giao diện web tạo ảnh nhân vật tiên hiệp (2.5D, SDXL) chạy trên ComfyUI. Chọn nhân vật, trang phục, bối cảnh bằng form; app dựng
graph ComfyUI rồi gửi đi. Có thêm sửa vùng tô (inpaint), biến thể, phóng to, thư viện ảnh.

App không thêm node Python nào: `__init__.py` chỉ phục vụ trang web ở `/xianxia/` và vài API nhỏ, phần tạo ảnh dùng node gốc
của ComfyUI và Impact-Pack.

## Cần có

- [ComfyUI](https://github.com/comfyanonymous/ComfyUI), đã thử ở commit `dd79c643`. Bản cũ hơn có thể thiếu các node
  `ComfyMathExpression`, `StringFormat`, `PrimitiveStringMultiline`.
- [ComfyUI-Impact-Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack) và
  [ComfyUI-Impact-Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack) (FaceDetailer, nhận diện mặt).
- Model (repo không kèm model nào, tự tải và tự tuân thủ giấy phép của từng model):

| File | Thư mục trong `ComfyUI/models/` | Ghi chú |
|---|---|---|
| Một checkpoint SDXL, mặc định `SemiRealMMv5.safetensors` | `checkpoints/` | Chọn checkpoint khác ở trang Cài đặt |
| `face_yolov8m.pt` ([Bingsu/adetailer](https://huggingface.co/Bingsu/adetailer)) | `ultralytics/bbox/` | Sửa mặt |
| `Hyper-SDXL-8steps-CFG-lora.safetensors` ([ByteDance/Hyper-SD](https://huggingface.co/ByteDance/Hyper-SD)) | `loras/` | Chế độ tăng tốc |
| `RealESRGAN_x4plus.pth`, `RealESRGAN_x4plus_anime_6B.pth` ([Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/releases)) | `upscale_models/` | Tab Phóng to |

## Cài đặt

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/justt1n/didactic-octo-invention.git xianxia_app
cd .. && python main.py
```

Mở <http://127.0.0.1:8188/xianxia/>. Trên Mac Apple Silicon nên thêm `--use-pytorch-cross-attention` (nhanh hơn khoảng 11–17%).

Giao diện đã build sẵn trong `ui/dist`, không cần Node.js để chạy.

Lệnh tắt cho zsh: `studio status | free | stop | restart` (bật/tắt server, giải phóng RAM model đang chiếm mà không cần tắt).
Cách cài và tuỳ chỉnh: [scripts/studio.zsh](scripts/studio.zsh).

## Kiến trúc

Sơ đồ tổng quan, graph workflow, bảng toggle và dải node id: [ARCHITECTURE.md](ARCHITECTURE.md). Các sơ đồ được sinh từ code
nên luôn khớp với bản hiện tại.

## Cấu hình

- `app.json`: cấu hình mặc định (graph, field, toggle, catalog nhân vật / trang phục / bối cảnh, thang độ gợi cảm). Đọc lại mỗi
  lần tải trang, không cần build.
- Những gì người dùng chỉnh trong trang Cài đặt được lưu ở `ComfyUI/user/default/xianxia_*.json`, không ghi vào `app.json`, nên
  `git pull` không bị đè.
- `config/minor_words.json`: danh sách từ chặn liên quan tới trẻ vị thành niên. Đọc lại mỗi lần tải trang như `app.json`;
  file hỏng thì app báo lỗi và không chạy.
- Thang độ gợi cảm: [REVEAL.md](REVEAL.md), [HUONG_DAN_THEM_BAC.md](HUONG_DAN_THEM_BAC.md).

## Phát triển giao diện

```bash
cd ui
pnpm install
pnpm dev          # dev server, gọi API của ComfyUI đang chạy
pnpm vitest run   # test
pnpm build        # build lại ui/dist; commit ui/dist cùng thay đổi
```

## Chạy GPU ở máy khác (tuỳ chọn)

- `pc/`: biến một PC Windows có GPU NVIDIA trong mạng LAN thành máy tạo ảnh (`pc/serve.sh` trên Mac, `setup.ps1` trên PC).
  ComfyUI trên PC lắng nghe `0.0.0.0` và **không có mật khẩu**: mọi máy trong LAN đều gọi được API của nó. Chỉ dùng trong mạng tin cậy.
- `colab/`: chạy ComfyUI trên Google Colab, mở ra ngoài qua Cloudflare Tunnel. URL tunnel là **công khai, không có mật khẩu**:
  ai có URL đều chạy được job, tải file lên và xem ảnh. Đừng chia sẻ URL, tắt runtime khi xong. Tự kiểm tra điều khoản sử dụng
  của Colab với gói bạn đang dùng.

## An toàn nội dung

Đọc [MIEN_TRU_TRACH_NHIEM.md](MIEN_TRU_TRACH_NHIEM.md) trước khi dùng. Tóm tắt: chỉ nhân vật người trưởng thành, hư cấu; mọi graph
app gửi đi đều qua bước lọc từ liên quan tới trẻ vị thành niên (danh sách ở `config/minor_words.json`, sửa xong tải lại
trang là có hiệu lực; logic ở `ui/src/lib/reveal.ts` → `guardGraph`). Đây là bộ lọc theo danh
sách từ, không phải bộ phân loại ảnh, và không áp dụng cho graph tự chạy trong tab ComfyUI.

## Giấy phép

[GPL-3.0](LICENSE), giống ComfyUI.
