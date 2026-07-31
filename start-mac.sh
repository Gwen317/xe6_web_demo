#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND_PID_FILE="$ROOT/.backend.pid"
WEB_PID_FILE="$ROOT/.web.pid"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"

if [[ -f "$BACKEND_PID_FILE" ]] && kill -0 "$(cat "$BACKEND_PID_FILE")" 2>/dev/null; then
  echo "后端已在运行 (PID $(cat "$BACKEND_PID_FILE"))"
else
  echo "==> 启动语音后端 (端口 8000)..."
  cd "$ROOT/backend"
  if [[ ! -d .venv ]]; then
    python3 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r requirements.txt
  else
    source .venv/bin/activate
  fi
  nohup uvicorn app:app --host 127.0.0.1 --port 8000 >"$LOG_DIR/backend.log" 2>&1 &
  echo $! >"$BACKEND_PID_FILE"
  sleep 2
  if curl -sf http://127.0.0.1:8000/health >/dev/null; then
    echo "    后端就绪 ✓"
  else
    echo "    后端启动失败，请查看 $LOG_DIR/backend.log"
    exit 1
  fi
fi

if [[ -f "$WEB_PID_FILE" ]] && kill -0 "$(cat "$WEB_PID_FILE")" 2>/dev/null; then
  echo "前端已在运行 (PID $(cat "$WEB_PID_FILE"))"
else
  echo "==> 启动 Lingow Web UI (端口 3000)..."
  cd "$ROOT"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  nohup npm run dev >"$LOG_DIR/web.log" 2>&1 &
  echo $! >"$WEB_PID_FILE"
  sleep 4
  if curl -sf http://127.0.0.1:3000 >/dev/null; then
    echo "    前端就绪 ✓"
  else
    echo "    前端启动中，请稍候查看 $LOG_DIR/web.log"
  fi
fi

echo ""
echo "=========================================="
echo "  Lingow 演示环境已启动"
echo "  浏览器打开: http://localhost:3000"
echo "  停止服务: ./stop-mac.sh"
echo "=========================================="
echo ""

if command -v open >/dev/null 2>&1; then
  open "http://localhost:3000"
fi
