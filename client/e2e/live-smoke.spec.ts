import process from "node:process";
import { expect, test } from "@playwright/test";

const LIVE_URL = process.env.PLAYWRIGHT_BASE_URL?.trim();

test.describe("Live production smoke tests (read-only)", () => {
  test.skip(
    !LIVE_URL,
    "Set PLAYWRIGHT_BASE_URL (or run `npm run test:live`) to run live production checks.",
  );

  // Render free tier can take up to ~50s to wake from sleep.
  test.setTimeout(90_000);

  test("API proxy endpoints respond 200 with valid JSON", async ({ request }) => {
    const categoriesRes = await request.get("/api/categories", { timeout: 65_000 });
    expect(categoriesRes.status()).toBe(200);
    const categories = await categoriesRes.json();
    expect(Array.isArray(categories) || Array.isArray(categories?.categories)).toBe(true);

    const buildingsRes = await request.get("/api/buildings", { timeout: 30_000 });
    expect(buildingsRes.status()).toBe(200);
    const buildings = await buildingsRes.json();
    expect(Array.isArray(buildings) || Array.isArray(buildings?.buildings)).toBe(true);

    const itemsRes = await request.get("/api/items", { timeout: 30_000 });
    expect(itemsRes.status()).toBe(200);
    const items = await itemsRes.json();
    expect(items).toBeTruthy();
  });

  test("homepage loads with no uncaught errors or 5xx responses", async ({ page }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page).toHaveTitle(/FoundIt|Found-It/i);
    await expect(page.locator("main")).toBeVisible();
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(serverErrors, `Server 5xx responses: ${serverErrors.join("; ")}`).toEqual([]);
  });

  test("SPA deep link /admin/users loads app instead of 404", async ({ page }) => {
    const res = await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    await expect(page.locator("#root")).not.toBeEmpty();
  });

  test("Sign In modal opens and renders email and password fields", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });

    const signInButton = page.getByRole("button", { name: /sign in/i }).first();
    await expect(signInButton).toBeVisible();
    await signInButton.click();

    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });
});
