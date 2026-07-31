export type SessionPhase =
  | "idle"
  | "listening"
  | "processing"
  | "playing"
  | "active";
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
  | { type: "PROCESSING" }
  | { type: "PLAYING" }
  | { type: "ADD_TURN"; turn: TranslationTurn }
  | { type: "FALLBACK"; message: string }
  | { type: "ERROR"; message: string }
  | { type: "END" };

export function sessionReducer(
  state: SessionState,
  event: SessionEvent,
): SessionState {
  switch (event.type) {
    case "START":
      return { ...initialSession, phase: "listening", audioMode: "microphone" };
    case "ACTIVATE":
      return { ...state, phase: "active", notice: null };
    case "PROCESSING":
      return { ...state, phase: "processing", notice: null };
    case "PLAYING":
      return { ...state, phase: "playing", notice: null };
    case "ADD_TURN":
      return {
        ...state,
        phase: "active",
        turns: [...state.turns, event.turn],
        notice: null,
      };
    case "FALLBACK":
      return {
        ...state,
        phase: "listening",
        audioMode: "simulated",
        notice: event.message,
      };
    case "ERROR":
      return {
        ...state,
        phase: state.phase === "idle" ? "idle" : "active",
        notice: event.message,
      };
    case "END":
      return initialSession;
  }
}
