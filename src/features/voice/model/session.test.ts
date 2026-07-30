import { describe, expect, it } from "vitest";

import { initialSession, sessionReducer } from "./session";

const firstTurn = {
  id: "turn-1",
  sourceLanguage: "中文",
  targetLanguage: "EN",
  source: "你好，欢迎参加会议。",
  translation: "Hello, welcome to the meeting.",
};

describe("sessionReducer", () => {
  it("moves through the intentional voice-session phases", () => {
    const listening = sessionReducer(initialSession, { type: "START" });
    const active = sessionReducer(listening, { type: "ACTIVATE" });
    const turning = sessionReducer(active, { type: "TURN_STARTED" });

    expect(listening.phase).toBe("listening");
    expect(active.phase).toBe("active");
    expect(turning.phase).toBe("turning");
  });

  it("updates the subtitle source with the latest translation turn", () => {
    const state = sessionReducer(
      sessionReducer({ ...initialSession, phase: "turning" }, { type: "ADD_TURN", turn: firstTurn }),
      { type: "TURN_COMPLETE" },
    );

    expect(state.phase).toBe("active");
    expect(state.turns.at(-1)).toEqual(firstTurn);
  });

  it("keeps a non-start reply in listening instead of opening a session", () => {
    const state = sessionReducer(sessionReducer(initialSession, { type: "START" }), {
      type: "ASSISTANT_REPLY",
      message: "请说“开始中英同传”来启动。",
    });

    expect(state.phase).toBe("listening");
    expect(state.turns).toEqual([]);
  });

  it("returns to a clean idle state when the session ends", () => {
    const active = { ...initialSession, phase: "active" as const, turns: [firstTurn] };
    expect(sessionReducer(active, { type: "END" })).toEqual(initialSession);
  });
});
