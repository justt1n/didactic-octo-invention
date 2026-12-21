# `studio`: start / stop / restart the ComfyUI server running Tiên Hiệp Studio and free the RAM it holds, from any terminal.
#
# Install (zsh; macOS, or Linux with lsof): add one line to ~/.zshrc, then open a new terminal (or `source ~/.zshrc`):
#
#   source ~/code/ComfyUI/custom_nodes/xianxia_app/scripts/studio.zsh
#
# Usage:
#
#   studio status        running or not, pid, RAM in use, jobs in the queue
#   studio free          unload models from RAM / GPU and drop the node output cache, without stopping the server.
#                        The next image is a few seconds slower while the model loads again.
#   studio stop [-f]     stop the server: gives back all of its RAM
#   studio start         start the server in this terminal (Ctrl+C to stop); says so if it already runs
#   studio restart [-f]  stop the server if it runs, then start it again in this terminal (Ctrl+C to stop)
#
#   -f: stop even when jobs are queued (those jobs are lost). Without -f the command refuses.
#
# Disk caches need no manual cleanup: ComfyUI empties temp/ on every start, and the app deletes temporary uploads
# (data/input/xianxia/tmp) older than 7 days. data/output/ holds the images you made, not a cache.
#
# Starting goes through scripts/run.sh (run scripts/setup.sh once first). Options, as environment variables:
#   STUDIO_PORT    port, default 8188
#   STUDIO_ARGS    flags for main.py, default "--preview-method latent2rgb --use-pytorch-cross-attention"
#                  (the second one is 11–17% faster on Apple Silicon Macs)
#   STUDIO_PYTHON  ComfyUI's python, default venv/bin/python in the ComfyUI folder

# the repo: one level above this file's folder
_STUDIO_REPO=${${(%):-%x}:A:h:h}

_studio_pid() { lsof -tiTCP:${STUDIO_PORT:-8188} -sTCP:LISTEN 2>/dev/null }

# real memory of the process (GPU memory included on a Mac), e.g. "5321M"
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
      if [[ -z $pid ]]; then echo "ComfyUI is not running (port $port)."; return; fi
      echo "Running: pid ${=pid}, RAM $(_studio_mem $pid), ${$(_studio_jobs):-?} job(s) queued, http://127.0.0.1:$port/xianxia/"
      ;;
    free)
      if [[ -z $pid ]]; then echo "ComfyUI is not running, nothing to free."; return; fi
      before=$(_studio_mem $pid)
      curl -s --max-time 5 -X POST -H 'Content-Type: application/json' -d '{"unload_models": true, "free_memory": true}' \
        http://127.0.0.1:$port/free >/dev/null || { echo "Could not call /free."; return 1; }
      jobs=$(_studio_jobs)
      if (( ${jobs:-0} > 0 )); then
        echo "Free requested; $jobs job(s) queued, so the RAM comes back once the current job ends."
      else
        sleep 3
        echo "RAM: $before -> $(_studio_mem $pid)"
      fi
      ;;
    start)
      if [[ -n $pid ]]; then echo "Already running (pid ${=pid}): http://127.0.0.1:$port/xianxia/  ('studio restart' to restart)"; return; fi
      "$_STUDIO_REPO/scripts/run.sh"
      ;;
    stop | restart)
      if [[ -n $pid ]]; then
        jobs=$(_studio_jobs)
        if (( ${jobs:-0} > 0 )) && [[ $2 != -f ]]; then
          echo "$jobs job(s) in the queue. Run 'studio $1 -f' to stop anyway (those jobs are lost)."
          return 1
        fi
        echo "Stopping ComfyUI (pid ${=pid}, RAM $(_studio_mem $pid))..."
        kill ${=pid}
        for _ in {1..20}; do [[ -z $(_studio_pid) ]] && break; sleep 0.5; done
        if [[ -n $(_studio_pid) ]]; then kill -9 ${=pid}; sleep 1; fi
      elif [[ $1 == stop ]]; then
        echo "ComfyUI is not running."
      fi
      [[ $1 == stop ]] && return
      "$_STUDIO_REPO/scripts/run.sh"
      ;;
    *)
      echo "Usage: studio status | start | free | stop [-f] | restart [-f]   (guide: $_STUDIO_REPO/scripts/studio.zsh)"
      return 1
      ;;
  esac
}
