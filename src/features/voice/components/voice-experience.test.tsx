import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VoiceExperience } from "./voice-experience";

describe("VoiceExperience", () => {
  it("keeps a single, clear idle entry point", () => {
    render(<VoiceExperience />);

    expect(screen.getByText("lingow")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始语音会话" })).toBeVisible();
    expect(screen.getByRole("button", { name: "设置" })).toBeInTheDocument();
    expect(screen.getByText("轻触开始")).toBeInTheDocument();
    expect(screen.getByTestId("idle-voice-ring")).toBeInTheDocument();
  });

  it("enters first-sentence listening without displaying subtitles", () => {
    render(<VoiceExperience />);
    fireEvent.click(screen.getByRole("button", { name: "开始语音会话" }));

    expect(screen.getByRole("button", { name: "结束语音会话" })).toBeVisible();
    expect(screen.getByTestId("listening-voice-orb")).toBeInTheDocument();
    expect(screen.queryByText("等待讲话")).not.toBeInTheDocument();
  });
});
