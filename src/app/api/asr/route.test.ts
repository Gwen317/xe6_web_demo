import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/voice/server", () => ({
  errorResponse: () => Response.json({ error: { code: "voice_request_failed", message: "Voice request failed." } }, { status: 502 }),
  transcribePcm: vi.fn().mockResolvedValue({ transcript: "开始中英同传", language: "zh-CN" }),
}));

import { POST } from "./route";

describe("POST /api/asr", () => {
  it("returns only the transcript and language contract", async () => {
    const audio = new Blob([new Uint8Array([0, 1, 2, 3])], { type: "audio/pcm" });
    const request = {
      formData: async () => ({ get: (key: string) => (key === "audio" ? audio : "16000") }),
    } as unknown as Request;
    const response = await POST(request);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ transcript: "开始中英同传", language: "zh-CN" });
  });
});
