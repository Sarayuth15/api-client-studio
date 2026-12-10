import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSampleBundles } from "@/data/samples";
import jsonplaceholder from "@/data/samples/jsonplaceholder.postman_collection.json";
import { createBackup, restoreBackup } from "@/lib/db/backup";
import {
  createCollection,
  createFolder,
  deleteCollection,
  deleteFolder,
  duplicateRequest,
  getCollectionBundle,
  getRequest,
  listCollections,
  listRequests,
  moveRequestInOrder,
  saveRequest,
} from "@/lib/db/collections-repo";
import { AppDatabase, setDb } from "@/lib/db/database";
import {
  listEnvironments,
  saveEnvironment,
  createEnvironment,
  createVariable,
} from "@/lib/db/environments-repo";
import { addHistoryEntry, clearHistory, filterHistory, listHistory } from "@/lib/db/history-repo";
import { seedIfNeeded } from "@/lib/db/seed";
import { getSettings, updateSettings } from "@/lib/db/settings-repo";
import { parseImportText } from "@/lib/import-export";
import { exportNative } from "@/lib/import-export/native";
import { exportPostman, importPostman } from "@/lib/import-export/postman";
import { createKeyValue, createRequest } from "@/lib/request/factory";
import { secretMemory } from "@/lib/secrets/secrets";

let db: AppDatabase;
let counter = 0;

beforeEach(async () => {
  db = new AppDatabase(`test-db-${Date.now()}-${counter++}`);
  setDb(db);
  await db.open();
  secretMemory.clear();
});

afterEach(async () => {
  db.close();
  await db.delete();
  setDb(null);
});

describe("Postman v2.1 import/export", () => {
  it("imports the sample collection with folders and requests", () => {
    const result = importPostman(jsonplaceholder);
    expect(result.bundle.collection.name).toBe("JSONPlaceholder API");
    expect(result.bundle.folders.map((f) => f.name)).toEqual(["Posts", "Users"]);
    const post = result.bundle.requests.find((r) => r.name === "POST a new post")!;
    expect(post.method).toBe("POST");
    expect(post.body.mode).toBe("json");
    expect(post.headers[0]).toMatchObject({ key: "Content-Type", value: "application/json" });
    const byUser = result.bundle.requests.find(
      (r) => r.name === "GET posts by user (query param)",
    )!;
    expect(byUser.params).toEqual([
      expect.objectContaining({ key: "userId", value: "1", enabled: true }),
    ]);
  });

  it("does not import credentials by default and warns about unsupported features", () => {
    const collection = {
      info: {
        name: "Secured",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      auth: { type: "bearer", bearer: [{ key: "token", value: "root-token" }] },
      event: [{ listen: "prerequest", script: { exec: ["console.log(1)"] } }],
      variable: [
        { key: "baseUrl", value: "https://x.test" },
        { key: "apiToken", value: "shh" },
      ],
      item: [
        { name: "Inherited", request: { method: "GET", url: "{{baseUrl}}/a" } },
        {
          name: "Own auth",
          request: {
            method: "post",
            url: {
              raw: "https://x.test/b?x=1",
              query: [
                { key: "x", value: "1" },
                { key: "y", value: "2", disabled: true },
              ],
            },
            auth: {
              type: "basic",
              basic: [
                { key: "username", value: "u" },
                { key: "password", value: "p" },
              ],
            },
            body: { mode: "graphql", graphql: { query: "{a}" } },
          },
        },
      ],
    };
    const result = importPostman(collection);
    const [inherited, own] = result.bundle.requests;
    expect(inherited!.auth.type).toBe("bearer");
    expect(inherited!.auth.bearer.token).toBe("");
    expect(own!.auth.basic).toEqual({ username: "u", password: "" });
    expect(own!.params.map((p) => [p.key, p.enabled])).toEqual([
      ["x", true],
      ["y", false],
    ]);
    expect(result.warnings.join(" ")).toMatch(/scripts/);
    expect(result.warnings.join(" ")).toMatch(/GraphQL/);
    expect(result.warnings.join(" ")).toMatch(/Credentials/);
    expect(result.variables.find((v) => v.key === "apiToken")).toMatchObject({
      secret: true,
      value: "",
    });

    const withSecrets = importPostman(collection, { includeSecrets: true });
    expect(withSecrets.bundle.requests[0]!.auth.bearer.token).toBe("root-token");
  });

  it("round-trips through export", () => {
    const original = importPostman(jsonplaceholder).bundle;
    const reimported = importPostman(JSON.parse(exportPostman(original))).bundle;
    expect(reimported.requests.map((r) => [r.name, r.method, r.url])).toEqual(
      original.requests.map((r) => [r.name, r.method, r.url]),
    );
    expect(reimported.folders.map((f) => f.name)).toEqual(original.folders.map((f) => f.name));
  });

  it("never exports secrets by default", () => {
    const bundle = buildSampleBundles()[0]!;
    bundle.requests[0]!.auth.type = "bearer";
    bundle.requests[0]!.auth.bearer.token = "leak-me";
    bundle.requests[0]!.headers.push(createKeyValue({ key: "X-API-Key", value: "leak-key" }));
    expect(exportPostman(bundle)).not.toContain("leak-me");
    expect(exportPostman(bundle)).not.toContain("leak-key");
    expect(exportNative([bundle])).not.toContain("leak-me");
    expect(exportNative([bundle], [], { includeSecrets: true })).toContain("leak-me");
  });

  it("rejects invalid or unsupported files with clear errors", () => {
    expect(() => parseImportText("not json")).toThrow(/not valid JSON/);
    expect(() => parseImportText("{}")).toThrow(/Unrecognized file format/);
    expect(() =>
      parseImportText(
        JSON.stringify({
          info: {
            name: "x",
            schema: "https://schema.getpostman.com/json/collection/v2.0.0/collection.json",
          },
          item: [],
        }),
      ),
    ).toThrow(/v2.1/);
    expect(() =>
      parseImportText(
        JSON.stringify({
          format: "api-client-studio",
          version: 1,
          collections: [{ collection: { id: 1 } }],
        }),
      ),
    ).toThrow(/Invalid API Client Studio file/);
  });
});

describe("native import/export", () => {
  it("round-trips and regenerates ids", () => {
    const bundles = buildSampleBundles();
    const text = exportNative(bundles);
    const parsed = parseImportText(text);
    expect(parsed.format).toBe("api-client-studio");
    expect(parsed.bundles).toHaveLength(3);
    expect(parsed.bundles[0]!.collection.id).not.toBe(bundles[0]!.collection.id);
    const folderIds = new Set(parsed.bundles[0]!.folders.map((f) => f.id));
    parsed.bundles[0]!.requests.filter((r) => r.folderId).forEach((r) =>
      expect(folderIds.has(r.folderId!)).toBe(true),
    );
  });
});

describe("IndexedDB repositories", () => {
  it("creates collections, folders and requests and cascades deletes", async () => {
    const collection = await createCollection("My API");
    const folder = await createFolder(collection.id, null, "Users");
    const sub = await createFolder(collection.id, folder.id, "Admin");
    const r1 = await saveRequest(
      createRequest({
        name: "A",
        url: "https://a.test",
        collectionId: collection.id,
        folderId: sub.id,
      }),
      false,
    );
    await saveRequest(
      createRequest({
        name: "B",
        url: "https://b.test",
        collectionId: collection.id,
        folderId: null,
      }),
      false,
    );
    expect(await listCollections()).toHaveLength(1);
    expect(await listRequests(collection.id)).toHaveLength(2);

    await deleteFolder(folder.id);
    expect(await getRequest(r1.id)).toBeUndefined();
    expect(await listRequests(collection.id)).toHaveLength(1);

    await deleteCollection(collection.id);
    expect(await listCollections()).toHaveLength(0);
    expect(await db.requests.count()).toBe(0);
  });

  it("strips secrets without consent but keeps them in memory for the session", async () => {
    const collection = await createCollection("Secure");
    const request = createRequest({
      name: "Me",
      url: "https://a.test/me",
      collectionId: collection.id,
    });
    request.auth.type = "bearer";
    request.auth.bearer.token = "abc";
    await saveRequest(request, false);
    expect((await db.requests.get(request.id))!.auth.bearer.token).toBe("");
    expect((await getRequest(request.id))!.auth.bearer.token).toBe("abc");

    secretMemory.clear(); // simulate a page reload
    expect((await getRequest(request.id))!.auth.bearer.token).toBe("");

    await saveRequest(request, true); // explicit consent
    expect((await db.requests.get(request.id))!.auth.bearer.token).toBe("abc");
  });

  it("duplicates and reorders requests", async () => {
    const collection = await createCollection("Order");
    const a = await saveRequest(
      createRequest({ name: "A", url: "https://a.test", collectionId: collection.id }),
      false,
    );
    await saveRequest(
      createRequest({ name: "B", url: "https://b.test", collectionId: collection.id }),
      false,
    );
    await duplicateRequest(a.id);
    expect((await listRequests(collection.id)).map((r) => r.name)).toEqual(["A", "B", "A (copy)"]);
    await moveRequestInOrder(a.id, 1);
    expect((await listRequests(collection.id)).map((r) => r.name)).toEqual(["B", "A", "A (copy)"]);
    expect(await moveRequestInOrder(a.id, -1)).toBe(true);
    const bundle = await getCollectionBundle(collection.id);
    expect(bundle?.requests.map((r) => r.name)).toEqual(["A", "B", "A (copy)"]);
  });

  it("keeps secret environment values out of storage", async () => {
    const env = await createEnvironment("Prod", [
      createVariable({ key: "baseUrl", value: "https://prod.test" }),
      createVariable({ key: "token", value: "prod-secret", secret: true }),
    ]);
    const stored = await db.environments.get(env.id);
    expect(stored!.variables.find((v) => v.key === "token")!.value).toBe("");
    expect((await listEnvironments())[0]!.variables.find((v) => v.key === "token")!.value).toBe(
      "prod-secret",
    );
    await expect(
      saveEnvironment(
        { ...env, variables: [createVariable({ key: "a" }), createVariable({ key: "a" })] },
        false,
      ),
    ).rejects.toThrow(/more than once/);
  });

  it("records sanitized history, enforces limits and can be disabled", async () => {
    const request = createRequest({
      url: "https://a.test?api_key=k1",
      body: { mode: "json", json: '{"password":"x"}', text: "", urlencoded: [], multipart: [] },
    });
    request.auth.type = "basic";
    request.auth.basic = { username: "u", password: "p" };
    const settings = { historyEnabled: true, historyLimit: 10, historyStoreBodies: false };
    const entry = await addHistoryEntry(
      {
        request,
        resolvedUrl: "https://a.test?api_key=k1",
        secretValues: ["k1"],
        status: 200,
        statusText: "OK",
        durationMs: 12.6,
        responseSize: 10,
        outcome: "success",
      },
      settings,
    );
    expect(entry!.resolvedUrl).toBe("https://a.test?api_key=***");
    expect(entry!.request.auth.basic.password).toBe("");
    expect(entry!.request.body.json).toBe("");
    expect(entry!.durationMs).toBe(13);

    for (let i = 0; i < 12; i++) {
      await addHistoryEntry(
        {
          request,
          resolvedUrl: `https://a.test/${i}`,
          secretValues: [],
          status: 200,
          statusText: "OK",
          durationMs: 1,
          responseSize: 1,
          outcome: "success",
        },
        settings,
      );
    }
    const all = await listHistory();
    expect(all).toHaveLength(10);
    expect(filterHistory(all, "a.test/11", "ALL")).toHaveLength(1);
    expect(filterHistory(all, "", "POST")).toHaveLength(0);

    expect(
      await addHistoryEntry(
        {
          request,
          resolvedUrl: "x",
          secretValues: [],
          status: 0,
          statusText: "",
          durationMs: 0,
          responseSize: 0,
          outcome: "error",
        },
        { ...settings, historyEnabled: false },
      ),
    ).toBeNull();
    await clearHistory();
    expect(await listHistory()).toHaveLength(0);
  });

  it("persists settings with defaults", async () => {
    expect((await getSettings()).historyEnabled).toBe(true);
    await updateSettings({ historyEnabled: false });
    expect((await getSettings()).historyEnabled).toBe(false);
    await expect(updateSettings({ historyLimit: 1 })).rejects.toThrow();
  });

  it("seeds sample data once", async () => {
    expect(await seedIfNeeded()).toBe(true);
    expect(await seedIfNeeded()).toBe(false);
    expect((await listCollections()).map((c) => c.name)).toEqual([
      "JSONPlaceholder API",
      "DummyJSON API",
      "REST Countries API",
    ]);
    expect((await listEnvironments())[0]!.name).toBe("Demo");
  });

  it("backs up and restores data without secrets", async () => {
    const collection = await createCollection("Backup me");
    const request = createRequest({
      name: "R",
      url: "https://a.test",
      collectionId: collection.id,
    });
    request.auth.type = "bearer";
    request.auth.bearer.token = "tkn";
    await saveRequest(request, true);
    const backup = await createBackup();
    expect(backup).not.toContain("tkn");
    await deleteCollection(collection.id);
    const result = await restoreBackup(backup);
    expect(result.collections).toBe(1);
    expect((await listCollections())[0]!.name).toBe("Backup me");
    await expect(restoreBackup("{}")).rejects.toThrow(/Invalid backup/);
  });

  it("migrates a v1 database to v2", async () => {
    const name = `migration-${Date.now()}`;
    const Dexie = (await import("dexie")).default;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      collections: "id, order, name",
      folders: "id, collectionId, parentId, order",
      requests: "id, collectionId, folderId, order, updatedAt",
      environments: "id, name",
      history: "id, timestamp, method",
      settings: "key",
    });
    await v1.open();
    await v1
      .table("collections")
      .add({ id: "c1", name: "Old", order: 0, createdAt: 1, updatedAt: 1 });
    await v1.table("history").add({ id: "h1", timestamp: 1, method: "GET", status: 200 });
    v1.close();

    const v2 = new AppDatabase(name);
    await v2.open();
    expect(v2.verno).toBe(2);
    expect((await v2.collections.get("c1"))!.description).toBe("");
    expect((await v2.history.get("h1"))!.outcome).toBe("success");
    expect(await v2.history.where("status").equals(200).count()).toBe(1);
    v2.close();
    await v2.delete();
  });
});
