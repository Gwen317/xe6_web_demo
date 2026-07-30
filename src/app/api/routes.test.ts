import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as intent } from "./intent/route";
import { POST as translate } from "./translate/route";
import { POST as tts } from "./tts/route";

const originalFetch = global.fetch;

beforeEach(() => {
  process.env.ALIYUN_API_KEY = "test-key";
  process.env.ASR_PROVIDER = "aliyun";
  process.env.ASR_BASE_URL = "https://example.aliyuncs.com/compatible-mode/v1";
  process.env.ASR_MODEL = "qwen3-asr-flash-realtime";
  process.env.LLM_PROVIDER = "aliyun";
  process.env.LLM_BASE_URL = "https://example.aliyuncs.com/compatible-mode/v1";
  process.env.LLM_MODEL = "qwen3.6-flash";
  process.env.TTS_PROVIDER = "aliyun";
  process.env.TTS_BASE_URL = "https://dashscope.aliyuncs.com/api/v1";
  process.env.TTS_MODEL = "qwen3-tts-flash";
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("voice API routes", () => {
  it("returns a structured start intent without exposing provider details", async () => {
    const response = await intent(
      new Request("http://localhost/api/intent", { method: "POST", body: JSON.stringify({ text: "中英互传" }) }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      intent: "start_session",
      sourceLanguage: "zh-CN",
      targetLanguage: "en-US",
    });
  });

  it("returns the translation format", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: "Hello" } }] }), { status: 200 }),
    );
    const response = await translate(
      new Request("http://localhost/api/translate", {
        method: "POST",
        body: JSON.stringify({ text: "你好", sourceLanguage: "zh-CN" }),
      }),
    );
    await expect(response.json()).resolves.toEqual({ translation: "Hello", sourceLanguage: "zh-CN", targetLanguage: "en-US" });
  });

  it("returns TTS audio using a browser-safe payload format", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response('data: {"output":{"audio":{"data":"AQID","format":"mpeg"}}}\n\ndata: [DONE]\n', { status: 200 }),
    );
    const response = await tts(
      new Request("http://localhost/api/tts", {
        method: "POST",
        body: JSON.stringify({ text: "Hello", language: "en-US" }),
      }),
    );
    await expect(response.json()).resolves.toEqual({ audioBase64: "AQID", mimeType: "audio/mpeg" });
  });
});
