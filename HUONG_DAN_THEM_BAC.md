# Thêm hoặc sửa bậc "Độ gợi cảm" — hướng dẫn nhanh

Mọi thao tác đều làm trên giao diện, không cần mở file.

Mở app tại `http://127.0.0.1:8188/xianxia/`, chọn **Cài đặt** ở góc trái dưới, rồi kéo xuống mục **Bậc độ gợi cảm**.

## Mỗi bậc là một ô gồm 3 phần

| Phần | Ý nghĩa |
|---|---|
| **Tên bậc** | Chữ hiện trên nút chọn mức, ví dụ "Kín đáo". |
| **Đến mức** | Mức cuối của bậc này. Bậc chạy từ sau mức cuối của bậc trước tới số này. Bậc cuối cùng áp cho mọi mức cao hơn. |
| **Tag** | Các từ thêm vào prompt khi chọn bậc này, cách nhau bằng dấu phẩy. |

Thang có 120 mức, mỗi bậc rộng 12. Hiện có 6 bậc, dùng hết mức 1 đến 72. Các mức **73–120 còn trống**, đủ cho 4 bậc nữa, "đến mức" lần lượt là 84, 96, 108 và 120.

## Thêm một bậc

1. Bấm **Thêm bậc**. Một ô mới hiện ra cuối danh sách, "đến mức" đã điền sẵn (ví dụ 84).
2. Điền **tên bậc** và **tag**.
3. Bấm **Lưu**.

Thay đổi có hiệu lực ngay, và áp cho mọi trình duyệt dùng máy này. Vào **Tạo ảnh → ô Độ gợi cảm** sẽ thấy nút bậc mới.

## Sửa hoặc xoá

- Sửa trực tiếp tên, mức hoặc tag trong ô, rồi bấm **Lưu**.
- Bấm biểu tượng thùng rác để xoá một bậc. Luôn phải còn ít nhất 2 bậc.
- **Bỏ thay đổi**: huỷ những gì vừa sửa mà chưa lưu.
- **Khôi phục mặc định**: bỏ toàn bộ bản đã sửa và quay về 6 bậc gốc của app.

## Khi nút Lưu bị mờ

Dòng chữ đỏ phía trên các nút cho biết lỗi nằm ở đâu, ví dụ:
- `Bậc 6: chưa có tag.`
- `Bậc 6: "đến mức" phải lớn hơn bậc trước (72).`
- `Bậc 6: "đến mức" vượt thang (120).`

Sửa đúng chỗ đó là nút Lưu bấm được.

## Mẹo

- Muốn bậc hở hơn thì sửa **tag**. Kéo mức cao hơn không giúp gì: từ mức 80 trở đi trọng số đã chạm trần 1.3 để ảnh không cháy màu.
- Trước khi lưu, nên tạo vài ảnh thử với cùng một seed ở bậc vừa sửa để so sánh.
- Danh sách chặn (nội dung cấm) luôn được áp ở mọi bậc, và không sửa trên giao diện.
- Chi tiết kỹ thuật nằm trong `REVEAL.md`.

## Giá trị mặc định (negative, CFG, khung ảnh…)

Cũng trong **Cài đặt**, mục **Giá trị mặc định** dùng để đổi giá trị mà form mới bắt đầu, gồm:
- prompt nhân vật, bộ đồ, bối cảnh và negative;
- độ gợi cảm, độ mạnh trọng số, khung ảnh;
- các thông số nâng cao (steps, CFG, hires, sửa mặt);
- các công tắc hires, sửa mặt, tăng tốc.

1. Chỉnh giá trị cần đổi. Ô nào khác mặc định của app sẽ có dòng "Khác mặc định của app" bên dưới.
2. Bấm **Lưu**. Thay đổi áp cho mọi trình duyệt. Ô nào người dùng đã tự sửa trong form thì vẫn giữ bản của họ.
3. **Khôi phục mặc định** quay về giá trị gốc của app.

Không sửa được ở đây:
- tên file model;
- seed;
- danh sách chặn, vốn luôn được nối vào cuối negative.

Giá trị nằm ngoài khoảng cho phép (ví dụ steps quá lớn) sẽ báo đỏ và không lưu được.
