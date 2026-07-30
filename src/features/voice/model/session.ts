export type SessionPhase = "idle" | "listening" | "active" | "turning";

export type TranslationTurn = {
  id: string;
  sourceLanguage: string;
  targetLanguage: string;
  source: string;
  translation: string;
};

export type SessionState = {
  phase: SessionPhase;
  notice: string | null;
  turns: TranslationTurn[];
};

export const initialSession: SessionState = {
  phase: "idle",
  notice: null,
  turns: [],
};

export type SessionEvent =
  | { type: "START" }
  | { type: "ACTIVATE"; message?: string }
  | { type: "TURN_STARTED" }
  | { type: "ADD_TURN"; turn: TranslationTurn }
  | { type: "TURN_COMPLETE" }
  | { type: "ASSISTANT_REPLY"; message: string }
  | { type: "FAILURE"; message: string }
  | { type: "END" };

export function sessionReducer(
  state: SessionState,
  event: SessionEvent,
): SessionState {
  switch (event.type) {
    case "START":
      return { ...initialSession, phase: "listening" };
    case "ACTIVATE":
      return { ...state, phase: "active", notice: event.message ?? null };
    case "TURN_STARTED":
      return { ...state, phase: "turning", notice: null };
    case "ADD_TURN":
      return { ...state, turns: [...state.turns, event.turn] };
    case "TURN_COMPLETE":
      return { ...state, phase: "active" };
    case "ASSISTANT_REPLY":
      return { ...state, phase: "listening", notice: event.message };
    case "FAILURE":
      return { ...state, notice: event.message };
    case "END":
      return initialSession;
  }
}
