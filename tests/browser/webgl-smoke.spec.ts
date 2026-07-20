import { expect, test } from "@playwright/test";

const shaderErrorPattern =
  /webgl|glsl|shader|fragment program|vertex program|program link/i;

test("starts the WebGL renderer and keeps the API dialog keyboard-contained", async ({
  page,
}) => {
  const runtimeFailures: string[] = [];

  page.on("pageerror", (error) => {
    runtimeFailures.push(`pageerror: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && shaderErrorPattern.test(message.text())) {
      runtimeFailures.push(`console: ${message.text()}`);
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });

  const cesiumCanvas = page.locator(".cesium-widget canvas").first();
  await expect(cesiumCanvas).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      () =>
        cesiumCanvas.evaluate((canvas) => {
          const element = canvas as HTMLCanvasElement;
          const context =
            element.getContext("webgl2") ?? element.getContext("webgl");
          return context ? !context.isContextLost() : false;
        }),
      { message: "Cesium should own a live WebGL context", timeout: 30_000 },
    )
    .toBe(true);

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

  expect(runtimeFailures, runtimeFailures.join("\n")).toEqual([]);

  const runtimeStatus = page.locator(".runtime-status");
  await expect(runtimeStatus).toContainText(
    /Add a Cesium ion token|depth active/,
    { timeout: 60_000 },
  );
  await expect(page.locator(".renderer-preparation")).toHaveAttribute(
    "aria-hidden",
    "true",
    { timeout: 30_000 },
  );
  await expect(page.locator(".cloud-lab")).toHaveAttribute(
    "aria-busy",
    "false",
  );

  const apiSettingsButton = page.getByRole("button", { name: "API settings" });
  const dialog = page.getByRole("dialog", { name: "Connect map services" });
  if (await dialog.isVisible()) {
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }

  await apiSettingsButton.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Cesium ion access token")).toBeFocused();

  const focusableElements = dialog.locator(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  await focusableElements.last().focus();
  await page.keyboard.press("Tab");
  await expect(focusableElements.first()).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(apiSettingsButton).toBeFocused();
});
