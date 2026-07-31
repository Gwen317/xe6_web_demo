import { describe, expect, it } from "vitest";

import { DEFAULT_VOICE_CONFIG } from "./languages";
import {
  applyVoiceCommand,
  inferSettingsFromTranscript,
  normalizeVoiceConfig,
} from "./voice-settings";

describe("voice-settings", () => {
  it("detects mandarin-english switching from natural speech", () => {
    const plan = inferSettingsFromTranscript(
      "请你帮我开启中英文的同声翻译",
      DEFAULT_VOICE_CONFIG,
    );

    expect(plan).not.toBeNull();
    expect(plan?.actions.source_language).toBe("mandarin");
    expect(plan?.actions.target_language).toBe("english");
  });

  it("detects explicit language pair requests", () => {
    const plan = inferSettingsFromTranscript(
      "开始普通话和英语互译",
      DEFAULT_VOICE_CONFIG,
    );

    expect(plan?.actions.source_language).toBe("mandarin");
    expect(plan?.actions.target_language).toBe("english");
  });

  it("swaps the active language pair on swap command", () => {
    const config = {
      sourceLanguage: "mandarin" as const,
      targetLanguage: "english" as const,
      oneWay: false,
      voiceLanguage: "english" as const,
    };

    const { config: next, message } = applyVoiceCommand(config, "swap");

    expect(next.sourceLanguage).toBe("english");
    expect(next.targetLanguage).toBe("mandarin");
    expect(message).toContain("English");
  });

  it("detects one-way mode with a specific playback language", () => {
    const plan = inferSettingsFromTranscript(
      "开启单向传译模式，只传译英语",
      DEFAULT_VOICE_CONFIG,
    );

    expect(plan?.actions.one_way).toBe(true);
    expect(plan?.actions.voice_language).toBe("english");
    expect(plan?.reply).toContain("单向传译");
    expect(plan?.reply).toContain("English");
  });

  it("combines mandarin-english pair with one-way playback", () => {
    const plan = inferSettingsFromTranscript(
      "开始中英文单向传译，只播放英语",
      DEFAULT_VOICE_CONFIG,
    );

    expect(plan?.actions.source_language).toBe("mandarin");
    expect(plan?.actions.target_language).toBe("english");
    expect(plan?.actions.one_way).toBe(true);
    expect(plan?.actions.voice_language).toBe("english");
  });

  it("turns off one-way mode on request", () => {
    const plan = inferSettingsFromTranscript("切换为双向传译", {
      ...DEFAULT_VOICE_CONFIG,
      oneWay: true,
      voiceLanguage: "english",
    });

    expect(plan?.actions.one_way).toBe(false);
  });
});
