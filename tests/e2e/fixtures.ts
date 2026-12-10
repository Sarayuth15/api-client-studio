import { expect, type Page, type Route } from "@playwright/test";

export const API = "https://api.e2e.test";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "x-request-id",
};

export interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

/**
 * Mock the fake API used by the tests. Every request is recorded so tests can
 * assert on exactly what the browser sent. No real network access happens.
 */
export async function mockApi(page: Page): Promise<RecordedRequest[]> {
  const recorded: RecordedRequest[] = [];
  await page.route(`${API}/**`, async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const url = new URL(request.url());
    recorded.push({
      method: request.method(),
      url: request.url(),
      headers: request.headers(),
      body: request.postData(),
    });

    if (url.pathname === "/slow") {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      try {
        await route.fulfill({
          status: 200,
          headers: { ...CORS, "content-type": "text/plain" },
          body: "finally",
        });
      } catch {
        /* request was aborted by the client */
      }
      return;
    }
    if (url.pathname === "/not-found") {
      await route.fulfill({
        status: 404,
        headers: { ...CORS, "content-type": "application/json" },
        body: JSON.stringify({ error: "Not found" }),
      });
      return;
    }
    await route.fulfill({
      status: request.method() === "POST" ? 201 : 200,
      headers: {
        ...CORS,
        "content-type": "application/json; charset=utf-8",
        "x-request-id": "req-123",
      },
      body: JSON.stringify({
        ok: true,
        method: request.method(),
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        received: request.postData() ? safeJson(request.postData()!) : null,
      }),
    });
  });
  return recorded;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function openWorkspace(page: Page) {
  await page.goto("/workspace");
  await expect(page.getByLabel("Request URL")).toBeVisible();
  // Wait for sample data seeding so the sidebar is stable.
  await expect(page.getByTestId("tree-collection").first()).toBeVisible();
}

export async function sendRequest(page: Page, url: string, method = "GET") {
  if (method !== "GET") await selectMethod(page, method);
  await page.getByLabel("Request URL").fill(url);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

export async function selectMethod(page: Page, method: string) {
  await page.getByRole("combobox", { name: "HTTP method" }).click();
  await page.getByRole("option", { name: method, exact: true }).click();
}

export async function selectOption(page: Page, comboboxName: string, option: string) {
  await page.getByRole("combobox", { name: comboboxName }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
