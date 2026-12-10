import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { API, mockApi, openWorkspace, selectOption } from "./fixtures";

test.describe("collections", () => {
  test("creates a collection and saves a request into it", async ({ page }) => {
    await mockApi(page);
    await page.goto("/collections");
    await expect(page.getByTestId("tree-collection")).toHaveCount(3);
    await page.getByRole("button", { name: "New collection" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("E2E Collection");
    await page.getByRole("button", { name: "Create" }).click();
    await expect(
      page.getByTestId("tree-collection").filter({ hasText: "E2E Collection" }),
    ).toBeVisible();

    await page.goto("/workspace");
    await expect(page.getByLabel("Request URL")).toBeVisible();
    await page.getByLabel("Request URL").fill(`${API}/orders`);
    await page.getByRole("button", { name: "Save request" }).click();
    await page.getByLabel("Request name").fill("List orders");
    await selectOption(page, "Collection", "E2E Collection");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText('Saved "List orders"')).toBeVisible();

    // The tab is now linked to the saved request.
    await expect(
      page.getByRole("tablist", { name: "Open requests" }).getByRole("tab", { selected: true }),
    ).toContainText("List orders");

    // It appears in the sidebar tree and can be re-opened.
    await page.getByTestId("tree-collection").filter({ hasText: "E2E Collection" }).click();
    const item = page.getByTestId("tree-request").filter({ hasText: "List orders" });
    await expect(item).toBeVisible();
    await page.getByRole("button", { name: "New request tab" }).click();
    await item.getByRole("button", { name: "GET List orders", exact: true }).click();
    await expect(page.getByLabel("Request URL")).toHaveValue(`${API}/orders`);

    // Persisted in IndexedDB: still there after a reload.
    await page.goto("/collections");
    await page.getByTestId("tree-collection").filter({ hasText: "E2E Collection" }).click();
    await expect(page.getByTestId("tree-request").filter({ hasText: "List orders" })).toBeVisible();
  });

  test("deletes a collection after confirmation", async ({ page }) => {
    await page.goto("/collections");
    await page.getByRole("button", { name: "Actions for collection REST Countries API" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("permanently deleted");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByTestId("tree-collection")).toHaveCount(2);
  });

  test("imports a Postman v2.1 collection and exports it again", async ({ page }) => {
    await openWorkspace(page);
    await page.goto("/collections");
    const postman = {
      info: {
        name: "Imported Shop API",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      event: [{ listen: "test", script: { exec: ["pm.test()"] } }],
      item: [
        {
          name: "Orders",
          item: [
            {
              name: "Create order",
              request: {
                method: "POST",
                url: "https://shop.example.com/orders",
                header: [{ key: "Content-Type", value: "application/json" }],
                auth: { type: "bearer", bearer: [{ key: "token", value: "imported-secret" }] },
                body: { mode: "raw", raw: '{"sku":"A1"}', options: { raw: { language: "json" } } },
              },
            },
          ],
        },
      ],
    };

    await page.getByRole("button", { name: "Import collections" }).click();
    await page.getByLabel("Collection file").setInputFiles({
      name: "shop.postman_collection.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(postman)),
    });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByTestId("import-warnings")).toContainText("scripts");
    await expect(page.getByTestId("import-warnings")).toContainText("Credentials");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(
      page.getByTestId("tree-collection").filter({ hasText: "Imported Shop API" }),
    ).toBeVisible();

    // Export as Postman v2.1 and verify the file.
    await page.getByRole("button", { name: "Export" }).click();
    await selectOption(page, "Collection to export", "Imported Shop API");
    await selectOption(page, "Export format", "Postman Collection v2.1");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("Imported-Shop-API.postman_collection.json");
    const text = readFileSync((await download.path())!, "utf8");
    const exported = JSON.parse(text);
    expect(exported.info.schema).toContain("v2.1.0");
    expect(exported.item[0].name).toBe("Orders");
    expect(exported.item[0].item[0].request.body.raw).toBe('{"sku":"A1"}');
    expect(text).not.toContain("imported-secret");
  });

  test("shows clear errors for invalid import files", async ({ page }) => {
    await page.goto("/collections");
    await page.getByRole("button", { name: "Import collections" }).click();
    await page.getByLabel("…or paste JSON").fill('{"hello": "world"}');
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByTestId("import-error")).toContainText("Unrecognized file format");
    await page.getByLabel("…or paste JSON").fill("{not json");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByTestId("import-error")).toContainText("not valid JSON");
  });
});
