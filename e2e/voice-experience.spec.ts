import { expect, test } from "@playwright/test";

const voiceButton = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: /语音会话/ });

test("keeps the Lingow experience inside one viewport", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByText("lingow", { exact: true })).toBeVisible();
  await expect(voiceButton(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "设置" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight))
    .toBe(true);
});

test("shows the bilingual subtitle and history flow", async ({ page }) => {
  await page.goto("/");
  await voiceButton(page).click();

  await expect(page.getByText("正在聆听...", { exact: true })).toBeVisible();
  await expect(page.getByText("现在可以开始翻译")).toBeVisible({ timeout: 4_000 });
  await expect(page.getByRole("button", { name: "查看完整会话记录" })).toBeVisible({ timeout: 6_000 });

  await page.getByRole("button", { name: "查看完整会话记录" }).click();
  await expect(page.getByRole("dialog", { name: "会话记录" })).toBeVisible();
});

test("keeps voice states legible with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  await expect(page.locator("main")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await voiceButton(page).click();
  await expect(page.getByTestId("active-voice-strands")).toBeVisible();
  await expect(page.getByText("正在聆听...", { exact: true })).toBeVisible();
});

test("renders painted pixels for both voice canvases", async ({ page }) => {
  const hasPaintedPixels = async (selector: string) =>
    page.locator(selector).evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext("2d");
      if (!context || canvas.width === 0 || canvas.height === 0) return false;
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.some((channel, index) => index % 4 === 3 && channel > 0);
    });

  await page.goto("/");
  await expect.poll(() => hasPaintedPixels('[data-testid="idle-voice-ring"] canvas')).toBe(true);

  await voiceButton(page).click();
  await expect.poll(() => hasPaintedPixels('[data-testid="active-voice-strands"] canvas')).toBe(true);
});

test("captures black-and-white voice states", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect.poll(() => page.locator('[data-testid="idle-voice-ring"] canvas').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext("2d");
    if (!context || canvas.width === 0 || canvas.height === 0) return false;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((channel, index) => index % 4 === 3 && channel > 0);
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("monochrome-idle.png") });

  await voiceButton(page).click();
  await page.waitForTimeout(180);
  await page.screenshot({ path: testInfo.outputPath("lateral-burst.png") });
  await expect(page.getByRole("button", { name: "查看完整会话记录" })).toBeVisible({ timeout: 6_000 });
  await page.screenshot({ path: testInfo.outputPath("monochrome-active.png") });

  await page.getByRole("button", { name: "查看完整会话记录" }).click();
  await page.screenshot({ path: testInfo.outputPath("history.png") });
});
