import { beforeAll, describe, expect, it } from "vitest";
import { call, makeAdmin, makeListedPro, PDF, signUp, uploadFile } from "./helpers";
import { db } from "@/server/db";
import * as offline from "@/app/api/offline/route";
import * as tasks from "@/app/api/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as checklist from "@/app/api/tasks/[id]/checklist/route";
import * as notes from "@/app/api/clients/[id]/notes/route";
import * as documents from "@/app/api/documents/route";
import * as requests from "@/app/api/document-requests/route";
import * as portalUpload from "@/app/api/portal/document-requests/[id]/upload/route";
import * as portalFulfil from "@/app/api/portal/document-requests/[id]/fulfil/route";
import * as complete from "@/app/api/files/[id]/complete/route";
import * as local from "@/app/api/storage/local/route";
import * as consultations from "@/app/api/consultations/route";
import * as wsConsultation from "@/app/api/workspace/consultations/[id]/route";

describe.skipIf(!process.env.RUN_DB_TESTS)("offline copy and changes sent later", () => {
  let admin, pro, other, client, rec;
  const post = (handler, who, body, params) =>
    call(handler, { method: "POST", cookie: who.cookie, body, params });
  const patch = (handler, id, body, extra) =>
    call(handler, { method: "PATCH", cookie: pro.cookie, params: { id }, body, ...extra });

  beforeAll(async () => {
    admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Offline Pro" });
    other = await signUp({ accountType: "ACCOUNTANT", name: "Other Pro" });
    client = await signUp({ name: "Offline Client" });
    const c = await post(consultations.POST, client, {
      professionalSlugs: [pro.slug],
      message: "Private words",
    });
    rec = (await patch(wsConsultation.PATCH, c.json.items[0].id, { action: "ACCEPT" })).json.consultation
      .clientRecordId;
  });

  it("a new task sent twice is created once, also at the same moment", async () => {
    const body = { id: crypto.randomUUID(), title: "Prepared offline", clientRecordId: rec };
    const answers = await Promise.all([1, 2, 3].map(() => post(tasks.POST, pro, body)));
    expect(answers.map((a) => [a.status, a.json.task?.id])).toEqual(Array(3).fill([201, body.id]));
    expect(await db().activityLog.count({ where: { entityId: body.id, verb: "task.created" } })).toBe(1);
    // Someone else cannot learn about it or take it over by guessing the id
    const guess = await post(tasks.POST, other, { ...body, clientRecordId: null });
    expect(guess.status).toBe(409);
    expect(guess.text).not.toContain("Prepared offline");
    // and an existing task cannot be given another id
    await patch(task.PATCH, body.id, { id: crypto.randomUUID(), title: "Renamed" });
    expect((await db().task.findUnique({ where: { id: body.id } })).title).toBe("Renamed");
  });

  it("a note sent twice is saved once", async () => {
    const body = { id: crypto.randomUUID(), body: "Called, will send papers" };
    for (let i = 0; i < 2; i++)
      expect((await post(notes.POST, pro, body, { id: rec })).json.note.id).toBe(body.id);
    expect(await db().clientNote.count({ where: { clientRecordId: rec } })).toBe(1);
  });

  it("a late change does not silently undo what someone did in the meantime", async () => {
    const { id } = (await post(tasks.POST, pro, { title: "Shared work", checklist: ["One", "Two"] })).json
      .task;
    await patch(task.PATCH, id, { status: "WAITING_ON_CLIENT" });
    const late = await patch(task.PATCH, id, { status: "IN_PROGRESS", expectStatus: "TODO" });
    expect(late.status).toBe(409);
    expect(late.json.error).toMatchObject({
      code: "changed_elsewhere",
      message: 'Someone changed this task to "Waiting on client" in the meantime',
    });
    // The same change repeated after a lost answer is fine, and so is applying it on purpose
    const again = { status: "WAITING_ON_CLIENT", expectStatus: "TODO" };
    expect((await patch(task.PATCH, id, again)).status).toBe(200);
    expect((await patch(task.PATCH, id, { status: "IN_PROGRESS" })).status).toBe(200);

    expect((await patch(checklist.PATCH, id, { index: 1, done: true, title: "Two" })).status).toBe(200);
    await patch(task.PATCH, id, { checklist: ["New first", "One", "Two"] });
    const wrongItem = await patch(checklist.PATCH, id, { index: 0, done: true, title: "One" });
    expect(wrongItem.json.error.code).toBe("changed_elsewhere");
  });

  it("the same upload counts once for a practice document and for a client's answer", async () => {
    const { file } = await uploadFile(pro.cookie);
    const doc = { name: "Ledger", fileId: file.id };
    const [a, b] = [await post(documents.POST, pro, doc), await post(documents.POST, pro, doc)];
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.json.document.id).toBe(a.json.document.id);

    const r = (await post(requests.POST, pro, { clientRecordId: rec, title: "PAN card" })).json;
    const id = (r.request ?? r.item).id;
    const bytes = PDF("pan");
    const up = await post(
      portalUpload.POST,
      client,
      { filename: "pan.pdf", mimeType: "application/pdf", size: bytes.length },
      { id },
    );
    const { upload, file: f } = up.json;
    await local.PUT(new Request(upload.url, { method: "PUT", headers: upload.headers, body: bytes }));
    await call(complete.POST, { method: "POST", cookie: client.cookie, params: { id: f.id } });
    const first = await post(portalFulfil.POST, client, { fileId: f.id }, { id });
    const second = await post(portalFulfil.POST, client, { fileId: f.id }, { id });
    expect([first.status, second.status]).toEqual([first.status, first.status]);
    expect(second.json).toEqual(first.json);
    const stranger = await signUp();
    expect((await post(portalFulfil.POST, stranger, { fileId: f.id }, { id })).status).toBe(404);
  });

  it("changes are never sent as whoever is signed in now", async () => {
    const r = await call(tasks.POST, {
      method: "POST",
      cookie: other.cookie,
      headers: { "x-user-id": pro.userId },
      body: { title: "Not mine" },
    });
    expect(r.status).toBe(401);
  });

  it("the copy holds the person's own lists and nothing confidential", async () => {
    const appSecret = "Do not store this";
    await post(tasks.POST, pro, { title: "With details", description: appSecret, clientRecordId: rec });
    const mine = await call(offline.GET, { cookie: pro.cookie });
    expect(mine.status).toBe(200);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    expect(mine.json.userId).toBe(pro.userId);
    expect(mine.json.data.tasks.map((t) => t.title)).toContain("With details");
    expect(mine.json.data.clients).toEqual([[rec, "Offline Client"]]);

    const theirs = await call(offline.GET, { cookie: client.cookie });
    expect(theirs.json.data.consultations[0].with).toBe("Offline Pro");
    for (const copy of [mine.text, theirs.text]) {
      for (const secret of [appSecret, "Private words", "Called, will send", client.email, "9876543210"])
        expect(copy).not.toContain(secret);
      expect(copy).not.toMatch(
        /"(url|storageKey|fileId|pan|gstin|email|phone|description|message|feeQuoted)"/,
      );
    }
    const foreign = await call(offline.GET, { cookie: other.cookie });
    expect(foreign.json.data.tasks).toEqual([]);
    expect(foreign.json.data.clients).toEqual([]);
    expect((await call(offline.GET, { cookie: other.cookie, ws: pro.workspaceId })).status).toBe(403);
    expect((await call(offline.GET, { cookie: admin.cookie })).status).toBe(403);
    expect((await call(offline.GET, {})).status).toBe(401);
  });
});
