import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Release GPU resources only after the visual assertions and captures finish.
  await page.evaluate(() => {
    for (const canvas of document.querySelectorAll("canvas")) {
      const context = canvas.getContext("webgl2");
      context?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }).catch(() => {
    // A browser that already closed during teardown needs no further cleanup.
  });
});

test("landing cinematic renders locally with usable navigation and scroll camera", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "Desktop cinematic visual review");
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && /webgl|shader|glsl|three/i.test(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Banjir dimulai dari saluran." })).toBeVisible();
  await expect(page.locator(".landing-canvas canvas")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".landing-world")).toHaveAttribute("data-scene-ready", "true", { timeout: 45_000 });
  await expect(page.locator(".landing-scene-loading")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Jelajahi radar" })).toHaveAttribute("href", "/dashboard");
  await expect(page.getByRole("link", { name: "Lapor kondisi saluran" })).toHaveAttribute("href", "/lapor");
  await expect(page.locator(".landing-hero > div")).toHaveCSS("opacity", "1", { timeout: 20_000 });
  await page.screenshot({ path: "validation-screenshots/landing-desktop.png", fullPage: false });

  await page.getByRole("link", { name: "Bagaimana satu foto menjadi peringatan?" }).click();
  await expect(page.getByRole("heading", { name: "Laporkan saluran tersumbat sebelum hujan turun" })).toBeInViewport();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "validation-screenshots/landing-laporan.png", fullPage: false });

  await page.evaluate(() => window.scrollBy({ top: window.innerHeight * 0.8, behavior: "instant" }));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "validation-screenshots/landing-aliran.png", fullPage: false });

  await page.evaluate(() => {
    const cinema = document.querySelector(".landing-cinema") as HTMLElement | null;
    const top = cinema ? Math.max(0, cinema.offsetTop + cinema.offsetHeight - window.innerHeight - 20) : window.innerHeight * 2.2;
    window.scrollTo({ top, behavior: "instant" });
  });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: "validation-screenshots/landing-siaga.png", fullPage: false });
  expect(errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("mobile landing preserves readable copy and 3D navigation", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "Mobile cinematic visual review");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Banjir dimulai dari saluran." })).toBeVisible();
  await expect(page.locator(".landing-canvas canvas")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".landing-world")).toHaveAttribute("data-scene-ready", "true", { timeout: 45_000 });
  await expect(page.locator(".landing-scene-loading")).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(page.getByRole("link", { name: "Lapor", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator(".landing-hero > div")).toHaveCSS("opacity", "1", { timeout: 20_000 });
  await page.screenshot({ path: "validation-screenshots/landing-mobile.png", fullPage: false });
  await page.getByRole("link", { name: "Lapor kondisi saluran" }).click();
  await expect(page).toHaveURL(/\/lapor$/);
});

test("reduced motion uses static scene without starting WebGL animation", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "Reduced-motion visual review");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Banjir dimulai dari saluran." })).toBeVisible();
  await expect(page.locator(".landing-static-city")).toBeVisible();
  await expect(page.locator(".landing-canvas canvas")).toHaveCount(0);
  await expect(page.locator(".landing-hero > div")).toHaveCSS("opacity", "1", { timeout: 20_000 });
  await page.screenshot({ path: "validation-screenshots/landing-reduced.png", fullPage: false });
});
