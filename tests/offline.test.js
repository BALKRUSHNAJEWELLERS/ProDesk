import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vault from "@/pwa/vault";
import { canForce, enqueue, flush, retryOp } from "@/pwa/queue";
import { withPending } from "@/pwa/overlay";

const change = (n, body = {}) => ({
  label: `Change ${n}`,
  request: { path: `/api/tasks/${n}`, method: "PATCH", body, workspaceId: "w1" },
});
const reply = (status, json = {}) => new Response(status === 204 ? null : JSON.stringify(json), { status });
const refusal = (status, code, message) => reply(status, { error: { code, message } });
let user;
beforeEach(() => {
  user = crypto.randomUUID();
});
afterEach(() => vi.unstubAllGlobals());

/** Everything on the disk, as someone reading the database file would see it. */
async function rawRows(store) {
  const db = await new Promise((resolve) => {
    const r = indexedDB.open("offline-vault");
    r.onsuccess = () => resolve(r.result);
  });
  const rows = await new Promise((resolve) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result);
  });
  db.close();
  return rows;
}
const text = (row) => Buffer.from(row.data).toString("latin1") + JSON.stringify(row);

describe("what is kept on the device", () => {
  it("is encrypted with a key that cannot be exported", async () => {
    await vault.saveSnapshot(user, new Date().toISOString(), { clients: [["1", "Secret Traders"]] });
    await enqueue(user, change("Secret Traders"), new File(["%PDF secret figures"], "secret.pdf"));
    for (const store of ["snapshots", "ops", "files"])
      for (const row of await rawRows(store)) expect(text(row)).not.toMatch(/secret/i);
    const [{ key }] = (await rawRows("keys")).filter((k) => k.userId === user);
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
    expect((await vault.loadSnapshot(user)).data.clients[0][1]).toBe("Secret Traders");
  });
  it("is deleted after three days, and when the clock was moved to nonsense", async () => {
    const at = Date.now();
    await vault.saveSnapshot(user, new Date(at).toISOString(), { a: 1 });
    expect(await vault.loadSnapshot(user, at + vault.SNAPSHOT_LIFE_MS - 1)).toBeTruthy();
    expect(await vault.loadSnapshot(user, at + vault.SNAPSHOT_LIFE_MS)).toBeNull();
    expect(await vault.loadSnapshot(user, at)).toBeNull(); // really gone
    await vault.saveSnapshot(user, "not a date", { a: 1 });
    expect(await vault.loadSnapshot(user)).toBeNull();
  });
  it("disappears completely on logout", async () => {
    await vault.saveSnapshot(user, new Date().toISOString(), {});
    await enqueue(user, change(1), new File(["x"], "a.pdf"));
    await vault.wipe(user);
    for (const store of ["keys", "snapshots", "ops", "files"])
      expect((await rawRows(store)).filter((r) => r.userId === user)).toEqual([]);
  });
  it("gives the next person nothing, but keeps unsent changes for their owner for two weeks", async () => {
    const other = crypto.randomUUID();
    await vault.saveSnapshot(user, new Date().toISOString(), {});
    await enqueue(user, change(1));
    await vault.claimDevice(other);
    expect(await vault.loadSnapshot(user)).toBeNull();
    expect(await vault.listOps(other)).toEqual([]);
    expect(await vault.listOps(user)).toHaveLength(1);
    await vault.claimDevice(other, Date.now() + 15 * 86400_000);
    expect(await vault.listOps(user)).toEqual([]);
  });
});

describe("the queue", () => {
  it("sends in order, for its owner only, and removes what was accepted", async () => {
    for (const n of [1, 2, 3]) await enqueue(user, change(n, { n }));
    const fetch = vi.fn(async () => reply(200));
    vi.stubGlobal("fetch", fetch);
    expect(await flush(user)).toEqual({ sent: 3, stopped: null });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/tasks/1", "/api/tasks/2", "/api/tasks/3"]);
    expect(fetch.mock.calls[0][1].headers).toMatchObject({
      "x-user-id": user,
      "x-workspace-id": "w1",
      "x-background": "1",
    });
    expect(await vault.listOps(user)).toEqual([]);
  });
  it.each([
    ["no connection", () => Promise.reject(new TypeError("failed")), "offline"],
    ["signed out", async () => refusal(401, "unauthorized", "x"), "login"],
    ["too many requests", async () => refusal(429, "rate_limited", "x"), "busy"],
    ["a server error", async () => refusal(500, "internal_error", "x"), "busy"],
  ])("stops and keeps everything: %s", async (_, answer, stopped) => {
    await enqueue(user, change(1));
    await enqueue(user, change(2));
    const fetch = vi.fn(answer);
    vi.stubGlobal("fetch", fetch);
    expect(await flush(user)).toEqual({ sent: 0, stopped });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await vault.listOps(user)).map((o) => o.state)).toEqual(["waiting", "waiting"]);
  });
  it("sets a refused change aside with the reason and goes on", async () => {
    await enqueue(user, change(1));
    await enqueue(user, change(2));
    vi.stubGlobal("fetch", async (url) =>
      url.endsWith("/1") ? refusal(404, "not_found", "Task not found") : reply(200),
    );
    expect((await flush(user)).sent).toBe(1);
    const [op] = await vault.listOps(user);
    expect(op).toMatchObject({ state: "failed", error: "Task not found" });
    expect((await flush(user)).sent).toBe(0); // not retried by itself
    await retryOp(op);
    vi.stubGlobal("fetch", async () => reply(200));
    expect((await flush(user)).sent).toBe(1);
  });
  it("does not let one change that breaks the server block the others for ever", async () => {
    await enqueue(user, change(1));
    await enqueue(user, change(2));
    vi.stubGlobal("fetch", async (url) => (url.endsWith("/1") ? refusal(500, "x", "x") : reply(200)));
    for (let i = 0; i < 4; i++) expect((await flush(user)).stopped).toBe("busy");
    expect(await flush(user)).toEqual({ sent: 1, stopped: null });
    expect((await vault.listOps(user)).map((o) => o.state)).toEqual(["failed"]);
  });
  it("asks when someone else changed the same thing, and can apply the change anyway", async () => {
    await enqueue(user, change(1, { status: "DONE", expectStatus: "TODO" }));
    vi.stubGlobal("fetch", async () => refusal(409, "changed_elsewhere", "Someone changed this"));
    await flush(user);
    const [op] = await vault.listOps(user);
    expect(op.state).toBe("conflict");
    expect(canForce(op)).toBe(true);
    await retryOp(op, { force: true });
    const fetch = vi.fn(async () => reply(200));
    vi.stubGlobal("fetch", fetch);
    await flush(user);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ status: "DONE" });
  });
  it("uploads a kept file once, even when the last step fails the first time", async () => {
    const content = {
      label: "Upload",
      upload: { purpose: "document", nameKey: "name" },
      request: { path: "/api/documents", method: "POST", body: { category: "PAN" } },
    };
    await enqueue(user, content, new File(["%PDF-1.4 hello"], "pan.pdf"));
    let sent;
    let broken = true;
    const fetch = vi.fn(async (url, init) => {
      if (url === "/api/files")
        return reply(201, { file: { id: "f1" }, upload: { url: "https://store/x", headers: {} } });
      if (url === "https://store/x") {
        sent = await init.body.text();
        return reply(200);
      }
      if (url === "/api/documents" && broken) throw new TypeError("failed");
      return reply(200);
    });
    vi.stubGlobal("fetch", fetch);
    expect((await flush(user)).stopped).toBe("offline");
    broken = false;
    expect((await flush(user)).sent).toBe(1);
    expect(sent).toBe("%PDF-1.4 hello");
    expect(fetch.mock.calls.filter(([u]) => u === "/api/files")).toHaveLength(1);
    expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({
      category: "PAN",
      fileId: "f1",
      name: "pan.pdf",
    });
    expect((await rawRows("files")).filter((f) => f.userId === user)).toEqual([]);
  });
  it("refuses files the server would refuse, and too many of them", async () => {
    const add = (file) => enqueue(user, { ...change(1), upload: {} }, file);
    await expect(add(new File(["x"], "virus.exe"))).rejects.toThrow(/not accepted/);
    await expect(add(new File([], "a.pdf"))).rejects.toThrow(/empty/);
    const big = new File([new Uint8Array(24 * 1024 * 1024)], "big.pdf");
    for (let i = 0; i < 4; i++) await add(big);
    await expect(add(big)).rejects.toThrow(/full/);
  });
});

it("waiting changes are visible on top of the saved copy", () => {
  const op = (request, upload) => ({ state: "waiting", content: { request, upload } });
  const data = {
    clients: [["c1", "Asha"]],
    tasks: [{ id: "t1", status: "TODO", checklist: [{ title: "a", done: false }] }],
    documents: [],
  };
  const shown = withPending(data, [
    op({ path: "/api/tasks", method: "POST", body: { id: "t2", title: "New", clientRecordId: "c1" } }),
    op({ path: "/api/tasks/t2", method: "PATCH", body: { status: "IN_PROGRESS" } }),
    op({ path: "/api/tasks/t1/checklist", method: "PATCH", body: { index: 0, done: true } }),
    op({ path: "/api/documents", method: "POST", body: {} }, { name: "a.pdf" }),
  ]);
  expect(shown.tasks[0]).toMatchObject({
    id: "t2",
    status: "IN_PROGRESS",
    clientName: "Asha",
    pending: true,
  });
  expect(shown.tasks[1].checklist[0].done).toBe(true);
  expect(shown.documents[0]).toMatchObject({ name: "a.pdf", pending: true });
  expect(data.tasks[0].checklist[0].done).toBe(false); // the copy itself is untouched
});

describe("service worker", () => {
  /** Run public/sw-core.js with a pretend browser around it. */
  function load({ fetch, version = "v2" }) {
    const handlers = {};
    const stores = { "static-v1": new Map(), other: new Map() };
    const key = (r) => (typeof r === "string" ? r : new URL(r.url).pathname);
    const cache = (name) => {
      const m = (stores[name] ??= new Map());
      return {
        put: async (r, res) => void m.set(key(r), res),
        addAll: async (urls) => urls.forEach((u) => m.set(u, new Response(u))),
      };
    };
    const self = {
      VERSION: version,
      location: { origin: "https://app.test" },
      addEventListener: (type, fn) => (handlers[type] = fn),
      clients: { claim: vi.fn() },
      skipWaiting: vi.fn(),
    };
    const caches = {
      open: async (n) => cache(n),
      keys: async () => Object.keys(stores),
      delete: async (n) => delete stores[n],
      match: async (r) =>
        Object.values(stores)
          .map((m) => m.get(key(r)))
          .find(Boolean)
          ?.clone(),
    };
    const ResponseHere = class extends Response {
      static redirect(to) {
        return { redirectedTo: to };
      }
    };
    vm.runInNewContext(readFileSync("public/sw-core.js", "utf8"), {
      self,
      caches,
      fetch,
      URL,
      URLSearchParams,
      Response: ResponseHere,
    });
    const run = async (type, event = {}) => {
      let promise;
      handlers[type]({ ...event, waitUntil: (p) => (promise = p), respondWith: (p) => (promise = p) });
      return promise;
    };
    const get = (path, mode = "cors", method = "GET") =>
      run("fetch", { request: { url: `https://app.test${path}`, mode, method } });
    return { self, stores, run, get };
  }
  const down = async () => {
    throw new TypeError("offline");
  };

  it("saves only the empty offline page and build files, and drops old versions", async () => {
    const page = '<script src="/_next/static/chunks/a.js"></script>"/_next/static/chunks/b.js"';
    const sw = load({ fetch: async () => new Response(page) });
    await sw.run("install");
    await sw.run("activate");
    expect(Object.keys(sw.stores).sort()).toEqual(["other", "static-v2"]);
    expect([...sw.stores["static-v2"].keys()].sort()).toEqual([
      "/_next/static/chunks/a.js",
      "/_next/static/chunks/b.js",
      "/icons/app-icon.svg",
      "/icons/icon-192.png",
      "/offline",
    ]);
    expect(sw.self.skipWaiting).not.toHaveBeenCalled(); // the person decides when to update
    await sw.run("message", { data: "update-now" });
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });
  it("never touches API answers, documents or anything that is not a plain read", async () => {
    const sw = load({ fetch: down });
    expect(await sw.get("/api/offline")).toBeUndefined();
    expect(await sw.get("/api/documents/1/download", "navigate")).toBeUndefined();
    expect(await sw.get("/pro/tasks?_rsc=abc")).toBeUndefined();
    expect(await sw.get("/api/tasks", "cors", "POST")).toBeUndefined();
  });
  it("does not keep the pages people visit", async () => {
    const sw = load({ fetch: async () => new Response("private page") });
    await sw.get("/pro/clients/1", "navigate");
    expect(sw.stores["static-v2"]).toBeUndefined();
  });
  it("leads to the offline page, without passing on one-time codes", async () => {
    const sw = load({ fetch: down });
    const to = async (path) => (await sw.get(path, "navigate")).redirectedTo;
    expect(await to("/pro/tasks?view=mine")).toBe("/offline?from=%2Fpro%2Ftasks%3Fview%3Dmine");
    expect(await to("/reset-password?token=abc")).toBe("/offline?from=%2Freset-password");
  });
});

describe("logging out", () => {
  it("wins over a copy that is still on its way", async () => {
    const saved = new Map();
    const page = Object.assign(new EventTarget(), {
      visibilityState: "visible",
      matchMedia: () => ({ matches: true }), // the installed app
    });
    vi.stubGlobal("window", page);
    vi.stubGlobal("document", page);
    vi.stubGlobal("localStorage", {
      getItem: (k) => saved.get(k) ?? null,
      setItem: (k, v) => saved.set(k, v),
      removeItem: (k) => saved.delete(k),
    });
    let answer;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => (answer = resolve))),
    );
    const { startOffline, sync, forgetDevice } = await import("@/pwa/offline");
    const stop = startOffline({ id: user, kind: "pro", workspaceId: "w1" });
    const syncing = sync();
    await vi.waitFor(() => expect(answer).toBeTruthy());
    await forgetDevice(user);
    answer(reply(200, { userId: user, savedAt: new Date().toISOString(), data: { clients: [] } }));
    await syncing;
    stop();
    expect(await vault.loadSnapshot(user)).toBeNull();
    expect((await rawRows("keys")).filter((k) => k.userId === user)).toEqual([]);
  });
});
