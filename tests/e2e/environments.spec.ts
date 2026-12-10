import { expect, test } from "@playwright/test";
import { API, mockApi, openWorkspace, selectOption } from "./fixtures";

test.describe("environments", () => {
  test("creates an environment and resolves its variables in requests", async ({ page }) => {
    const recorded = await mockApi(page);
    await page.goto("/environments");
    await expect(page.getByText("Demo").first()).toBeVisible();
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("Staging");
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText('Environment "Staging" created')).toBeVisible();

    await page.getByLabel("Variable value 1").fill(API);
    await page.getByRole("button", { name: "Add variable" }).click();
    await page.getByLabel("Variable name 2").fill("apiToken");
    await page.getByLabel("Variable value 2").fill("env-secret-value");
    await page.getByRole("button", { name: "Mark variable 2 as secret" }).click();
    await page.getByRole("button", { name: "Add variable" }).click();
    await page.getByLabel("Variable name 3").fill("userId");
    await page.getByLabel("Variable value 3").fill("42");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Environment saved")).toBeVisible();
    await page.getByRole("button", { name: "Set active" }).click();

    // Navigate client-side: secret values live in memory and a full reload would clear them.
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Workspace" })
      .click();
    await expect(page.getByLabel("Request URL")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Active environment" }).first()).toContainText(
      "Staging",
    );
    await page.getByLabel("Request URL").fill("{{baseUrl}}/users/{{userId}}?token={{apiToken}}");
    await expect(page.getByTestId("final-url")).toContainText(`${API}/users/42?token=`);
    // Secret values are masked in the preview.
    await expect(page.getByTestId("final-url")).not.toContainText("env-secret-value");

    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("response-meta")).toContainText("200");
    expect(recorded[0]!.url).toBe(`${API}/users/42?token=env-secret-value`);
  });

  test("warns about unresolved variables", async ({ page }) => {
    await openWorkspace(page);
    await selectOption(page, "Active environment", "No environment");
    await page.getByLabel("Request URL").fill("{{baseUrl}}/posts/{{postId}}");
    await expect(page.getByTestId("unresolved-warning")).toContainText("{{baseUrl}}");
    await expect(page.getByTestId("unresolved-warning")).toContainText("{{postId}}");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("url-error")).toBeVisible();
  });
});

test("secret environment values are not persisted without consent", async ({ page }) => {
  await page.goto("/environments");
  await page.getByLabel("Variable value 3").fill("only-in-memory");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Environment saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Variable name 3")).toHaveValue("token");
  await expect(page.getByLabel("Variable value 3")).toHaveValue("");
});
