#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

stop_pid_file() {
  local file="$1"
  local name="$2"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "已停止 $name (PID $pid)"
    fi
    rm -f "$file"
  fi
}

stop_pid_file "$ROOT/.web.pid" "前端"
stop_pid_file "$ROOT/.backend.pid" "后端"

# 清理可能残留的 next / uvicorn 进程（仅限本包端口）
pkill -f "uvicorn app:app --host 127.0.0.1 --port 8000" 2>/dev/null || true

echo "演示环境已停止。"
