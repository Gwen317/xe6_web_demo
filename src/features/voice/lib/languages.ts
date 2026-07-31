export type LanguageCode =
  | "mandarin"
  | "cantonese"
  | "english"
  | "japanese"
  | "korean"
  | "french"
  | "german"
  | "spanish"
  | "portuguese"
  | "italian"
  | "russian"
  | "arabic"
  | "hindi"
  | "thai"
  | "vietnamese"
  | "indonesian"
  | "malay";

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  mandarin: "普通话",
  cantonese: "粤语",
  english: "English",
  japanese: "日本語",
  korean: "한국어",
  french: "Français",
  german: "Deutsch",
  spanish: "Español",
  portuguese: "Português",
  italian: "Italiano",
  russian: "Русский",
  arabic: "العربية",
  hindi: "हिन्दी",
  thai: "ไทย",
  vietnamese: "Tiếng Việt",
  indonesian: "Bahasa Indonesia",
  malay: "Bahasa Melayu",
};

export function languageLabel(code: string): string {
  return LANGUAGE_LABELS[code as LanguageCode] ?? code;
}

export type VoiceSessionConfig = {
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  oneWay: boolean;
  voiceLanguage: LanguageCode;
};

export const DEFAULT_VOICE_CONFIG: VoiceSessionConfig = {
  sourceLanguage: "mandarin",
  targetLanguage: "cantonese",
  oneWay: false,
  voiceLanguage: "cantonese",
};
