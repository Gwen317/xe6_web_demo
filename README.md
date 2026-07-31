# Lingow Web Demo

Lingow 智能同声传译 Web 演示：Next.js UI + Python 语音后端（ASR / 翻译 / TTS / 企业微信）。

## 快速启动（macOS）

```bash
chmod +x start-mac.sh stop-mac.sh
cp backend/.env.example backend/.env    # 填入百炼 API Key
cp .env.example .env.local              # 可选：企微 Webhook
./start-mac.sh
```

浏览器打开 **http://localhost:3000**

## 目录结构

```
├── src/                 # Next.js UI（语音动效、语音指令、API 代理）
├── backend/             # FastAPI 语音后端
├── start-mac.sh         # 一键启动
├── stop-mac.sh          # 停止服务
└── DEMO_SCRIPT.md       # 录演示视频话术稿
```

## 配置

| 文件 | 说明 |
| --- | --- |
| `backend/.env` | `DASHSCOPE_API_KEY`、可选 `WECHAT_WEBHOOK_URL` |
| `.env.local` | `NEXT_PUBLIC_WECHAT_WEBHOOK_URL`（前端启动时同步到后端） |

## 语音指令

详见 [VOICE_COMMANDS.md](./VOICE_COMMANDS.md)

## 技术栈

- 前端：Next.js 16、React 19、Motion
- 后端：FastAPI、阿里云百炼（qwen3-asr / qwen3.6-flash / cosyvoice-v2）

## 端口

| 服务 | 地址 |
| --- | --- |
| Web UI | http://localhost:3000 |
| 后端 API | http://127.0.0.1:8000 |
