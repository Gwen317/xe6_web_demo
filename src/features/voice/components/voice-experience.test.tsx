import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VoiceExperience } from "./voice-experience";

const mockCapture = {
  start: vi.fn(),
  stop: vi.fn(),
  setBusy: vi.fn(),
  setSpeaking: vi.fn(),
  setCooldownUntil: vi.fn(),
  isRunning: false,
};

vi.mock("../lib/audio-capture", () => ({
  AudioCapture: vi.fn(function AudioCaptureMock(options: {
    onUtterance?: (blob: Blob) => void;
  }) {
    mockCapture.start.mockImplementation(async () => {
      queueMicrotask(() => {
        options.onUtterance?.(new Blob(["wav"], { type: "audio/wav" }));
      });
    });
    return mockCapture;
  }),
}));

describe("VoiceExperience", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.includes("/health")) {
          return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
        }

        if (url.includes("/api/translate-utterance")) {
          return new Response(
            JSON.stringify({
              command: null,
              transcript: "你好，请问这里怎么去主会场？",
              translated: "Hello, how can I get to the main venue?",
              source_language: "mandarin",
              target_language: "english",
              should_speak: false,
              wechat_delivery: "skipped",
            }),
            { status: 200 },
          );
        }

        return new Response("not found", { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("starts with one primary voice entry point and a settings icon", () => {
    render(<VoiceExperience />);

    expect(screen.getByText("lingow")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始语音会话" })).toBeVisible();
    expect(screen.getByRole("button", { name: "设置" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /语音会话/ })).toHaveLength(1);
    expect(screen.getByText("轻触开始")).toBeInTheDocument();
    expect(screen.getByTestId("idle-voice-ring")).toBeInTheDocument();
    expect(screen.queryByTestId("active-voice-strands")).toBeNull();
  });

  it("opens the curved settings wheel from the header", () => {
    render(<VoiceExperience />);

    fireEvent.click(screen.getByRole("button", { name: "设置" }));

    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(
      screen.getByRole("listbox", { name: "设置选项" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(9);
    expect(screen.getByText("482 分钟可用")).toBeInTheDocument();
  });

  it("connects to the backend and shows the newest bilingual turn", async () => {
    render(<VoiceExperience />);

    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    await waitFor(() => {
      expect(screen.getByText("正在聆听")).toBeInTheDocument();
    });
    expect(screen.getByTestId("active-voice-strands")).toBeInTheDocument();
    expect(screen.queryByTestId("idle-voice-ring")).toBeNull();

    await waitFor(() => {
      expect(
        screen.getByText("Hello, how can I get to the main venue?"),
      ).toBeInTheDocument();
    });
  });

  it("opens the complete history from the newest subtitle", async () => {
    render(<VoiceExperience />);
    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    await waitFor(() => {
      expect(
        screen.getByText("Hello, how can I get to the main venue?"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /完整会话记录/ }));
    expect(screen.getByRole("dialog", { name: /会话记录/ })).toBeInTheDocument();
    expect(screen.getAllByTestId("history-turn")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /关闭会话记录/ }));
    expect(screen.queryByRole("dialog", { name: /会话记录/ })).toBeNull();
  });

  it("ends the session from the same central control", async () => {
    render(<VoiceExperience />);
    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    await waitFor(() => {
      expect(screen.getByText("正在聆听")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "结束语音会话" }));
    expect(screen.getByRole("button", { name: "开始语音会话" })).toBeVisible();
    expect(screen.getByText("轻触开始")).toBeInTheDocument();
  });
});
