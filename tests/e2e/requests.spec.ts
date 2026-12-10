import { expect, test } from "@playwright/test";
import { API, mockApi, openWorkspace, selectMethod, sendRequest } from "./fixtures";

test.describe("sending requests", () => {
  test("sends a GET request and displays the response", async ({ page }) => {
    const recorded = await mockApi(page);
    await openWorkspace(page);
    await sendRequest(page, `${API}/users?role=admin&tag=a&tag=b`);

    const meta = page.getByTestId("response-meta");
    await expect(meta).toContainText("200");
    await expect(page.getByTestId("response-time")).toHaveText(/\d+(\.\d+)? (ms|s)/);
    await expect(page.getByTestId("response-size")).toHaveText(/\d+ B|KB/);

    await page.getByRole("radio", { name: "raw" }).click();
    await expect(page.getByTestId("response-raw")).toContainText('"path":"/users"');
    await expect(page.getByTestId("response-raw")).toContainText('"role":"admin"');

    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.method).toBe("GET");
    expect(recorded[0]!.url).toBe(`${API}/users?role=admin&tag=a&tag=b`);

    // Params table was synced from the URL (duplicate keys preserved).
    await expect(page.getByLabel("Query parameters key 3")).toHaveValue("tag");

    // Response headers are listed.
    await page.getByRole("tab", { name: /Headers \(\d+\)/ }).click();
    await expect(page.getByRole("table", { name: "Response headers" })).toContainText(
      "x-request-id",
    );
  });

  test("sends a POST request with a JSON body", async ({ page }) => {
    const recorded = await mockApi(page);
    await openWorkspace(page);
    await selectMethod(page, "POST");
    await page.getByLabel("Request URL").fill(`${API}/posts`);
    await page.getByRole("tab", { name: /^Body/ }).click();
    await page.getByRole("radio", { name: "JSON" }).click();

    const editor = page.getByTestId("json-body-editor");
    await expect(editor.locator(".monaco-editor")).toBeVisible();
    await editor.locator(".monaco-editor .view-lines").click();
    await page.keyboard.insertText('{"title":"Hello","userId":7}');
    await expect(page.getByTestId("json-validation")).toHaveText(/Valid JSON/);

    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("response-meta")).toContainText("201");

    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.method).toBe("POST");
    expect(JSON.parse(recorded[0]!.body!)).toEqual({ title: "Hello", userId: 7 });
    expect(recorded[0]!.headers["content-type"]).toBe("application/json");

    await page.getByRole("radio", { name: "raw" }).click();
    await expect(page.getByTestId("response-raw")).toContainText(
      '"received":{"title":"Hello","userId":7}',
    );
  });

  test("validates invalid URLs before sending", async ({ page }) => {
    const recorded = await mockApi(page);
    await openWorkspace(page);
    await sendRequest(page, "ftp://example.com/file");
    await expect(page.getByTestId("url-error")).toContainText("Only http and https are allowed");

    await sendRequest(page, "not a url");
    await expect(page.getByTestId("url-error")).toBeVisible();
    expect(recorded).toHaveLength(0);
    await expect(page.getByText("No response yet")).toBeVisible();
  });

  test("cancels an ongoing request", async ({ page }) => {
    await mockApi(page);
    await openWorkspace(page);
    await sendRequest(page, `${API}/slow`);
    await expect(page.getByTestId("response-loading")).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    const error = page.getByTestId("response-error");
    await expect(error).toHaveAttribute("data-kind", "cancelled");
    await expect(error).toContainText("Request cancelled");
  });

  test("reports timeouts and network errors", async ({ page }) => {
    await mockApi(page);
    await page.route("https://blocked.e2e.test/**", (route) => route.abort("failed"));
    await openWorkspace(page);

    await sendRequest(page, "https://blocked.e2e.test/data");
    await expect(page.getByTestId("response-error")).toHaveAttribute("data-kind", "network");
    await expect(page.getByTestId("response-error")).toContainText("CORS");

    await page.getByRole("tab", { name: "Settings" }).click();
    await page.getByLabel("Timeout (milliseconds)").fill("300");
    await sendRequest(page, `${API}/slow`);
    await expect(page.getByTestId("response-error")).toHaveAttribute("data-kind", "timeout");
  });

  test("shows error responses and generates code with masked secrets", async ({ page }) => {
    const recorded = await mockApi(page);
    await openWorkspace(page);
    await page.getByLabel("Request URL").fill(`${API}/not-found`);
    await page.getByRole("tab", { name: /^Authorization/ }).click();
    await page.getByRole("combobox", { name: "Auth type" }).click();
    await page.getByRole("option", { name: "Bearer Token" }).click();
    await page.getByLabel("Token").fill("top-secret-token");
    await expect(page.getByLabel("Authentication preview")).not.toContainText("top-secret-token");

    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("response-meta")).toContainText("404");
    expect(recorded[0]!.headers.authorization).toBe("Bearer top-secret-token");

    await page.getByRole("tab", { name: "Code" }).click();
    const snippet = page.getByTestId("code-snippet");
    await expect(snippet).toContainText("curl");
    await expect(snippet).toContainText("redacted");
    await expect(snippet).not.toContainText("top-secret-token");
  });
});
