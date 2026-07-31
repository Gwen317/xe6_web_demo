import type { LanguageCode, VoiceSessionConfig } from "./languages";
import type { AssistantPlan } from "./voice-settings";
import { DEFAULT_WECHAT_WEBHOOK_URL } from "./wechat-config";

export type TranslateUtteranceResult = {
  command: string | null;
  transcript: string;
  translated: string;
  source_language: LanguageCode;
  target_language: LanguageCode;
  should_speak: boolean;
  wechat_delivery: "skipped" | "sent" | "failed";
};

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string };
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
  } catch {
    // Ignore JSON parse failures and fall back to the status text.
  }

  return fallback;
}

export async function warmVoiceBackend(): Promise<void> {
  try {
    await fetch("/health", { cache: "no-store" });
    await ensureWechatWebhook();
  } catch {
    // Best-effort warmup; the next request will surface real errors.
  }
}

export async function ensureWechatWebhook(): Promise<void> {
  if (!DEFAULT_WECHAT_WEBHOOK_URL) return;

  try {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhook_url: DEFAULT_WECHAT_WEBHOOK_URL }),
    });
  } catch {
    // Ignore sync failures; translate requests will report delivery status.
  }
}

export async function translateUtterance(
  audio: Blob,
  config: VoiceSessionConfig,
): Promise<TranslateUtteranceResult> {
  const formData = new FormData();
  formData.append("audio", audio, "utterance.wav");
  formData.append("source_language", config.sourceLanguage);
  formData.append("target_language", config.targetLanguage);
  formData.append("one_way", String(config.oneWay));
  formData.append(
    "voice_language",
    config.voiceLanguage || config.targetLanguage,
  );

  const response = await fetch("/api/translate-utterance", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, `服务返回 ${response.status}`),
    );
  }

  return (await response.json()) as TranslateUtteranceResult;
}

export async function assistantPlan(
  transcript: string,
  config: VoiceSessionConfig,
): Promise<AssistantPlan> {
  const formData = new FormData();
  formData.append("transcript", transcript);
  formData.append(
    "context",
    JSON.stringify({
      mode: "translating",
      source_language: config.sourceLanguage,
      target_language: config.targetLanguage,
      one_way: config.oneWay,
      voice_language: config.voiceLanguage || config.targetLanguage,
    }),
  );
  formData.append("history", "[]");

  const response = await fetch("/api/assistant/plan", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, `助手规划失败 ${response.status}`),
    );
  }

  return (await response.json()) as AssistantPlan;
}

export async function synthesizeSpeech(
  text: string,
  targetLanguage: LanguageCode,
): Promise<Blob> {
  const formData = new FormData();
  formData.append("text", text);
  formData.append("target_language", targetLanguage);

  const response = await fetch("/api/synthesize-speech", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(
      await readErrorMessage(response, `语音合成失败 ${response.status}`),
    );
  }

  return response.blob();
}

export async function playAudioBlob(blob: Blob): Promise<void> {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);

  try {
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("浏览器无法播放翻译语音。"));
      audio.play().catch(reject);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
