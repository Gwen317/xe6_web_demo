import type { LanguageCode, VoiceSessionConfig } from "./languages";
import { languageLabel } from "./languages";

export type AssistantActions = {
  mode?: "assistant" | "translating";
  source_language?: LanguageCode;
  target_language?: LanguageCode;
  voice_language?: LanguageCode;
  one_way?: boolean;
};

export type AssistantPlan = {
  transcript: string;
  intent:
    | "chat"
    | "enter_translation"
    | "exit_translation"
    | "update_settings"
    | "pause"
    | "resume";
  reply: string;
  actions: AssistantActions;
  command?: string | null;
};

const SESSION_STORAGE_KEY = "lingow-voice-config-v1";

const LANGUAGE_MENTIONS: Array<[string, LanguageCode]> = [
  ["普通话", "mandarin"],
  ["国语", "mandarin"],
  ["中文", "mandarin"],
  ["汉语", "mandarin"],
  ["华语", "mandarin"],
  ["英文", "english"],
  ["英语", "english"],
  ["广东话", "cantonese"],
  ["粤语", "cantonese"],
  ["日文", "japanese"],
  ["日语", "japanese"],
  ["韩文", "korean"],
  ["韩语", "korean"],
];

export function loadVoiceConfig(
  fallback: VoiceSessionConfig,
): VoiceSessionConfig {
  if (typeof window === "undefined") return fallback;

  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<VoiceSessionConfig>;
    return normalizeVoiceConfig({
      sourceLanguage: saved.sourceLanguage ?? fallback.sourceLanguage,
      targetLanguage: saved.targetLanguage ?? fallback.targetLanguage,
      oneWay: saved.oneWay ?? fallback.oneWay,
      voiceLanguage: saved.voiceLanguage ?? fallback.voiceLanguage,
    });
  } catch {
    return fallback;
  }
}

export function saveVoiceConfig(config: VoiceSessionConfig): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(config));
}

export function normalizeVoiceConfig(
  config: VoiceSessionConfig,
): VoiceSessionConfig {
  const next = { ...config };

  if (next.sourceLanguage === next.targetLanguage) {
    next.targetLanguage =
      next.sourceLanguage === "mandarin" ? "english" : "mandarin";
  }

  if (
    next.oneWay &&
    next.voiceLanguage !== next.sourceLanguage &&
    next.voiceLanguage !== next.targetLanguage
  ) {
    next.voiceLanguage = next.targetLanguage;
  }

  if (!next.oneWay) {
    next.voiceLanguage = next.targetLanguage;
  }

  return next;
}

function findLanguageMentions(text: string): LanguageCode[] {
  const mentions: LanguageCode[] = [];

  for (const [label, code] of LANGUAGE_MENTIONS) {
    if (text.includes(label) && !mentions.includes(code)) {
      mentions.push(code);
    }
  }

  return mentions;
}

function parseVoiceLanguageHint(text: string): LanguageCode | undefined {
  const patterns = [
    /只(?:传译|翻译|播放|播报)(?:为|成|是|到)?(.+?)(?:[，,。；;]|$)/,
    /仅(?:传译|翻译|播放|播报)(?:为|成|是|到)?(.+?)(?:[，,。；;]|$)/,
    /播报语言(?:是|为|选|用)?(.+?)(?:[，,。；;]|$)/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const mentions = findLanguageMentions(match[1]);
    if (mentions[0]) return mentions[0];
  }

  return undefined;
}

function buildSettingsReply(
  next: VoiceSessionConfig,
  intent: AssistantPlan["intent"],
): string {
  const pairLabel = formatActivePair(next);

  if (next.oneWay) {
    return `好的，已开启单向传译。当前为${pairLabel}，仅播放${languageLabel(next.voiceLanguage)}，另一方向只显示文字。`;
  }

  if (intent === "enter_translation") {
    return `好的，已切换为${pairLabel}。`;
  }

  return `好的，已更新传译设置为${pairLabel}。`;
}

export function inferSettingsFromTranscript(
  transcript: string,
  config: VoiceSessionConfig,
): AssistantPlan | null {
  const text = transcript.trim();
  if (!text) return null;

  const settingsTokens = [
    "翻译",
    "互译",
    "传译",
    "同声",
    "同传",
    "切换",
    "改成",
    "改为",
    "换成",
    "开启",
    "开始",
    "单向",
    "双向",
    "只传译",
    "只翻译",
    "只播放",
    "只播报",
    "仅传译",
    "仅播放",
  ];

  if (!settingsTokens.some((token) => text.includes(token))) {
    return null;
  }

  const mentions = findLanguageMentions(text);
  const actions: AssistantActions = {};
  let intent: AssistantPlan["intent"] = "update_settings";

  if (
    text.includes("单向") ||
    text.includes("只播放") ||
    text.includes("只播报") ||
    text.includes("只传译") ||
    text.includes("只翻译") ||
    text.includes("仅传译") ||
    text.includes("仅播放")
  ) {
    actions.one_way = true;
    intent = "update_settings";
  }

  if (text.includes("双向")) {
    actions.one_way = false;
    intent = "update_settings";
  }

  const voiceLanguageHint = parseVoiceLanguageHint(text);
  if (voiceLanguageHint) {
    actions.voice_language = voiceLanguageHint;
    actions.one_way = true;
    intent = "update_settings";
  }

  if (/中英|英中|中文.*英|英.*中文|英文.*中文|中文.*英文|中英文|英中文/.test(text)) {
    actions.source_language = "mandarin";
    actions.target_language = "english";
    intent = "enter_translation";
  } else if (/中粤|粤中|中文.*粤|粤.*中文|中粤语|粤中文/.test(text)) {
    actions.source_language = "mandarin";
    actions.target_language = "cantonese";
    intent = "enter_translation";
  } else {
    const pairMatch = text.match(
      /(.+?)(?:和|与|跟|到|⇄|↔|转|成)(.+?)(?:互译|翻译|传译|同传|同声|$)/,
    );

    if (pairMatch) {
      const left = findLanguageMentions(pairMatch[1] ?? "");
      const right = findLanguageMentions(pairMatch[2] ?? "");
      if (left[0] && right[0]) {
        actions.source_language = left[0];
        actions.target_language = right[0];
        intent = "enter_translation";
      }
    } else if (mentions.length >= 2) {
      actions.source_language = mentions[0];
      actions.target_language = mentions[1];
      intent = "enter_translation";
    } else if (mentions.length === 1) {
      if (mentions[0] !== config.sourceLanguage) {
        actions.target_language = mentions[0];
      } else {
        actions.source_language = mentions[0];
      }
      intent = "enter_translation";
    }
  }

  if (
    !actions.source_language &&
    !actions.target_language &&
    actions.one_way === undefined &&
    !actions.voice_language
  ) {
    return null;
  }

  const next = applyAssistantActions(config, actions);

  return {
    transcript: text,
    intent,
    reply: buildSettingsReply(next, intent),
    actions: {
      ...actions,
      source_language: actions.source_language ?? next.sourceLanguage,
      target_language: actions.target_language ?? next.targetLanguage,
      one_way: next.oneWay,
      voice_language: next.voiceLanguage,
    },
  };
}

export function applyAssistantActions(
  config: VoiceSessionConfig,
  actions: AssistantActions,
): VoiceSessionConfig {
  const next = { ...config };

  if (actions.source_language) next.sourceLanguage = actions.source_language;
  if (actions.target_language) next.targetLanguage = actions.target_language;
  if (typeof actions.one_way === "boolean") next.oneWay = actions.one_way;

  if (actions.voice_language) {
    next.voiceLanguage = actions.voice_language;
  } else if (next.oneWay && (actions.source_language || actions.target_language)) {
    next.voiceLanguage = next.targetLanguage;
  }

  return normalizeVoiceConfig(next);
}

export function applyVoiceCommand(
  config: VoiceSessionConfig,
  command: string,
): { config: VoiceSessionConfig; message: string } {
  switch (command) {
    case "swap": {
      const next = normalizeVoiceConfig({
        ...config,
        sourceLanguage: config.targetLanguage,
        targetLanguage: config.sourceLanguage,
        voiceLanguage: config.sourceLanguage,
      });
      return {
        config: next,
        message: `已切换为${languageLabel(next.sourceLanguage)} ⇄ ${languageLabel(next.targetLanguage)}。`,
      };
    }
    case "one_way_on": {
      const next = normalizeVoiceConfig({
        ...config,
        oneWay: true,
        voiceLanguage: config.voiceLanguage || config.targetLanguage,
      });
      return {
        config: next,
        message: `已开启单向传译，仅播放${languageLabel(next.voiceLanguage)}。`,
      };
    }
    case "one_way_off": {
      const next = normalizeVoiceConfig({
        ...config,
        oneWay: false,
        voiceLanguage: config.targetLanguage,
      });
      return {
        config: next,
        message: "已切换为双向传译。",
      };
    }
    case "stop":
      return { config, message: "已暂停聆听，说「开始」可继续。" };
    case "start":
      return { config, message: "好的，继续聆听。" };
    default:
      return { config, message: "好的。" };
  }
}

export function isSettingsIntent(plan: AssistantPlan): boolean {
  if (plan.command) return true;

  if (
    plan.intent === "enter_translation" ||
    plan.intent === "update_settings" ||
    plan.intent === "exit_translation" ||
    plan.intent === "pause" ||
    plan.intent === "resume"
  ) {
    const actions = plan.actions;
    return Boolean(
      actions.source_language ||
        actions.target_language ||
        typeof actions.one_way === "boolean" ||
        actions.voice_language ||
        actions.mode,
    );
  }

  return false;
}

export function formatActivePair(config: VoiceSessionConfig): string {
  return `${languageLabel(config.sourceLanguage)} ⇄ ${languageLabel(config.targetLanguage)}`;
}

export function formatActiveMode(config: VoiceSessionConfig): string {
  if (!config.oneWay) {
    return formatActivePair(config);
  }

  return `${formatActivePair(config)} · 单向 · 仅播放${languageLabel(config.voiceLanguage)}`;
}
