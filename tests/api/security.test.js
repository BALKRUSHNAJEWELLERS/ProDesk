import { createServer } from "node:net";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { call, makeAdmin, makeListedPro, PASSWORD, PDF, signUp, uniq, uploadFile } from "./helpers";
import { db } from "@/server/db";
import { cleanUp } from "@/server/jobs/cleanup";
import { clientIp } from "@/server/api";
import { outbox } from "@/server/mail";
import * as login from "@/app/api/auth/login/route";
import * as register from "@/app/api/auth/register/route";
import * as contact from "@/app/api/contact/route";

// Every endpoint is found by itself, so a new one without protection fails here.
const files = import.meta.glob("/src/app/api/**/route.js");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const PUBLIC = new Set([
  "POST /auth/forgot-password",
  "POST /auth/login",
  "POST /auth/logout",
  "POST /auth/register",
  "POST /auth/reset-password",
  "POST /auth/verify-email",
  "GET /categories",
  "POST /contact",
  "GET /health",
  "POST /itr-enquiries",
  "GET /professionals",
  "GET /professionals/facets",
  "GET /professionals/[slug]",
  "GET /professionals/[slug]/photo",
  "GET /professionals/[slug]/slots",
  "GET /services",
  // protected by a signed, short-lived address, and refused in production
  "GET /storage/local",
  "PUT /storage/local",
  // protected by CRON_SECRET
  "POST /jobs/run",
]);
let endpoints;
let admin, a, b, client, stranger;
const ids = {};
const params = (path, values = {}) =>
  Object.fromEntries(
    [...path.matchAll(/\[(\w+)\]/g)].map(([, p]) => [p, values[p] ?? "00000000-0000-4000-8000-000000000000"]),
  );
const run = (e, opts = {}) =>
  call(e.handler, {
    method: e.method,
    path: `/api${e.path}`,
    params: params(e.path, opts.values),
    ...(e.method !== "GET" && { body: {} }),
    ...opts,
  });
/** Call many endpoints and list those that break the rule, by name. */
async function breaking(list, opts, ok) {
  const bad = [];
  for (const e of list) {
    const r = await run(e, typeof opts === "function" ? opts(e) : opts);
    if (!ok(r, e)) bad.push(`${e.name} -> ${r.status} ${r.text.slice(0, 120)}`);
  }
  return bad;
}
const closed = () => endpoints.filter((e) => !PUBLIC.has(e.name));

describe.skipIf(!process.env.RUN_DB_TESTS)("security of every endpoint", () => {
  beforeAll(async () => {
    endpoints = [];
    for (const [file, load] of Object.entries(files)) {
      const path = file.replace("/src/app/api", "").replace("/route.js", "");
      const handlers = await load();
      for (const method of METHODS)
        if (handlers[method])
          endpoints.push({ name: `${method} ${path}`, method, path, handler: handlers[method] });
    }
    admin = await makeAdmin();
    a = await makeListedPro(admin, { name: "Practice A" });
    b = await makeListedPro(admin, { name: "Practice B" });
    client = await signUp({ name: "Client of A" });
    stranger = await signUp({ name: "Unrelated Client" });
    const make = async (name, who, body, values) => {
      const e = endpoints.find((x) => x.name === name);
      const r = await run(e, { cookie: who.cookie, body, values });
      if (r.status >= 300) throw new Error(`${name} ${r.status} ${r.text}`);
      return r.json;
    };
    // One of everything in practice A
    const SECRET = "SECRET-OF-A";
    const c = await make("POST /consultations", client, {
      professionalSlugs: [a.slug],
      message: SECRET,
    });
    ids.consultations = c.items[0].id;
    const accepted = await make(
      "PATCH /workspace/consultations/[id]",
      a,
      { action: "ACCEPT" },
      { id: ids.consultations },
    );
    ids.clients = accepted.consultation.clientRecordId;
    const clientRecordId = ids.clients;
    ids.tasks = (await make("POST /tasks", a, { title: SECRET, clientRecordId, checklist: ["x"] })).task.id;
    ids.notes = (await make("POST /clients/[id]/notes", a, { body: SECRET }, { id: clientRecordId })).note.id;
    const { file } = await uploadFile(a.cookie);
    ids.files = file.id;
    ids.documents = (
      await make("POST /documents", a, {
        name: SECRET,
        fileId: file.id,
        clientRecordId,
        sharedWithClient: true,
      })
    ).document.id;
    const asked = await make("POST /document-requests", a, { clientRecordId, title: SECRET });
    ids["document-requests"] = (asked.request ?? asked.item).id;
    const talk = await make("POST /conversations", a, { clientRecordId, subject: SECRET, body: SECRET });
    ids.conversations = talk.conversation.id;
    ids["task-templates"] = (
      await db().taskTemplate.create({
        data: { workspaceId: a.workspaceId, name: SECRET, items: [], createdById: a.userId },
      })
    ).id;
    const startsAt = new Date(Date.now() + 9 * 86400_000);
    ids.appointments = (
      await db().appointment.create({
        data: {
          workspaceId: a.workspaceId,
          clientRecordId,
          title: SECRET,
          assigneeId: a.userId,
          startsAt,
          endsAt: new Date(+startsAt + 3600_000),
          createdById: a.userId,
        },
      })
    ).id;
    ids.members = (await db().membership.findFirst({ where: { workspaceId: a.workspaceId } })).id;
  }, 60_000);

  it("nothing but the listed public endpoints answers without signing in", async () => {
    expect(endpoints.length).toBeGreaterThan(140);
    expect(await breaking(closed(), {}, (r) => r.status === 401)).toEqual([]);
    expect(await breaking(closed(), { cookie: "session=made-up" }, (r) => r.status === 401)).toEqual([]);
    expect([...PUBLIC].filter((p) => !endpoints.some((e) => e.name === p))).toEqual([]);
  });

  it("an unconfirmed email address opens nothing but the account itself", async () => {
    const email = `t-${uniq()}@example.com`;
    const body = { email, password: PASSWORD, name: "New Person", accountType: "CLIENT", acceptTerms: true };
    await call(register.POST, { method: "POST", body: { ...body, phone: "9876543210", city: "Pune" } });
    const r = await call(login.POST, { method: "POST", body: { email, password: PASSWORD } });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const own = ["GET /auth/me", "POST /auth/resend-verification", "GET /users/me", "PATCH /users/me"];
    const rest = closed().filter((e) => !own.includes(e.name));
    expect(
      await breaking(rest, { cookie }, (x) => x.status === 403 && x.json.error.code === "email_not_verified"),
    ).toEqual([]);
  });

  it("administration is for administrators", async () => {
    const list = endpoints.filter((e) => e.path.startsWith("/admin"));
    expect(list.length).toBeGreaterThan(20);
    for (const who of [client, a])
      expect(await breaking(list, { cookie: who.cookie }, (r) => r.status === 403)).toEqual([]);
  });

  it("a client, or a stranger to the practice, cannot use any practice endpoint", async () => {
    const practice =
      /^\/(activity|appointments|client-services|clients|conversations|document-requests|documents|tasks|task-templates|workspace|workspaces\/(members|current))(\/|$)/;
    const list = endpoints.filter((e) => practice.test(e.path));
    expect(list.length).toBeGreaterThan(55);
    expect(await breaking(list, { cookie: client.cookie }, (r) => r.status === 403)).toEqual([]);
    expect(await breaking(list, { cookie: b.cookie, ws: a.workspaceId }, (r) => r.status === 403)).toEqual(
      [],
    );
  });

  it("knowing an id does not open another practice's or client's record", async () => {
    const value = (e) => {
      const kind = e.path.replace(/^\/(portal|workspace|workspaces|admin)/, "").split("/")[1];
      const id = ids[kind];
      return id && { id, noteId: ids.notes, userId: a.userId, fileId: ids.files };
    };
    const own = closed().filter((e) => e.path.includes("[") && !e.path.startsWith("/admin") && value(e));
    expect(own.length).toBeGreaterThan(40);
    const refused = (r) => [400, 403, 404].includes(r.status) || r.text === '{"items":[]}';
    for (const who of [b, stranger])
      expect(await breaking(own, (e) => ({ cookie: who.cookie, values: value(e) }), refused)).toEqual([]);
    // the same with bodies that pass validation, so that the refusal is about the record and not the form
    const bodies = {
      "PATCH /tasks/[id]": { title: "Taken over" },
      "PATCH /tasks/[id]/checklist": { index: 0, done: true },
      "PATCH /clients/[id]": { displayName: "Taken over" },
      "POST /clients/[id]/notes": { body: "Taken over" },
      "PATCH /clients/[id]/notes/[noteId]": { body: "Taken over" },
      "PATCH /documents/[id]": { name: "Taken over" },
      "POST /documents/[id]/comments": { body: "Taken over" },
      "POST /conversations/[id]/messages": { body: "Taken over" },
      "PATCH /appointments/[id]": { status: "CANCELLED" },
      "PATCH /workspace/consultations/[id]": { action: "DECLINE" },
      "PATCH /workspaces/members/[id]": { role: "VIEWER" },
    };
    const known = endpoints.filter((e) => bodies[e.name]);
    expect(known.length).toBe(Object.keys(bodies).length);
    expect(
      await breaking(
        known,
        (e) => ({ cookie: b.cookie, values: value(e), body: bodies[e.name] }),
        (r) => r.status === 404,
      ),
    ).toEqual([]);
    // Everything is still there, unchanged
    expect((await db().task.findUnique({ where: { id: ids.tasks } })).title).toBe("SECRET-OF-A");
    expect((await db().document.findUnique({ where: { id: ids.documents } })).name).toBe("SECRET-OF-A");
    expect(await db().clientNote.count({ where: { clientRecordId: ids.clients } })).toBe(1);
  });

  it("no list shows another practice's records", async () => {
    const lists = closed().filter(
      (e) => e.method === "GET" && !e.path.includes("[") && !e.path.startsWith("/admin"),
    );
    for (const who of [b, stranger])
      expect(
        await breaking(
          lists,
          { cookie: who.cookie },
          (r) => r.status < 500 && !r.text.includes("SECRET-OF-A"),
        ),
      ).toEqual([]);
  });

  it("another website cannot make changes with a visitor's login", async () => {
    const writes = endpoints.filter((e) => e.method !== "GET");
    expect(
      await breaking(
        writes,
        { cookie: a.cookie, headers: { origin: "https://evil.example" } },
        (r) => r.status === 403,
      ),
    ).toEqual([]);
  });

  it("nonsense never crashes an endpoint", async () => {
    // These read request details that exist only in a running server; checked over HTTP instead
    const NEXT_ONLY = ["GET /health", "GET /professionals/facets", "PUT /workspaces/active"];
    const nasty = "\u0000' OR 1=1; DROP TABLE users; -- <script>\ud800";
    const fields = (v) =>
      Object.fromEntries(
        "id email password name title body message status action role q note reason clientRecordId fileId fileIds documentId subject startsAt endsAt dueAt index done token slug professionalSlugs workspaceId userId mode category checklist profession phone filename mimeType size purpose endpoint keys rules items decision"
          .split(" ")
          .map((k) => [k, v]),
      );
    const bodies = ["{", "null", "[]", '"x"', fields(nasty), fields(-1), fields([nasty]), fields({ a: 1 })];
    const skip = (e) =>
      ["POST /auth/logout", "PUT /storage/local", "GET /storage/local", ...NEXT_ONLY].includes(e.name);
    const found = [];
    for (const e of endpoints.filter((x) => !skip(x))) {
      const cookie = (e.path.startsWith("/admin") ? admin : e.path.startsWith("/portal") ? client : a).cookie;
      const kind = e.path.split("/").find((s) => ids[s]);
      const good = { id: ids[kind] };
      if (e.method === "GET") {
        for (const v of [nasty, "-1", "99999999999999999999", "x".repeat(5000)])
          for (const values of [good, { id: v, slug: v }]) {
            const query = {
              ...fields(v),
              limit: v,
              cursor: v,
              from: v,
              to: v,
              page: v,
              date: v,
              month: v,
              tab: v,
            };
            const r = await run(e, { cookie, query, values });
            if (r.status >= 500) found.push(`${e.name} ${v.slice(0, 20)}`);
            const single = await run(e, { cookie, query: { cursor: v, q: v }, values });
            if (single.status >= 500) found.push(`${e.name} q/cursor ${v.slice(0, 20)}`);
          }
      } else if (e.method !== "DELETE")
        for (const body of bodies)
          for (const values of [good, { id: nasty }]) {
            const r = await run(e, { cookie, body, values });
            if (r.status >= 500) found.push(`${e.name} ${JSON.stringify(body).slice(0, 40)}`);
          }
      else if ((await run(e, { cookie, values: { id: nasty } })).status >= 500) found.push(`${e.name} id`);
    }
    expect([...new Set(found)]).toEqual([]);
  }, 120_000);

  it("the visitor's address cannot be made up to dodge rate limits", async () => {
    const ip = (h) => clientIp(new Request("http://x", { headers: { "x-forwarded-for": h } }));
    expect(ip("203.0.113.9")).toBe("203.0.113.9");
    expect(ip("1.1.1.1, 203.0.113.9")).toBe("203.0.113.9"); // the first part was typed by the visitor
    const statuses = [];
    for (let i = 0; i < 25; i++) {
      const r = await call(login.POST, {
        method: "POST",
        ip: `10.9.8.${i}, 198.51.100.77`,
        body: { email: `t-${uniq()}@example.com`, password: "wrong-password-x" },
      });
      statuses.push(r.status);
    }
    expect(statuses.filter((s) => s === 429).length).toBe(5);
    await db().rateLimitBucket.deleteMany({ where: { key: { contains: "198.51.100.77" } } });
  });
});

describe.skipIf(!process.env.RUN_DB_TESTS)("virus scan, clean-up and contact form", () => {
  /** A stand-in for clamd that really parses its protocol. */
  const clamd = (verdict) =>
    new Promise((resolve) => {
      const server = createServer((socket) => {
        let data = Buffer.alloc(0);
        socket.on("error", () => {});
        socket.on("data", (d) => {
          data = Buffer.concat([data, d]);
          if (!data.subarray(-4).equals(Buffer.alloc(4))) return;
          expect(data.subarray(0, 10).toString()).toBe("zINSTREAM\0");
          const parts = [];
          for (let at = 10, size; (size = data.readUInt32BE(at)); at += 4 + size)
            parts.push(data.subarray(at + 4, at + 4 + size));
          socket.end(verdict(Buffer.concat(parts).toString("latin1")));
        });
      }).listen(0, "127.0.0.1", () => resolve(server));
    });
  const withScanner = async (server, fn) => {
    vi.resetModules(); // the environment is read once
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = String(server.address().port);
    globalThis.__prisma = undefined;
    try {
      return await fn(await import("./helpers"));
    } finally {
      delete process.env.CLAMAV_HOST;
      delete process.env.CLAMAV_PORT;
      vi.resetModules();
      server.close();
    }
  };
  const verdict = (text) => (text.includes("EVIL") ? "stream: Test.Virus FOUND\0" : "stream: OK\0");

  it("clean files pass, infected ones are refused and removed", async () => {
    await withScanner(await clamd(verdict), async (h) => {
      const user = await h.signUp({ accountType: "ACCOUNTANT" });
      const clean = await h.uploadFile(user.cookie, {
        bytes: Buffer.concat([PDF(), Buffer.alloc(200_000, 65)]),
      });
      expect(clean.done.json.file?.status ?? clean.done.json.status).toBe("READY");
      const bad = await h.uploadFile(user.cookie, { bytes: PDF("EVIL") });
      expect(bad.done.status).toBe(422);
      expect(bad.done.json.error.message).toMatch(/virus/);
      const row = await db().storedFile.findUnique({ where: { id: bad.file.id } });
      expect(row.status).toBe("REJECTED");
      expect(await db().auditLog.count({ where: { action: "file.malware", actorId: user.userId } })).toBe(1);
    });
  });
  it("without an answer from the scanner nothing becomes available", async () => {
    const server = await clamd(() => "INSTREAM size limit exceeded. ERROR\0");
    await withScanner(server, async (h) => {
      const user = await h.signUp({ accountType: "ACCOUNTANT" });
      const r = await h.uploadFile(user.cookie);
      expect([r.done.status, r.done.json.error.code]).toEqual([503, "scan_unavailable"]);
      const row = await db().storedFile.findUnique({ where: { id: r.file.id } });
      expect(row.status).toBe("PENDING_UPLOAD"); // may be tried again
    });
  });

  it("the clean-up removes only what has no use", async () => {
    const pro = await signUp({ accountType: "ACCOUNTANT" });
    const old = new Date(Date.now() - 40 * 86400_000);
    const kept = (await uploadFile(pro.cookie)).file.id;
    const attached = (await uploadFile(pro.cookie)).file.id;
    const abandoned = (await uploadFile(pro.cookie)).file.id;
    const documents = await import("@/app/api/documents/route");
    const doc = await call(documents.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { name: "Keep me", fileId: attached },
    });
    expect(doc.status).toBe(201);
    await db().storedFile.updateMany({
      where: { id: { in: [attached, abandoned] } },
      data: { createdAt: old },
    });
    const other = await db().session.create({
      data: { tokenHash: uniq() + uniq(), userId: pro.userId, expiresAt: new Date(Date.now() - 1000) },
    });
    await db().rateLimitBucket.create({ data: { key: `old:${uniq()}`, count: 1, windowStart: old } });
    await cleanUp();
    const left = (await db().storedFile.findMany({ where: { id: { in: [kept, attached, abandoned] } } })).map(
      (f) => f.id,
    );
    expect(left.sort()).toEqual([kept, attached].sort());
    expect(await db().session.findUnique({ where: { id: other.id } })).toBeNull();
    expect(await db().session.count({ where: { userId: pro.userId } })).toBe(1);
    expect(await db().rateLimitBucket.count({ where: { key: { startsWith: "old:" } } })).toBe(0);
  });

  it("the contact form reaches the platform's mailbox and nobody else", async () => {
    const set = (value) =>
      db().platformSetting.upsert({
        where: { key: "contactEmail" },
        create: { key: "contactEmail", value },
        update: { value },
      });
    const send = (body) => call(contact.POST, { method: "POST", body });
    const message = {
      name: "Asha\r\nBcc: x@evil.example",
      email: "asha@example.com",
      message: "Please call me back",
    };
    await set("");
    expect((await send(message)).status).toBe(503);
    await set("office@example.com");
    expect((await send({ ...message, message: "Hi" })).status).toBe(400);
    expect((await send(message)).status).toBe(200);
    const mail = outbox.at(-1);
    expect(mail.to).toBe("office@example.com");
    expect(mail.replyTo).toEqual({ name: "Asha Bcc: x@evil.example", address: "asha@example.com" });
    await set("");
  });
});
