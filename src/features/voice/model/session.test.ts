import { describe, expect, it } from "vitest";

import { initialSession, sessionReducer } from "./session";

describe("sessionReducer", () => {
  it("moves from idle to an active bilingual session", () => {
    const listening = sessionReducer(initialSession, { type: "START" });
    const active = sessionReducer(listening, { type: "ACTIVATE" });

    expect(listening.phase).toBe("listening");
    expect(active.phase).toBe("active");
  });

  it("stores every turn while exposing the newest one last", () => {
    const first = {
      id: "turn-1",
      sourceLanguage: "普通话",
      targetLanguage: "English",
      source: "你好，请问这里怎么去主会场？",
      translation: "Hello, how can I get to the main venue?",
    };
    const second = {
      id: "turn-2",
      sourceLanguage: "English",
      targetLanguage: "普通话",
      source: "Go straight and turn left at the information desk.",
      translation: "直走，在服务台左转。",
    };

    const state = sessionReducer(
      sessionReducer({ ...initialSession, phase: "active" }, { type: "ADD_TURN", turn: first }),
      { type: "ADD_TURN", turn: second },
    );

    expect(state.turns).toEqual([first, second]);
    expect(state.turns.at(-1)).toEqual(second);
  });

  it("moves through processing and playing before returning to active", () => {
    const active = { ...initialSession, phase: "active" as const };
    const processing = sessionReducer(active, { type: "PROCESSING" });
    const playing = sessionReducer(processing, { type: "PLAYING" });
    const restored = sessionReducer(playing, { type: "ACTIVATE" });

    expect(processing.phase).toBe("processing");
    expect(playing.phase).toBe("playing");
    expect(restored.phase).toBe("active");
  });

  it("returns to a clean idle state when the session ends", () => {
    const active = {
      ...initialSession,
      phase: "active" as const,
      turns: [
        {
          id: "turn-1",
          sourceLanguage: "中文",
          targetLanguage: "EN",
          source: "你好",
          translation: "Hello",
        },
      ],
    };

    expect(sessionReducer(active, { type: "END" })).toEqual(initialSession);
  });

  it("keeps the UI usable when microphone access falls back", () => {
    const state = sessionReducer(initialSession, {
      type: "FALLBACK",
      message: "无法使用麦克风，已切换为演示模式",
    });

    expect(state.phase).toBe("listening");
    expect(state.audioMode).toBe("simulated");
    expect(state.notice).toContain("演示模式");
  });
});
