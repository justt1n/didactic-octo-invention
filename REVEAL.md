# Thang "Độ gợi cảm" (reveal)

Tài liệu bàn giao cho phần chọn mức độ hở trong Tiên Hiệp Studio: mức người dùng chọn được biến thành tag và trọng số nào, các con số nằm ở đâu, và muốn thêm bậc thì sửa gì.

## Các file liên quan

| File | Vai trò |
|---|---|
| `app.json` → khối `reveal` | Bậc **mặc định** (`tiers`: tên, đến mức, tag) và trọng số. Sửa xong chỉ cần tải lại trang, không cần build. |
| `user/default/xianxia_reveal.json` | Bậc đã sửa trong **Cài đặt → Bậc độ gợi cảm**. Nếu file này có, nó thay `reveal.tiers` của `app.json`. Xoá file (nút "Khôi phục mặc định") để quay về mặc định. |
| `app.json` → field `level` | Thanh trượt: `max` là đầu thang (120). |
| `app.json` → field `reveal_gain` | Độ mạnh trọng số, mặc định 0.5. |
| `ui/src/lib/reveal.ts` | Class `RevealScale`, nơi duy nhất chứa logic, và `revealErrors` để kiểm tra danh sách bậc. UI và graph đều đọc qua đây. |
| `ui/src/components/RevealEditor.tsx` | Trình sửa bậc trong trang Cài đặt. |
| `ui/src/lib/reveal.test.ts` | Test toàn bộ mapping. Đổi config thì chạy lại test này. |

## Mapping hiện tại

Thang chạy từ 1 đến 120, mỗi bậc rộng 12 mức. Bậc cao nhất hiện nay là 61–72, quanh mức 70; các mức 73–120 để trống, đủ chỗ cho 4 bậc thêm sau. Khi chưa có bậc mới, các mức đó vẫn dùng bậc 5 và chỉ có trọng số tăng, cho tới khi chạm trần.

| Bậc | Mức | Tên | Tag |
|---|---|---|---|
| 0 | 1–12 | Kín đáo | fully clothed, modest, high collar |
| 1 | 13–24 | Chuẩn · hở vai | bare shoulders, collarbone, loose collar, … |
| 2 | 25–36 | Xẻ sâu · xẻ tà | deep plunging neckline, cleavage, high side slit, … |
| 3 | 37–48 | Xuyên thấu · hở eo | see-through fabric, sheer silk, sideboob, bare midriff, … |
| 4 | 49–60 | Tuột áo · hở lưng | clothes slipping off shoulders, falling robe, underboob, … |
| 5 | 61–72 (và mọi mức trên) | Gần như thiếu vải | barely clothed, revealing outfit, bare hips, … |

Mỗi bậc có `to` là mức cuối; bậc kế tiếp bắt đầu từ `to + 1`. `to` của bậc cuối chỉ là khoảng thiết kế: mọi mức cao hơn vẫn thuộc bậc cuối. Ngưỡng chuyển bậc (`RevealScale.thresholds`) là `to` của mọi bậc trừ bậc cuối, hiện là `[12, 24, 36, 48, 60]`: mức 24 thuộc bậc 1, mức 25 thuộc bậc 2.

Nút bậc trong UI nhảy tới giữa khoảng thiết kế (`RevealScale.pick`): bậc 5 nhảy tới 67.

### Trọng số

```
trọng số   = min(max_weight, max(0.1, 1 + (mức − pivot) × độ mạnh / 100))
lượt đầu   = min(trọng số, base_cap)
```

Với cấu hình hiện tại (`pivot` 20, `max_weight` 1.3, `base_cap` 1.2, độ mạnh 0.5):

| Mức | 1 | 20 | 40 | 60 | 80 | 100 | 120 |
|---|---|---|---|---|---|---|---|
| Hires + sửa mặt | 0.91 | 1.0 | 1.1 | 1.2 | 1.3 | 1.3 | 1.3 |
| Lượt đầu (bố cục) | 0.91 | 1.0 | 1.1 | 1.2 | 1.2 | 1.2 | 1.2 |

Lý do có trần:
- **`max_weight` 1.3:** với SDXL, khi một cụm tag có trọng số vượt khoảng 1.3–1.4 thì ảnh bắt đầu cháy màu, da bết và vải nhòe. Lỗi này nặng hơn ở bước hires.
- **`base_cap` 1.2:** lượt đầu quyết định bố cục, tư thế và bối cảnh. Giữ trọng số thấp ở lượt này để tag hở không lấn át góc máy và cảnh. Lượt hires và sửa mặt mới áp đủ trọng số.

Muốn mỗi bậc hở hơn thì sửa **tag** của bậc đó. Đẩy trọng số lên không phải cách đúng.

## Chuỗi node trong workflow

```
level (field) ──► 20 PrimitiveInt
                   ├─► 21 ComfyMathExpression  tier  = Σ int(a > ngưỡng)
                   │        └─► 23 ImpactStringSelector  chọn dòng tag theo tier (mỗi bậc một dòng)
                   └─► 22 ComfyMathExpression  trọng số (a = mức, b = độ mạnh)
reveal_gain ─────► 47 PrimitiveFloat ──► 22.b

23 + 22 ──► 27 "(tag:trọng số)" ──► 67 "{tag}, {prompt}" ──► 4  positive hires + sửa mặt
22 ──► 60 min(a, base_cap) ──► 61 "(tag:trọng số)" ──► 62 "{tag}, {prompt}" ──► 63 positive lượt đầu
```

- Cụm tag hở được đặt **đầu** prompt (node 62, 67). Nếu đặt sau prompt chính, vốn dài hơn 77 token, cụm này rơi vào khúc CLIP sau và gần như mất tác dụng.
- Node 21, 22, 60 và `23.strings` được `RevealScale.applyTo` **ghi lại mỗi lần gen** từ danh sách bậc đang dùng. Không cần sửa tay trong workflow. Test sẽ kiểm tra bản trong `app.json` khớp với bản sinh ra.
- Tag của mỗi bậc được gộp thành **một dòng**: dấu xuống dòng trong tag bị đổi thành dấu cách. Nếu không, `ImpactStringSelector` sẽ hiểu thành nhiều bậc và chọn lệch cho mọi bậc phía sau.

## Negative khoá

Mọi negative (node 5 và 64) đều được nối thêm, ở **cuối**, sau mọi giá trị trong form, với cùng trọng số với cụm tag hở của lượt đó:
1. **Danh sách chặn vị thành niên.** Danh sách từ nằm ở `config/minor_words.json` (mục `negative` = khối negative luôn thêm vào), đọc lại mỗi lần tải trang; không có trong `app.json` hay giao diện.
2. **`negative_locked.text` trong `app.json`**: danh sách thêm, tuỳ chọn, giao diện không sửa được. **Hiện đang rỗng**, nên app không có lớp chặn nội dung lộ liễu nào; mức hở do thang độ gợi cảm quyết định.

Trước khi gửi sang ComfyUI, `RevealScale.applyTo` còn:
- **Lọc prompt dương** (mọi ô văn bản trừ negative, và tag các bậc): đổi `_` thành dấu cách, xoá cú pháp wildcard `{ } |`, rồi loại các từ liên quan tới vị thành niên (`MINOR_WORDS`: loli, shota, teen, child, toddler, baby, schoolgirl, "12 years old"...). Trình sửa bậc và trình sửa Giá trị mặc định báo lỗi nếu có các từ này.
- **Lọc negative**: xoá adult, mature, woman, women, grown, để negative không triệt tiêu "mốc người lớn" (`mature female, adult woman`) ở prompt chính (node 25), prompt sửa mặt (node 30), prompt style (node 94, `STYLE_PROMPT`).

Xem thêm `MIEN_TRU_TRACH_NHIEM.md`.

## Thêm hoặc sửa bậc

**Cách thường dùng:** trên giao diện, vào **Cài đặt → Bậc độ gợi cảm** (hướng dẫn cho người dùng: `HUONG_DAN_THEM_BAC.md`). Bản sửa được lưu ở `user/default/xianxia_reveal.json`, qua userdata API của ComfyUI.

**Đổi mặc định khi phát hành:** sửa `reveal.tiers` trong `app.json`, mỗi bậc là `{ "label", "to", "tags" }`, rồi chạy test:

```bash
cd ui && npx vitest run
```

Quy tắc kiểm tra, dùng chung cho cả trình sửa lẫn lúc nạp app (`revealErrors`):
- có ít nhất 2 bậc;
- bậc nào cũng có tên và tag;
- `to` là số nguyên, tăng dần, và không vượt `max` của field `level`.

Nếu `app.json` sai, app báo lỗi khi mở. Nếu bản đã sửa trong `user/` không còn hợp lệ (ví dụ thang bị thu ngắn), app bỏ qua bản đó, dùng mặc định, và hiện cảnh báo.

Các thay đổi khác (chỉ trong `app.json`):

| Muốn | Sửa |
|---|---|
| Mở rộng thang | `max` của field `level` |
| Mức nào cho trọng số 1.0 | `reveal.pivot` |
| Tag ăn nhanh hay chậm theo mức | `default` của field `reveal_gain` |
| Trần trọng số | `reveal.max_weight`, `reveal.base_cap` |
