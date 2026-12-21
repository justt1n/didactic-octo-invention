# Lệnh `studio`: bật / tắt / restart ComfyUI chạy Tiên Hiệp Studio và giải phóng RAM nó chiếm, từ bất kỳ terminal nào.
#
# Cài (zsh; macOS, Linux cần lsof): thêm một dòng vào ~/.zshrc rồi mở terminal mới (hoặc `source ~/.zshrc`):
#
#   source ~/code/ComfyUI/custom_nodes/xianxia_app/scripts/studio.zsh
#
# Dùng:
#
#   studio status        đang chạy không, pid, RAM đang chiếm, số job trong hàng đợi
#   studio free          gỡ model khỏi RAM / GPU và xoá cache kết quả node, không cần tắt server.
#                        Ảnh kế tiếp chậm hơn vài giây vì phải nạp lại model.
#   studio stop [-f]     tắt server: trả lại toàn bộ RAM
#   studio restart [-f]  tắt server nếu đang chạy, rồi bật lại ngay trong terminal này (Ctrl+C để tắt)
#
#   -f: vẫn tắt khi hàng đợi còn job (các job đó sẽ mất). Không có -f thì lệnh từ chối.
#
# Cache trên đĩa không cần dọn tay: ComfyUI xoá temp/ mỗi lần khởi động, app xoá ảnh tải lên tạm
# (input/xianxia/tmp) cũ hơn 7 ngày. output/ là ảnh đã tạo, không phải cache.
#
# Tuỳ chỉnh bằng biến môi trường (đặt trước dòng source):
#   STUDIO_PORT    cổng, mặc định 8188
#   STUDIO_ARGS    cờ cho main.py, mặc định "--preview-method latent2rgb --use-pytorch-cross-attention"
#                  (cờ sau nhanh hơn 11–17% trên Mac Apple Silicon)
#   STUDIO_PYTHON  python của ComfyUI, mặc định venv/bin/python trong thư mục ComfyUI

# ComfyUI = 3 cấp trên thư mục chứa file này (scripts -> xianxia_app -> custom_nodes -> ComfyUI)
_STUDIO_COMFY=${${(%):-%x}:A:h:h:h:h}

_studio_pid() { lsof -tiTCP:${STUDIO_PORT:-8188} -sTCP:LISTEN 2>/dev/null }

# RAM thật của tiến trình (gồm cả bộ nhớ GPU trên Mac), ví dụ "5321M"
_studio_mem() {
  if [[ $OSTYPE == darwin* ]]; then top -l 1 -pid $1 -stats mem 2>/dev/null | tail -1
  else echo "$(( $(ps -o rss= -p $1) / 1024 ))M"; fi
}

_studio_jobs() {
  curl -s --max-time 3 http://127.0.0.1:${STUDIO_PORT:-8188}/queue |
    python3 -c 'import json,sys; q=json.load(sys.stdin); print(len(q["queue_running"]) + len(q["queue_pending"]))' 2>/dev/null
}

studio() {
  local port=${STUDIO_PORT:-8188} pid jobs before
  pid=$(_studio_pid)
  case "$1" in
    status)
      if [[ -z $pid ]]; then echo "ComfyUI chưa chạy (cổng $port)."; return; fi
      echo "Đang chạy: pid ${=pid}, RAM $(_studio_mem $pid), ${$(_studio_jobs):-?} job trong hàng đợi, http://127.0.0.1:$port/xianxia/"
      ;;
    free)
      if [[ -z $pid ]]; then echo "ComfyUI chưa chạy, không có gì để giải phóng."; return; fi
      before=$(_studio_mem $pid)
      curl -s --max-time 5 -X POST -H 'Content-Type: application/json' -d '{"unload_models": true, "free_memory": true}' \
        http://127.0.0.1:$port/free >/dev/null || { echo "Không gọi được /free."; return 1; }
      jobs=$(_studio_jobs)
      if (( ${jobs:-0} > 0 )); then
        echo "Đã yêu cầu giải phóng; đang có $jobs job nên RAM được trả sau khi job hiện tại xong."
      else
        sleep 3
        echo "RAM: $before -> $(_studio_mem $pid)"
      fi
      ;;
    stop | restart)
      if [[ -n $pid ]]; then
        jobs=$(_studio_jobs)
        if (( ${jobs:-0} > 0 )) && [[ $2 != -f ]]; then
          echo "Đang có $jobs job trong hàng đợi. Chạy 'studio $1 -f' để vẫn tắt (các job đó sẽ mất)."
          return 1
        fi
        echo "Tắt ComfyUI (pid ${=pid}, RAM $(_studio_mem $pid))..."
        kill ${=pid}
        for _ in {1..20}; do [[ -z $(_studio_pid) ]] && break; sleep 0.5; done
        if [[ -n $(_studio_pid) ]]; then kill -9 ${=pid}; sleep 1; fi
      elif [[ $1 == stop ]]; then
        echo "ComfyUI chưa chạy."
      fi
      [[ $1 == stop ]] && return
      echo "Bật ComfyUI: http://127.0.0.1:$port/xianxia/  (Ctrl+C để tắt)"
      (cd $_STUDIO_COMFY && ${STUDIO_PYTHON:-venv/bin/python} main.py --port $port \
        ${=${STUDIO_ARGS:---preview-method latent2rgb --use-pytorch-cross-attention}})
      ;;
    *)
      echo "Dùng: studio status | free | stop [-f] | restart [-f]   (hướng dẫn: $_STUDIO_COMFY/custom_nodes/xianxia_app/scripts/studio.zsh)"
      return 1
      ;;
  esac
}
