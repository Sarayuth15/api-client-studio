import { expect, test } from "@playwright/test";
import { API, mockApi, openWorkspace, sendRequest } from "./fixtures";

test.describe("history", () => {
  test("records requests, reopens them and clears history", async ({ page }) => {
    await mockApi(page);
    await openWorkspace(page);
    await sendRequest(page, `${API}/history-one`);
    await expect(page.getByTestId("response-meta")).toContainText("200");
    await sendRequest(page, `${API}/history-two`);
    await expect(page.getByTestId("response-meta")).toContainText("200");

    await page.goto("/history");
    const entries = page.getByTestId("history-entry");
    await expect(entries).toHaveCount(2);
    await expect(entries.first()).toContainText("/history-two");

    await page.getByLabel("Search history").fill("history-one");
    await expect(entries).toHaveCount(1);
    await page.getByLabel("Search history").fill("");

    await entries
      .filter({ hasText: "history-one" })
      .getByRole("button", { name: /Open in workspace|history-one/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByLabel("Request URL")).toHaveValue(`${API}/history-one`);

    await page.goto("/history");
    await page.getByRole("button", { name: "Clear history" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Clear history" }).click();
    await expect(page.getByText("No history yet")).toBeVisible();
  });

  test("does not record history when disabled", async ({ page }) => {
    await mockApi(page);
    await page.goto("/settings");
    await page.getByLabel("Record request history").click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    await openWorkspace(page);
    await sendRequest(page, `${API}/not-recorded`);
    await expect(page.getByTestId("response-meta")).toContainText("200");
    await page.goto("/history");
    await expect(page.getByText("History is disabled in Settings")).toBeVisible();
    await expect(page.getByTestId("history-entry")).toHaveCount(0);
  });
});
