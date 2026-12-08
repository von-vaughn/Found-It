import { expect, test } from "@playwright/test";

const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL ?? "admin@foundit.local";
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD ?? "Admin123!";
const EXISTING_SCHOOL_ID = "2022-00412";
const EXISTING_USER_NAME = "Demo User 2";
const EXISTING_USER_EMAIL = "user2@foundit.local";
const UNKNOWN_SCHOOL_ID = "2099-99999";

// Minimal 1x1 transparent PNG buffer for testing the Walk-In Return photo upload
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function loginAsStaff(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.getByLabel(/email/i).fill(STAFF_EMAIL);
  await page.getByRole("textbox", { name: /^password$/i }).fill(STAFF_PASSWORD);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.waitForURL(/\/admin/);
}

test.describe("Walk-in Claim & Return unified School ID lookup", () => {
  test("Walk-in Claim shows matched user info for existing School ID and only First/Last name for unknown School ID", async ({
    page,
  }) => {
    await loginAsStaff(page);
    await page.goto("/admin/walk-in");

    // Open the first available Walk-in claim modal on a received Found item
    const claimBtn = page
      .getByRole("button", { name: /walk-in claim/i })
      .first();
    await expect(claimBtn).toBeVisible({ timeout: 10_000 });
    await claimBtn.click();

    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();

    // Ensure Registered user / No account tabs are gone
    await expect(
      dialog.getByRole("tab", { name: /registered user/i }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("tab", { name: /no account/i }),
    ).toHaveCount(0);

    const schoolIdInput = dialog.locator("#walkin-claim-school-id");
    const submitBtn = dialog.getByRole("button", {
      name: /confirm & mark claimed/i,
    });

    // Initially disabled before School ID is entered
    await expect(submitBtn).toBeDisabled();

    // 1. Existing School ID -> shows user info card, no First/Last name inputs, submit enabled
    await schoolIdInput.fill(EXISTING_SCHOOL_ID);
    await expect(dialog.getByText(/registered user found/i)).toBeVisible({
      timeout: 5_000,
    });
    await expect(dialog.getByText(EXISTING_USER_NAME)).toBeVisible();
    await expect(dialog.getByText(EXISTING_USER_EMAIL)).toBeVisible();
    await expect(dialog.locator("#walkin-claim-first-name")).toHaveCount(0);
    await expect(dialog.locator("#walkin-claim-last-name")).toHaveCount(0);
    await expect(submitBtn).toBeEnabled();

    // 2. Non-existent School ID -> shows only First name & Last name (no email/contact field)
    await schoolIdInput.fill(UNKNOWN_SCHOOL_ID);
    await expect(
      dialog.getByText(/no registered account found/i),
    ).toBeVisible({ timeout: 5_000 });

    const firstNameInput = dialog.locator("#walkin-claim-first-name");
    const lastNameInput = dialog.locator("#walkin-claim-last-name");
    await expect(firstNameInput).toBeVisible();
    await expect(lastNameInput).toBeVisible();
    await expect(dialog.getByLabel(/email|contact/i)).toHaveCount(0);

    // Disabled until both First name and Last name are provided
    await expect(submitBtn).toBeDisabled();
    await firstNameInput.fill("Juan");
    await expect(submitBtn).toBeDisabled();
    await lastNameInput.fill("Dela Cruz");
    await expect(submitBtn).toBeEnabled();

    // Close modal without mutating demo data
    await dialog.getByRole("button", { name: /cancel/i }).click();
    await expect(dialog).toBeHidden();
  });

  test("Walk-in Return shows matched user info for existing School ID and only First/Last name for unknown School ID", async ({
    page,
  }) => {
    await loginAsStaff(page);
    await page.goto("/admin/walk-in?tab=returns");

    // Open the first available Walk-in return modal on a Lost item
    const returnBtn = page
      .getByRole("button", { name: /walk-in return/i })
      .first();
    await expect(returnBtn).toBeVisible({ timeout: 10_000 });
    await returnBtn.click();

    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();

    // Step 1: Upload a photo and continue to details
    await dialog
      .locator('input[type="file"]')
      .setInputFiles({
        name: "found-item.png",
        mimeType: "image/png",
        buffer: TINY_PNG_BUFFER,
      });
    await dialog.getByRole("button", { name: /^continue$/i }).click();

    // Step 2: Ensure Has Account / No Account tabs are gone
    await expect(
      dialog.getByRole("tab", { name: /has account/i }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("tab", { name: /no account/i }),
    ).toHaveCount(0);

    const schoolIdInput = dialog.locator("#walkin-return-school-id");
    const submitBtn = dialog.getByRole("button", { name: /submit details/i });
    await expect(submitBtn).toBeDisabled();

    // 1. Existing School ID -> displays matched user info, no First/Last name inputs
    await schoolIdInput.fill(EXISTING_SCHOOL_ID);
    await expect(dialog.getByText(/registered user found/i)).toBeVisible({
      timeout: 5_000,
    });
    await expect(dialog.getByText(EXISTING_USER_NAME)).toBeVisible();
    await expect(dialog.getByText(EXISTING_USER_EMAIL)).toBeVisible();
    await expect(dialog.locator("#walkin-return-first-name")).toHaveCount(0);
    await expect(dialog.locator("#walkin-return-last-name")).toHaveCount(0);

    // 2. Unknown School ID -> displays only First name & Last name (no email input)
    await schoolIdInput.fill(UNKNOWN_SCHOOL_ID);
    await expect(
      dialog.getByText(/no registered account found/i),
    ).toBeVisible({ timeout: 5_000 });

    const firstNameInput = dialog.locator("#walkin-return-first-name");
    const lastNameInput = dialog.locator("#walkin-return-last-name");
    await expect(firstNameInput).toBeVisible();
    await expect(lastNameInput).toBeVisible();
    await expect(dialog.getByLabel(/email/i)).toHaveCount(0);

    // Fill required item/pickup fields and verify submit stays disabled until First + Last name are filled
    await dialog.locator("#walkin-found-item-date").click();
    await page.getByRole("button", { name: /^today$/i }).click();
    await dialog.locator("#walkin-found-item-time").click();
    await page.getByRole("button", { name: /^now$/i }).click();
    await dialog.locator("#walkin-found-item-location").fill("Library 2nd floor");
    await dialog
      .locator("#walkin-found-item-important-details")
      .fill("Has a small sticker on the back");
    await dialog
      .locator("#walkin-return-instructions")
      .fill("Claim at OSA Window 1 with school ID");

    await expect(submitBtn).toBeDisabled();
    await firstNameInput.fill("Maria");
    await expect(submitBtn).toBeDisabled();
    await lastNameInput.fill("Santos");
    await expect(submitBtn).toBeEnabled();
  });
});
