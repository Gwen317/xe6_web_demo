import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VoiceExperience } from "./voice-experience";

describe("VoiceExperience", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it("moves into translation and shows the newest bilingual turn", () => {
    render(<VoiceExperience />);

    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));
    expect(screen.getByText("正在聆听...", { exact: true })).toBeInTheDocument();
    expect(screen.queryByTestId("activation-rings")).toBeNull();
    expect(screen.getByTestId("active-voice-strands")).toBeInTheDocument();
    expect(screen.queryByTestId("idle-voice-ring")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2300);
    });
    expect(screen.getByText("现在可以开始翻译")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(
      screen.getByText("Hello, how can I get to the main venue?"),
    ).toBeInTheDocument();
  });

  it("opens the complete history from the newest subtitle", () => {
    render(<VoiceExperience />);
    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    act(() => {
      vi.advanceTimersByTime(6600);
    });

    fireEvent.click(screen.getByRole("button", { name: /完整会话记录/ }));
    expect(screen.getByRole("dialog", { name: /会话记录/ })).toBeInTheDocument();
    expect(screen.getAllByTestId("history-turn")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: /关闭会话记录/ }));
    expect(screen.queryByRole("dialog", { name: /会话记录/ })).toBeNull();
  });

  it("ends the session from the same central control", () => {
    render(<VoiceExperience />);
    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    act(() => {
      vi.advanceTimersByTime(2300);
    });

    fireEvent.click(screen.getByRole("button", { name: "结束语音会话" }));
    expect(screen.getByRole("button", { name: "开始语音会话" })).toBeVisible();
    expect(screen.getByText("轻触开始")).toBeInTheDocument();
  });
});
