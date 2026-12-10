import { expect, test } from "@playwright/test";

test.describe("navigation", () => {
  test("landing page links to the workspace", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Test REST APIs");
    await page.getByRole("link", { name: "Open workspace" }).click();
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByLabel("Request URL")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeVisible();
  });

  const pages = [
    ["/collections", "Collections"],
    ["/history", "Request history"],
    ["/environments", "Environments"],
    ["/settings", "Settings"],
    ["/learn", "API Testing Guide"],
    ["/about", "About API Client Studio"],
  ] as const;

  for (const [path, heading] of pages) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    });
  }

  test("header navigation works and sample collections are seeded", async ({ page }) => {
    await page.goto("/workspace");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Collections" })
      .click();
    await expect(page).toHaveURL(/\/collections$/);
    await expect(page.getByTestId("tree-collection")).toHaveCount(3);
    await expect(page.getByText("JSONPlaceholder API")).toBeVisible();
  });

  test("unknown routes show a 404 page", async ({ page }) => {
    const response = await page.goto("/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("Page not found")).toBeVisible();
  });
});
