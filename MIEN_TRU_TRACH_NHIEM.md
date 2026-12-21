# Miễn trừ trách nhiệm — Tiên Hiệp Studio

Nội dung này cũng hiện ở đầu trang **Cài đặt** trong app.

1. **Trách nhiệm về nội dung.** Ảnh do mô hình AI tạo ra từ prompt và cấu hình mà người dùng nhập. Người dùng chịu toàn bộ trách nhiệm về:
   - nội dung đã tạo;
   - cách sử dụng và phân phối nội dung đó;
   - việc tuân thủ pháp luật nơi mình sinh sống, giấy phép của model (SemiRealMMv5 / Illustrious và các LoRA đi kèm) và quy định của nơi đăng tải.
2. **Chỉ người trưởng thành.** Nhân vật luôn là người trưởng thành, hư cấu. Nội dung liên quan tới trẻ vị thành niên luôn bị chặn theo mặc định: bộ lọc nằm trong mã nguồn, không có trong cấu hình và giao diện không có nút tắt. Đây là bộ lọc theo danh sách từ, không phải bộ phân loại ảnh: nó không bắt được mọi cách diễn đạt, và không áp dụng cho graph gửi thẳng tới API của ComfyUI hoặc mã nguồn đã bị sửa.
3. **Người thật.** Không dùng app để tạo ảnh người thật có thể nhận dạng khi chưa có sự đồng ý của họ. Điều này áp dụng cả khi dùng ảnh tham chiếu khuôn mặt. Không dùng app để mạo danh hay bôi nhọ người khác.
4. **Nguyên trạng.** Phần mềm được cung cấp nguyên trạng, không kèm bảo đảm. Bên phát triển không chịu trách nhiệm về:
   - nội dung do người dùng tạo;
   - các thay đổi người dùng tự thực hiện với mã nguồn, `app.json`, workflow hoặc cài đặt, kể cả các graph chạy trực tiếp trong tab ComfyUI (tab này nằm ngoài các lớp chặn của app).

## Các lớp chặn có sẵn

| Lớp | Nằm ở đâu | Sửa được không |
|---|---|---|
| Chặn nội dung vị thành niên (mục `negative` thêm vào mọi negative + loại từ cấm khỏi mọi prompt dương của graph cuối cùng (`guardGraph`) + mốc người lớn không bị negative triệt tiêu) | Danh sách từ: `config/minor_words.json` (đọc mỗi lần tải trang); logic: `ui/src/lib/reveal.ts` | Không có trong `app.json` hay giao diện. Chỉ đổi được bằng cách sửa file. File thiếu hoặc hỏng thì app không chạy. |
| Negative khoá thêm (tuỳ chọn; hiện chỉ chặn ảnh nhiều người / character sheet, **không** chặn nội dung lộ liễu) | `app.json` → `negative_locked.text` | Không sửa được từ giao diện. |
| Negative mặc định | Cài đặt → Giá trị mặc định | Có. |

Từ cấm trong tag bậc hoặc trong prompt mặc định sẽ bị báo lỗi khi lưu. Mọi graph app gửi sang ComfyUI (tạo ảnh, sửa ảnh, biến thể, phóng to, ảnh minh hoạ) đều đi qua một bước lọc cuối: từ cấm bị loại khỏi mọi prompt dương, dù nó đến từ form, catalog hay `app.json`.
