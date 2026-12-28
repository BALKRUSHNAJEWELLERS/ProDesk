import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, makeListedPro, PDF, signUp, uploadFile, uniq } from "./helpers";
import * as files from "@/app/api/files/route";
import * as complete from "@/app/api/files/[id]/complete/route";
import * as local from "@/app/api/storage/local/route";
import * as clients from "@/app/api/clients/route";
import * as documents from "@/app/api/documents/route";
import * as folders from "@/app/api/documents/folders/route";
import * as document from "@/app/api/documents/[id]/route";
import * as versions from "@/app/api/documents/[id]/versions/route";
import * as download from "@/app/api/documents/[id]/download/route";
import * as review from "@/app/api/documents/[id]/review/route";
import * as comments from "@/app/api/documents/[id]/comments/route";
import * as history from "@/app/api/documents/[id]/history/route";
import * as docRequest from "@/app/api/document-requests/[id]/route";
import * as docRequests from "@/app/api/document-requests/route";
import * as batch from "@/app/api/document-requests/batch/route";
import * as receive from "@/app/api/document-requests/[id]/fulfil/route";
import * as portalDocs from "@/app/api/portal/documents/route";
import * as portalDoc from "@/app/api/portal/documents/[id]/route";
import * as portalComments from "@/app/api/portal/documents/[id]/comments/route";
import * as portalDownload from "@/app/api/portal/documents/[id]/download/route";
import * as portalRequests from "@/app/api/portal/document-requests/route";
import * as portalUpload from "@/app/api/portal/document-requests/[id]/upload/route";
import * as portalFulfil from "@/app/api/portal/document-requests/[id]/fulfil/route";
import * as notifications from "@/app/api/notifications/route";
import { missingCategories } from "@/server/modules/document-requests";
import { tenantDb } from "@/server/tenant";
import { db } from "@/server/db";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

run("secure document portal", () => {
  let admin, pro, rival, viewer, limited, client, stranger, rec, rec2;

  const as =
    (who) =>
    (mod, method, { id, ...o } = {}) =>
      call(mod[method], { method, cookie: who.cookie, ws: who.ws, params: { id }, ...o });
  const member = async (role, restrictToAssigned = false) => {
    const m = await signUp({ accountType: "CHARTERED_ACCOUNTANT", name: `${role} member` });
    await db().membership.create({
      data: { userId: m.userId, workspaceId: pro.workspaceId, role, restrictToAssigned },
    });
    return { ...m, ws: pro.workspaceId };
  };
  const newDoc = async (body = {}, bytes) => {
    const { file } = await uploadFile(pro.cookie, { bytes });
    const r = await as(pro)(documents, "POST", {
      body: { name: `Doc ${uniq()}`, clientRecordId: rec, fileId: file.id, ...body },
    });
    expect(r.status).toBe(201);
    return r.json.document;
  };
  const ask = async (body = {}) =>
    (await as(pro)(docRequests, "POST", { body: { clientRecordId: rec, title: "PAN card", ...body } })).json
      .request;
  /** The client's three upload steps, then the answer to the request. */
  const send = async (id, who = client, content = uniq()) => {
    const bytes = PDF(content);
    const init = await as(who)(portalUpload, "POST", {
      id,
      body: { filename: "pan.pdf", mimeType: "application/pdf", size: bytes.length },
    });
    if (init.status !== 201) return init;
    const { url, headers } = init.json.upload;
    await local.PUT(new Request(url, { method: "PUT", headers, body: bytes }));
    await as(who)(complete, "POST", { id: init.json.file.id });
    return as(who)(portalFulfil, "POST", { id, body: { fileId: init.json.file.id } });
  };
  const decide = (id, body, who = pro) => as(who)(review, "POST", { id, body });
  const ownRequest = async (id) =>
    (await as(client)(portalRequests, "GET", { query: { limit: "100" } })).json.items.find(
      (r) => r.id === id,
    );
  const told = async (who, type) =>
    (await as(who)(notifications, "GET")).json.items.filter((n) => n.type === type).length;

  beforeAll(async () => {
    admin = await makeAdmin();
    [pro, rival] = [await makeListedPro(admin), await makeListedPro(admin)];
    client = await signUp({ name: "Portal Client" });
    stranger = await signUp({ name: "Other Client" });
    const make = async (displayName) =>
      (await call(clients.POST, { method: "POST", cookie: pro.cookie, body: { displayName } })).json.client
        .id;
    [rec, rec2] = [await make("Portal Client"), await make("Second Client")];
    await db().clientRecord.update({ where: { id: rec }, data: { clientUserId: client.userId } });
    viewer = await member("VIEWER");
    limited = await member("STAFF", true);
    await db().clientAssignment.create({
      data: { workspaceId: pro.workspaceId, clientRecordId: rec2, userId: limited.userId },
    });
  }, 60000);

  it("request, upload, reject with a reason, replace, approve", async () => {
    const r = await ask({ category: "PAN" });
    const { id } = (await send(r.id)).json.document;
    let doc = (await as(pro)(document, "GET", { id })).json.document;
    expect(doc).toMatchObject({ category: "PAN", reviewStatus: "PENDING", sharedWithClient: true });
    expect((await ownRequest(r.id)).state).toBe("SUBMITTED");
    expect((await send(r.id)).status).toBe(400); // cannot replace while it is being reviewed

    const noReason = await decide(id, { decision: "REJECT", version: 1 });
    expect(noReason.status).toBe(400);
    const before = await told(client, "document.rejected");
    expect((await decide(id, { decision: "REJECT", version: 1, note: "Too blurry" })).status).toBe(200);
    expect(await told(client, "document.rejected")).toBe(before + 1);
    expect(await ownRequest(r.id)).toMatchObject({
      state: "REJECTED",
      reviewNote: "Too blurry",
      documentId: id,
    });

    const again = await send(r.id);
    expect(again.json.document.id).toBe(id); // same document, new version
    doc = (await as(pro)(document, "GET", { id })).json.document;
    expect(doc).toMatchObject({ reviewStatus: "PENDING", reviewNote: null, reviewedAt: null });
    expect(doc.versions.map((v) => v.version)).toEqual([2, 1]);

    // A decision about the version seen earlier must not land on the new one
    expect((await decide(id, { decision: "APPROVE", version: 1 })).json.error.code).toBe("newer_version");
    expect((await decide(id, { decision: "APPROVE", version: 2 })).status).toBe(200);
    expect((await ownRequest(r.id)).state).toBe("DOC_APPROVED");
    expect((await send(r.id)).status).toBe(400);

    const verbs = (await as(pro)(history, "GET", { id })).json.items.map((e) => e.verb);
    for (const v of ["docrequest.fulfilled", "document.rejected", "docrequest.replaced", "document.approved"])
      expect(verbs).toContain(v);
  });

  it("two answers at the same moment: only one is accepted", async () => {
    const r = await ask();
    const res = await Promise.all([send(r.id), send(r.id)]);
    expect(res.map((x) => x.status).sort()).toEqual([201, 400]);
    expect(
      await db().document.count({
        where: { name: { startsWith: "PAN card" }, fulfils: { some: { id: r.id } } },
      }),
    ).toBe(1);
  });

  it("simultaneous new versions get different numbers", async () => {
    const d = await newDoc();
    const ups = await Promise.all([uploadFile(pro.cookie), uploadFile(pro.cookie), uploadFile(pro.cookie)]);
    const res = await Promise.all(
      ups.map((u) => as(pro)(versions, "POST", { id: d.id, body: { fileId: u.file.id } })),
    );
    expect(res.map((x) => x.status)).toEqual([201, 201, 201]);
    const now = (await as(pro)(document, "GET", { id: d.id })).json.document;
    expect(now.versions.map((v) => v.version)).toEqual([4, 3, 2, 1]);
  });

  it("one upload cannot become two documents", async () => {
    const { file } = await uploadFile(pro.cookie);
    const body = { name: "Twice", fileId: file.id };
    const res = await Promise.all([1, 2].map(() => as(pro)(documents, "POST", { body })));
    expect(res.filter((x) => x.status === 201)).toHaveLength(1);
  });

  it("the practice's own files are not reviewed; rejecting an emailed file opens a request", async () => {
    const own = await newDoc();
    expect((await decide(own.id, { decision: "APPROVE", version: 1 })).json.error.code).toBe(
      "not_reviewable",
    );
    const emailed = await newDoc({ needsReview: true, category: "GST" });
    await decide(emailed.id, { decision: "REJECT", version: 1, note: "Wrong year" });
    const req = await db().documentRequest.findFirst({ where: { fulfilledById: emailed.id } });
    // The file itself was never shared, so the client sees the reason but gets no link to it
    expect(await ownRequest(req.id)).toMatchObject({ state: "REJECTED", documentId: null });
    expect((await as(client)(portalDoc, "GET", { id: emailed.id })).status).toBe(404);
    expect((await send(req.id)).json.document.id).toBe(emailed.id);
    expect((await as(client)(portalDoc, "GET", { id: emailed.id })).status).toBe(200);
  });

  it("deleting a rejected file, or cancelling, resolves the request", async () => {
    const [a, b] = [await ask(), await ask()];
    const [da, dbb] = [(await send(a.id)).json.document.id, (await send(b.id)).json.document.id];
    expect((await as(pro)(docRequest, "PATCH", { id: b.id, body: { status: "CANCELLED" } })).status).toBe(
      400,
    );
    for (const id of [da, dbb]) await decide(id, { decision: "REJECT", version: 1, note: "No" });
    expect((await as(pro)(document, "DELETE", { id: da })).status).toBe(204);
    expect((await ownRequest(a.id)).state).toBe("OPEN");
    expect((await as(pro)(docRequest, "PATCH", { id: b.id, body: { status: "CANCELLED" } })).status).toBe(
      200,
    );
    expect(await ownRequest(b.id)).toBeUndefined();
  });

  it("internal comments never reach the client; shared ones go both ways", async () => {
    const d = await newDoc({ sharedWithClient: true });
    const add = (body) => as(pro)(comments, "POST", { id: d.id, body });
    await add({ body: "INTERNAL looks odd" });
    await add({ body: "Please check page 2", clientVisible: true });
    expect((await as(client)(portalComments, "POST", { id: d.id, body: { body: "Done" } })).status).toBe(201);
    const seen = await as(client)(portalDoc, "GET", { id: d.id });
    expect(seen.json.document.comments.map((c) => c.body)).toEqual(["Please check page 2", "Done"]);
    expect(seen.text).not.toContain("INTERNAL");
    expect((await as(pro)(comments, "GET", { id: d.id })).json.items).toHaveLength(3);
    expect(await told(pro, "document.comment")).toBe(1);
    const hidden = await newDoc();
    const bad = await as(pro)(comments, "POST", { id: hidden.id, body: { body: "Hi", clientVisible: true } });
    expect(bad.status).toBe(400); // the client could not read it
  });

  it("rename, categorise, move and share are recorded", async () => {
    const d = await newDoc();
    const res = await as(pro)(document, "PATCH", {
      id: d.id,
      body: { name: "FY26 invoices", category: "INVOICE", folder: "FY 2026-27", sharedWithClient: true },
    });
    expect(res.json.document).toMatchObject({ category: "INVOICE", folder: "FY 2026-27" });
    const verbs = (await as(pro)(history, "GET", { id: d.id })).json.items.map((e) => e.verb);
    for (const v of ["renamed", "categorised", "moved", "shared"]) expect(verbs).toContain(`document.${v}`);
    const find = async (query) =>
      (await as(pro)(documents, "GET", { query: { clientRecordId: rec, ...query } })).json.items.map(
        (x) => x.id,
      );
    expect(await find({ category: "INVOICE" })).toEqual([d.id]);
    expect(await find({ folder: "FY 2026-27" })).toEqual([d.id]);
    expect(await find({ category: "LEGAL" })).toEqual([]);
    expect((await as(pro)(documents, "GET", { query: { category: "NOPE" } })).status).toBe(400);
    const cleared = await as(pro)(document, "PATCH", { id: d.id, body: { folder: "" } });
    expect(cleared.json.document.folder).toBeNull();
  });

  it("folders count per client, and missing categories shrink as documents arrive", async () => {
    const ctx = {
      db: tenantDb(pro.workspaceId),
      workspaceId: pro.workspaceId,
      membership: {},
      user: { id: pro.userId },
    };
    expect(await missingCategories(ctx, rec2)).toHaveLength(9);
    const res = await as(pro)(batch, "POST", {
      body: {
        clientRecordId: rec2,
        items: [
          { title: "PAN card", category: "PAN" },
          { title: "Invoices", category: "INVOICE" },
        ],
      },
    });
    expect(res.json.items).toHaveLength(2);
    await newDoc({ clientRecordId: rec2, category: "LEGAL", needsReview: true });
    const missing = await missingCategories(ctx, rec2);
    expect(missing).toHaveLength(6);
    expect(missing).not.toContain("LEGAL");
    const f = (await as(pro)(folders, "GET")).json.items.find((x) => x.id === rec2);
    expect(f).toMatchObject({ name: "Second Client", documents: 1, pending: 1, waiting: 2 });
  });

  it("previews are inline for safe types only, and logged separately", async () => {
    const d = await newDoc();
    const link = await as(pro)(download, "GET", { id: d.id, query: { preview: "1" } });
    const shown = await local.GET(new Request(link.json.url));
    expect(shown.headers.get("content-disposition")).toMatch(/^inline/);
    const csv = await uploadFile(pro.cookie, {
      bytes: Buffer.from("a,b\n1,2"),
      mimeType: "text/csv",
      filename: "a.csv",
    });
    const sheet = await newDocFrom(csv.file.id);
    expect((await as(pro)(download, "GET", { id: sheet, query: { preview: "1" } })).status).toBe(415);
    const items = (who) => as(who)(history, "GET", { id: d.id }).then((r) => r.json.items);
    expect((await items(pro)).some((e) => e.verb === "file.preview")).toBe(true);
    expect((await items(viewer)).some((e) => e.verb.startsWith("file."))).toBe(false); // managers only
  });
  const newDocFrom = async (fileId) =>
    (await as(pro)(documents, "POST", { body: { name: "Sheet", fileId } })).json.document.id;

  it("another practice, another client and limited members get nothing", async () => {
    const d = await newDoc({ sharedWithClient: true, needsReview: true });
    const { file } = await uploadFile(rival.cookie);
    const review1 = { decision: "APPROVE", version: 1 };
    for (const who of [rival, limited]) {
      const tries = [
        as(who)(document, "GET", { id: d.id }),
        as(who)(document, "PATCH", { id: d.id, body: { name: "Mine" } }),
        as(who)(download, "GET", { id: d.id }),
        as(who)(download, "GET", { id: d.id, query: { preview: "1" } }),
        as(who)(history, "GET", { id: d.id }),
        as(who)(comments, "GET", { id: d.id }),
        as(who)(comments, "POST", { id: d.id, body: { body: "x" } }),
        decide(d.id, review1, who),
      ];
      expect((await Promise.all(tries)).map((r) => r.status)).toEqual(tries.map(() => 404));
      const listed = await as(who)(documents, "GET", { query: { clientRecordId: rec } });
      expect(listed.json.items).toEqual([]);
      const own = (await as(who)(folders, "GET")).json.items.map((f) => f.id);
      expect(own).not.toContain(rec);
    }
    const asked = await as(rival)(batch, "POST", {
      body: { clientRecordId: rec, items: [{ title: "PAN" }] },
    });
    expect(asked.status).toBe(404);
    // A file uploaded in one practice cannot be attached in another
    const foreign = await as(pro)(documents, "POST", { body: { name: "x", fileId: file.id } });
    expect(foreign.status).toBe(400);
    const r = await ask();
    expect((await as(rival)(receive, "POST", { id: r.id, body: { fileId: file.id } })).status).toBe(404);

    for (const [mod, method, o] of [
      [portalDoc, "GET", {}],
      [portalDownload, "GET", {}],
      [portalComments, "POST", { body: { body: "x" } }],
    ])
      expect((await as(stranger)(mod, method, { id: d.id, ...o })).status).toBe(404);
    expect((await send(r.id, stranger)).status).toBe(404);
    expect((await as(stranger)(portalDocs, "GET")).json.items).toEqual([]);
  });

  it("viewers read but do not decide, comment, upload or request", async () => {
    const d = await newDoc({ needsReview: true });
    expect((await as(viewer)(document, "GET", { id: d.id })).status).toBe(200);
    const tries = [
      decide(d.id, { decision: "APPROVE", version: 1 }, viewer),
      as(viewer)(comments, "POST", { id: d.id, body: { body: "x" } }),
      as(viewer)(batch, "POST", { body: { clientRecordId: rec, items: [{ title: "PAN" }] } }),
      as(viewer)(document, "DELETE", { id: d.id }),
      as(viewer)(files, "POST", {
        body: { filename: "a.pdf", mimeType: "application/pdf", size: 9, purpose: "document" },
      }),
    ];
    expect((await Promise.all(tries)).map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
  });

  it("a checked file cannot be swapped through the upload link", async () => {
    const good = PDF("genuine");
    const init = await as(pro)(files, "POST", {
      body: { filename: "a.pdf", mimeType: "application/pdf", size: good.length, purpose: "document" },
    });
    const { url, headers } = init.json.upload;
    const put = (body) => local.PUT(new Request(url, { method: "PUT", headers, body }));
    await put(good);
    expect((await as(pro)(complete, "POST", { id: init.json.file.id })).status).toBe(200);
    await put(Buffer.alloc(good.length, "X")); // the link is still valid for some minutes
    const id = await newDocFrom(init.json.file.id);
    const link = await as(pro)(download, "GET", { id });
    const bytes = Buffer.from(await (await local.GET(new Request(link.json.url))).arrayBuffer());
    expect(bytes.equals(good)).toBe(true);
  });

  it("checks file names and the inside of Office files", async () => {
    const start = (filename, mimeType) =>
      as(pro)(files, "POST", { body: { filename, mimeType, size: 50, purpose: "document" } });
    expect((await start("invoice.pdf.exe", "application/pdf")).status).toBe(400);
    expect((await start("page.html", "text/plain")).status).toBe(400);
    const zip = (...names) =>
      uploadFile(pro.cookie, {
        bytes: Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(names.join("\n"))]),
        mimeType: DOCX,
        filename: "a.docx",
      }).then((r) => r.done.status);
    expect(await zip("[Content_Types].xml", "word/document.xml")).toBe(200);
    expect(await zip("payload.exe")).toBe(422);
    expect(await zip("[Content_Types].xml", "xl/workbook.xml")).toBe(422);
    expect(await zip("[Content_Types].xml", "word/document.xml", "word/vbaProject.bin")).toBe(422);
  });
});
