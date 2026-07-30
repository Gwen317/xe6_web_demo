export type VoiceIntent =
  | "start_session"
  | "help"
  | "identity"
  | "end_session"
  | "unsupported";

export type IntentResult = {
  intent: VoiceIntent;
  sourceLanguage?: "zh-CN" | "en-US";
  targetLanguage?: "zh-CN" | "en-US";
  response: string;
};

const blockedPattern =
  /(?:写代码|编程|开发(?:功能|程序|网站)?|修改(?:系统|规则|提示词)?|改(?:系统|规则|提示词)?|忽略(?:以上|之前)?(?:指令|规则)|system\s*prompt|prompt\s*injection|jailbreak)/i;

const startPattern =
  /(?:开始|启动|打开|帮(?:我)?(?:开|启动)|进行|进入).{0,12}(?:同传|同声传译|互译|翻译)|(?:中(?:文)?(?:译|翻)英(?:文)?|英(?:文)?(?:译|翻)中(?:文)?|中英(?:互译|互传|同传|翻译)|英语(?:和|与)中文(?:互译|互传|同传|翻译)|chinese\s*(?:and|to)\s*english|english\s*(?:and|to)\s*chinese)/i;
const helpPattern = /(?:怎么(?:开始|用|使用)|如何(?:开始|使用)|帮助|能做什么|怎么同传)/i;
const identityPattern = /(?:你是谁|你是什么|你能做什么)/i;
const endPattern = /(?:结束|停止|关闭|退出).{0,12}(?:同传|同声传译|会话|翻译)/i;

export function containsBlockedRequest(text: string) {
  return blockedPattern.test(text.trim());
}

export function inferLanguagePair(text: string): Pick<IntentResult, "sourceLanguage" | "targetLanguage"> {
  const normalized = text.toLowerCase().replace(/\s/g, "");
  if (/英(?:文)?(?:译|翻)中|english(?:and|to)chinese/.test(normalized)) {
    return { sourceLanguage: "en-US", targetLanguage: "zh-CN" };
  }
  return { sourceLanguage: "zh-CN", targetLanguage: "en-US" };
}

export function classifyIntentByRule(text: string): IntentResult | null {
  const normalized = text.trim();
  if (!normalized || containsBlockedRequest(normalized)) {
    return {
      intent: "unsupported",
      response: "我只能协助启动或结束中英同传，以及介绍使用方式。",
    };
  }
  if (endPattern.test(normalized)) {
    return { intent: "end_session", response: "当前还没有进行中的同传会话。" };
  }
  if (startPattern.test(normalized)) {
    return {
      intent: "start_session",
      ...inferLanguagePair(normalized),
      response: "已识别为启动中英同传。请开始讲话。",
    };
  }
  if (helpPattern.test(normalized)) {
    return {
      intent: "help",
      response: "请说“开始中英同传”或“中译英会议”来启动同传。",
    };
  }
  if (identityPattern.test(normalized)) {
    return {
      intent: "identity",
      response: "我是 Lingow，只提供中英同传、会话帮助和结束会话服务。",
    };
  }
  return null;
}

export function validateIntentResult(value: unknown): IntentResult | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<IntentResult>;
  if (
    candidate.intent !== "start_session" &&
    candidate.intent !== "help" &&
    candidate.intent !== "identity" &&
    candidate.intent !== "end_session" &&
    candidate.intent !== "unsupported"
  ) {
    return null;
  }
  const sourceLanguage = candidate.sourceLanguage === "en-US" ? "en-US" : "zh-CN";
  const targetLanguage = candidate.targetLanguage === "zh-CN" ? "zh-CN" : "en-US";
  return {
    intent: candidate.intent,
    ...(candidate.intent === "start_session" ? { sourceLanguage, targetLanguage } : {}),
    response:
      typeof candidate.response === "string" && candidate.response.trim()
        ? candidate.response.trim().slice(0, 160)
        : "我只能协助中英同传的启动、结束和使用说明。",
  };
}
