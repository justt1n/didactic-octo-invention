/** Terms of use shown in Settings; the same text is in MIEN_TRU_TRACH_NHIEM.md for the handover. */
export function Disclaimer() {
  return (
    <section className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4" aria-labelledby="disclaimer-title">
      <h2 id="disclaimer-title" className="font-medium">
        Miễn trừ trách nhiệm
      </h2>
      <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
        <li>
          Ảnh do mô hình AI tạo ra từ prompt và cấu hình người dùng nhập. Người dùng chịu toàn bộ trách nhiệm về nội dung đã tạo, cách sử
          dụng và phân phối, và việc tuân thủ pháp luật nơi mình sinh sống cũng như giấy phép của model và quy định của nơi đăng tải.
        </li>
        <li>Nhân vật luôn là người trưởng thành, hư cấu. Nội dung liên quan tới trẻ vị thành niên luôn bị chặn, giao diện không có nút tắt.</li>
        <li>
          Không dùng app để tạo ảnh người thật có thể nhận dạng (kể cả qua ảnh tham chiếu khuôn mặt) khi chưa có sự đồng ý của họ, để mạo
          danh hay bôi nhọ.
        </li>
        <li>
          Phần mềm được cung cấp nguyên trạng. Bên phát triển không chịu trách nhiệm về nội dung do người dùng tạo, hay về các thay đổi
          người dùng tự thực hiện với mã nguồn, cấu hình hoặc workflow (kể cả trong tab ComfyUI).
        </li>
      </ul>
    </section>
  )
}
