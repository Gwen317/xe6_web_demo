import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LatestTranslation } from "./latest-translation";

describe("LatestTranslation", () => {
  it("shows a waiting subtitle until the first turn arrives", () => {
    render(<LatestTranslation onOpen={vi.fn()} />);
    expect(screen.getByText("等待讲话")).toBeInTheDocument();
  });

  it("replaces the waiting state with the newest source and translation", () => {
    const onOpen = vi.fn();
    render(
      <LatestTranslation
        onOpen={onOpen}
        turn={{
          id: "turn-1",
          sourceLanguage: "中文",
          targetLanguage: "EN",
          source: "欢迎各位。",
          translation: "Welcome, everyone.",
        }}
      />,
    );
    expect(screen.getByText("欢迎各位。")).toBeInTheDocument();
    expect(screen.getByText("Welcome, everyone.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看完整会话记录" }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
