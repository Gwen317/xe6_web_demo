export type SessionPhase = "idle" | "listening" | "active";
export type AudioMode = "microphone" | "simulated" | null;

export type TranslationTurn = {
  id: string;
  sourceLanguage: string;
  targetLanguage: string;
  source: string;
  translation: string;
};

export type SessionState = {
  phase: SessionPhase;
  audioMode: AudioMode;
  notice: string | null;
  turns: TranslationTurn[];
};

export const initialSession: SessionState = {
  phase: "idle",
  audioMode: null,
  notice: null,
  turns: [],
};

export type SessionEvent =
  | { type: "START" }
  | { type: "ACTIVATE" }
  | { type: "ADD_TURN"; turn: TranslationTurn }
  | { type: "FALLBACK"; message: string }
  | { type: "END" };

export function sessionReducer(
  state: SessionState,
  event: SessionEvent,
): SessionState {
  switch (event.type) {
    case "START":
      return { ...initialSession, phase: "listening", audioMode: "microphone" };
    case "ACTIVATE":
      return { ...state, phase: "active" };
    case "ADD_TURN":
      return { ...state, turns: [...state.turns, event.turn] };
    case "FALLBACK":
      return {
        ...state,
        phase: "listening",
        audioMode: "simulated",
        notice: event.message,
      };
    case "END":
      return initialSession;
  }
}

export const sampleTurns: TranslationTurn[] = [
  {
    id: "turn-1",
    sourceLanguage: "中文",
    targetLanguage: "EN",
    source: "你好，请问这里怎么去主会场？",
    translation: "Hello, how can I get to the main venue?",
  },
  {
    id: "turn-2",
    sourceLanguage: "EN",
    targetLanguage: "中文",
    source: "Go straight and turn left at the information desk.",
    translation: "直走，在服务台左转。",
  },
  {
    id: "turn-3",
    sourceLanguage: "中文",
    targetLanguage: "EN",
    source: "很高兴认识你，我们可以直接开始。",
    translation: "Nice to meet you. We can get started.",
  },
];
