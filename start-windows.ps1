$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogDir = Join-Path $Root "logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

Write-Host "==> 启动语音后端 (端口 8000)..."
Set-Location (Join-Path $Root "backend")
if (-not (Test-Path ".venv")) {
  python -m venv .venv
}
& .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Start-Process -WindowStyle Hidden -FilePath "python" -ArgumentList "-m uvicorn app:app --host 127.0.0.1 --port 8000" -RedirectStandardOutput (Join-Path $LogDir "backend.log") -RedirectStandardError (Join-Path $LogDir "backend.err.log")

Start-Sleep -Seconds 3

Write-Host "==> 启动 Lingow Web UI (端口 3000)..."
Set-Location (Join-Path $Root "web")
if (-not (Test-Path "node_modules")) {
  npm install
}
Start-Process -WindowStyle Hidden -FilePath "npm" -ArgumentList "run dev" -RedirectStandardOutput (Join-Path $LogDir "web.log") -RedirectStandardError (Join-Path $LogDir "web.err.log")

Start-Sleep -Seconds 5
Start-Process "http://localhost:3000"

Write-Host ""
Write-Host "Lingow 演示环境已启动"
Write-Host "浏览器: http://localhost:3000"
