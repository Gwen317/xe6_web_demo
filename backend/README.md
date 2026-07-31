# 普通话 ⇄ 粤语自动语音翻译 Demo

这是一个用于直接验收核心功能的半双工语音 Demo：两个人共用一台电脑和一个麦克风，一方说普通话，另一方说粤语。系统自动判断语言、翻译并播放另一种语言，全程不显示原文或译文字幕。

翻译语音播放期间系统会暂停收音，避免把自己的播报再次识别。因此验收时双方需要轮流讲话，每次说完自然停顿约 1 秒。

## 国内模型方案

项目已完全移除 Google Cloud 依赖，统一使用阿里云百炼：

- 语音识别：`qwen3-asr-flash`，自动识别普通话或粤语；
- 口语互译：`qwen3.6-flash`；
- 语音合成：`cosyvoice-v2`；
- 普通话音色：`longanli`；
- 粤语音色：`longanyue`。

以上三个环节只需同一个 `DASHSCOPE_API_KEY`。

## 单向传译场景

打开页面后，在顶部勾选“单向传译”，再选择“播报语言”。两种语言仍然都会翻译，只有
选中的语言会调用 TTS 播放；另一方向只保留文字结果，并可通过企业微信机器人 Webhook
推送到工作人员手机。

典型的窗口接待配置是：语言一选择“普通话”，语言二选择客户语言（例如“英语”），
“播报语言”选择客户语言。这样客户说英语时，中文译文会推送到企业微信；工作人员说
普通话时，英文译音会从电脑扬声器播放给客户。

企业微信通知支持群机器人 Webhook 或企业微信自建应用单聊，优先使用 Webhook。在 `.env` 中配置：

```dotenv
WECHAT_WEBHOOK_URL=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=你的机器人Key
```

如果要直接发给企业微信成员，则改为配置自建应用：

```dotenv
WECHAT_CORP_ID=企业ID
WECHAT_AGENT_ID=应用AgentId
WECHAT_SECRET=应用Secret
WECHAT_TO_USER=成员userid
```

未配置 Webhook 时，非播报方向仍会完成翻译，页面会提示通知未发送；不会把真实群众数据
写入仓库或日志。

也可以直接点击页面右上角的“个人设置”，在运行中填写或修改这些配置。保存后下一轮翻译
立即生效，不需要重启服务。设置只保存在当前 Demo 进程内；重启后会重新读取 `.env`，页面
不会回显已保存的 Webhook key 或应用 Secret。需要移除当前运行时配置时，在个人设置页点击
“清空配置”。

## 1. 环境要求

- Python 3.9 或更高版本；
- Chrome 或 Edge 最新版；
- 已开通阿里云百炼，并创建北京地域的 API Key。

获取 API Key：

```text
https://help.aliyun.com/zh/model-studio/get-api-key
```

## 2. 配置 API Key

进入项目目录，复制配置文件：

macOS / Linux：

```bash
cp .env.example .env
```

Windows PowerShell：

```powershell
Copy-Item .env.example .env
```

打开 `.env`，只需把第一行替换成自己的 Key：

```dotenv
DASHSCOPE_API_KEY=sk-你的百炼API-Key
```

不要把 `.env` 上传到代码仓库，也不要把 API Key 写进前端页面。

默认使用北京地域公共 API 地址，不需要填写 Workspace ID。若你的百炼账号要求使用业务空间专属域名，可以将 `.env` 中的 `DASHSCOPE_API_BASE` 改成控制台提供的域名根地址。

## 3. 安装并启动

macOS / Linux：

```bash
./run.sh
```

Windows PowerShell：

```powershell
.\run.ps1
```

也可以手动启动：

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

浏览器打开：

```text
http://127.0.0.1:8000
```

允许浏览器访问麦克风，然后点击“开始对话”。

可以访问以下地址检查 API Key 和模型配置是否已读取（不会显示 Key 内容）：

```text
http://127.0.0.1:8000/health
```

## 4. 推荐验收话术

普通话方：

```text
你好，请问你今天想办理什么业务？
```

预期播放粤语，语义接近“你好，請問你今日想辦咩業務？”

粤语方：

```text
我想申請一張社保卡，要帶啲咩資料呀？
```

预期播放普通话，语义接近“我想申请一张社保卡，需要带什么材料？”

## 5. 验收标准

- [ ] 点击一次“开始对话”后，不需要手动选择语言；
- [ ] 普通话发言结束后，自动播放粤语翻译语音；
- [ ] 粤语发言结束后，自动播放普通话翻译语音；
- [ ] 页面不出现识别原文和翻译字幕；
- [ ] 连续交替测试至少 10 轮，语言方向不需要人工切换；
- [ ] 翻译播放结束后，系统自动恢复聆听。
- [ ] 单向模式下，选定播报语言的一侧播放译音，另一侧不播放并推送企业微信；

## 6. 当前 Demo 边界

- 不支持双方同时抢话；
- 不支持翻译语音播放时继续讲话；
- “好、嗯、可以”等两种语言都常见的极短词，可能存在语言误判；
- 首次网络请求可能稍慢；
- 这是功能验证 Demo，不包含账号、会话存档、日志脱敏、费用控制和生产级安全配置。

## 7. 调节收音灵敏度

若环境较吵或一直误触发，编辑 `static/index.html`：

```js
const RMS_THRESHOLD = 0.035;
```

- 误触发较多：提高到 `0.045` 或 `0.055`；
- 说话不触发：降低到 `0.025`。

停顿多久算一句话结束：

```js
const SILENCE_TO_END_MS = 850;
```

可以在 650～1200 毫秒之间调整。
