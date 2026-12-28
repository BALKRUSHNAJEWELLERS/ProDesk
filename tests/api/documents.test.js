import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, makeListedPro, PDF, signUp, uploadFile, uniq } from "./helpers";
import * as files from "@/app/api/files/route";
import * as complete from "@/app/api/files/[id]/complete/route";
import * as local from "@/app/api/storage/local/route";
import * as clients from "@/app/api/clients/route";
import * as documents from "@/app/api/documents/route";
import * as document from "@/app/api/documents/[id]/route";
import * as versions from "@/app/api/documents/[id]/versions/route";
import * as download from "@/app/api/documents/[id]/download/route";
import * as docRequests from "@/app/api/document-requests/route";
import * as consultations from "@/app/api/consultations/route";
import * as wsConsultation from "@/app/api/workspace/consultations/[id]/route";
import * as portalDocs from "@/app/api/portal/documents/route";
import * as portalDownload from "@/app/api/portal/documents/[id]/download/route";
import * as portalRequests from "@/app/api/portal/document-requests/route";
import * as portalUpload from "@/app/api/portal/document-requests/[id]/upload/route";
import * as portalFulfil from "@/app/api/portal/document-requests/[id]/fulfil/route";
import * as notifications from "@/app/api/notifications/route";
import { db } from "@/server/db";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);

run("documents and private storage", () => {
  let admin, pro, other, client, other2, rec;

  beforeAll(async () => {
    admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Doc Pro" });
    other = await signUp(); // a different client account
    client = await signUp({ name: "Real Client" });
    const made = await call(consultations.POST, {
      method: "POST",
      cookie: client.cookie,
      body: { professionalSlugs: [pro.slug] },
    });
    const accepted = await call(wsConsultation.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: made.json.items[0].id },
      body: { action: "ACCEPT" },
    });
    rec = accepted.json.consultation.clientRecordId;
    other2 = await signUp();
  });

  it("uploads through a signed URL, verifies content, and stores metadata only in the database", async () => {
    const { file, done } = await uploadFile(pro.cookie);
    expect(done.status).toBe(200);
    expect(done.json.file.status).toBe("READY");
    const row = await db().storedFile.findUnique({ where: { id: file.id } });
    expect(row.storageKey).not.toContain("file.pdf"); // filename never in the storage path
    expect(row.workspaceId).toBe(pro.workspaceId);
  });

  it("rejects content that does not match the declared type", async () => {
    const { file, done } = await uploadFile(pro.cookie, {
      bytes: Buffer.from("MZ\x90\x00 this is an exe, not a pdf"),
      filename: "evil.pdf",
    });
    expect(done.status).toBe(422);
    expect((await db().storedFile.findUnique({ where: { id: file.id } })).status).toBe("REJECTED");
  });

  it("rejects wrong sizes, disallowed types and oversized declarations", async () => {
    const bad = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.exe", mimeType: "application/x-msdownload", size: 10, purpose: "document" },
    });
    expect(bad.status).toBe(400);
    const big = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.pdf", mimeType: "application/pdf", size: 26 * 1024 * 1024, purpose: "document" },
    });
    expect(big.status).toBe(400);
    const init = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.pdf", mimeType: "application/pdf", size: 100, purpose: "document" },
    });
    const put = await local.PUT(
      new Request(init.json.upload.url, {
        method: "PUT",
        headers: init.json.upload.headers,
        body: PDF("longer than declared ".repeat(20)),
      }),
    );
    expect(put.status).toBe(400);
  });

  it("upload and download links are signed, tamper-proof and method-bound", async () => {
    const init = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.pdf", mimeType: "application/pdf", size: 20, purpose: "document" },
    });
    const tampered = init.json.upload.url.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    expect(
      (
        await local.PUT(
          new Request(tampered, { method: "PUT", headers: init.json.upload.headers, body: PDF() }),
        )
      ).status,
    ).toBe(403);
    expect((await local.GET(new Request(init.json.upload.url))).status).toBe(403); // an upload link cannot download
    expect(
      (await local.PUT(new Request("http://localhost:3000/api/storage/local", { method: "PUT", body: "x" })))
        .status,
    ).toBe(403);
  });

  it("another user cannot complete my upload", async () => {
    const init = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.pdf", mimeType: "application/pdf", size: PDF("z").length, purpose: "document" },
    });
    const res = await call(complete.POST, {
      method: "POST",
      cookie: other.cookie,
      params: { id: init.json.file.id },
    });
    expect(res.status).toBe(404);
  });

  it("an incomplete upload cannot be attached to a document", async () => {
    const init = await call(files.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { filename: "a.pdf", mimeType: "application/pdf", size: 50, purpose: "document" },
    });
    const res = await call(documents.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { name: "Never uploaded", fileId: init.json.file.id },
    });
    expect(res.status).toBe(400);
  });

  it("serves downloads only via 60s signed URLs and audits every access", async () => {
    const { file } = await uploadFile(pro.cookie, { bytes: PDF("payload-123") });
    const doc = (
      await call(documents.POST, {
        method: "POST",
        cookie: pro.cookie,
        body: { name: "Report.pdf", clientRecordId: rec, fileId: file.id },
      })
    ).json.document;
    const dl = await call(download.GET, { cookie: pro.cookie, params: { id: doc.id } });
    expect(dl.status).toBe(200);
    expect(dl.json.expiresInSeconds).toBe(60);
    expect(dl.headers.get("cache-control")).toBe("no-store");
    const bytes = await local.GET(new Request(dl.json.url));
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get("content-disposition")).toContain("attachment");
    expect(bytes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await bytes.arrayBuffer()).toString()).toContain("payload-123");
    expect(
      await db().auditLog.count({
        where: { action: "file.download", resource: `file:${file.id}`, actorId: pro.userId },
      }),
    ).toBe(1);
  });

  it("expired links stop working", async () => {
    const { signToken } = await import("@/server/storage/local");
    const t = signToken({ k: "x/y", m: "GET", e: Date.now() - 1000, fn: "a.pdf", ct: "application/pdf" });
    expect((await local.GET(new Request(`http://localhost:3000/api/storage/local?t=${t}`))).status).toBe(403);
  });

  it("clients see only documents explicitly shared with them", async () => {
    const { file } = await uploadFile(pro.cookie);
    const doc = (
      await call(documents.POST, {
        method: "POST",
        cookie: pro.cookie,
        body: { name: "Private note.pdf", clientRecordId: rec, fileId: file.id },
      })
    ).json.document;
    const before = await call(portalDocs.GET, { cookie: client.cookie });
    expect(before.json.items.find((d) => d.id === doc.id)).toBeUndefined();
    expect((await call(portalDownload.GET, { cookie: client.cookie, params: { id: doc.id } })).status).toBe(
      404,
    );

    await call(document.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: doc.id },
      body: { sharedWithClient: true },
    });
    expect(
      (await call(portalDocs.GET, { cookie: client.cookie })).json.items.find((d) => d.id === doc.id),
    ).toBeTruthy();
    expect((await call(portalDownload.GET, { cookie: client.cookie, params: { id: doc.id } })).status).toBe(
      200,
    );
    // a different client account cannot reach it
    expect((await call(portalDownload.GET, { cookie: other2.cookie, params: { id: doc.id } })).status).toBe(
      404,
    );
    expect((await call(portalDocs.GET, { cookie: other2.cookie })).json.items).toHaveLength(0);
    expect(
      (await call(notifications.GET, { cookie: client.cookie })).json.items.some(
        (n) => n.type === "document.shared",
      ),
    ).toBe(true);

    await call(document.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: doc.id },
      body: { sharedWithClient: false },
    });
    expect((await call(portalDownload.GET, { cookie: client.cookie, params: { id: doc.id } })).status).toBe(
      404,
    );
  });

  it("clients cannot use workspace document endpoints", async () => {
    expect((await call(documents.GET, { cookie: client.cookie })).status).toBe(403);
  });

  it("keeps versions and soft-deletes documents", async () => {
    const a = await uploadFile(pro.cookie, { bytes: PDF("v1") });
    const doc = (
      await call(documents.POST, {
        method: "POST",
        cookie: pro.cookie,
        body: { name: "Versioned.pdf", fileId: a.file.id },
      })
    ).json.document;
    const b = await uploadFile(pro.cookie, { bytes: PDF("v2") });
    const upd = await call(versions.POST, {
      method: "POST",
      cookie: pro.cookie,
      params: { id: doc.id },
      body: { fileId: b.file.id },
    });
    expect(upd.json.document.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(
      (await call(download.GET, { cookie: pro.cookie, params: { id: doc.id }, query: { version: "1" } }))
        .status,
    ).toBe(200);
    expect(
      (await call(document.DELETE, { method: "DELETE", cookie: pro.cookie, params: { id: doc.id } })).status,
    ).toBe(204);
    expect((await call(document.GET, { cookie: pro.cookie, params: { id: doc.id } })).status).toBe(404);
    expect(await db().document.count({ where: { id: doc.id } })).toBe(1); // row retained
  });

  it("only client documents can be shared", async () => {
    const { file } = await uploadFile(pro.cookie);
    const res = await call(documents.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { name: "Internal.pdf", fileId: file.id, sharedWithClient: true },
    });
    expect(res.status).toBe(400);
  });

  it("document request flow: request, client uploads, request fulfilled, staff notified", async () => {
    const req = await call(docRequests.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { clientRecordId: rec, title: "PAN card copy", dueAt: "2031-01-01T00:00:00Z" },
    });
    expect(req.status).toBe(201);
    const id = req.json.request.id;
    expect(
      (await call(portalRequests.GET, { cookie: client.cookie })).json.items.some((r) => r.id === id),
    ).toBe(true);
    expect((await call(portalRequests.GET, { cookie: other2.cookie })).json.items).toHaveLength(0);
    // another client cannot upload to it
    const sneaky = await call(portalUpload.POST, {
      method: "POST",
      cookie: other2.cookie,
      params: { id },
      body: { filename: "pan.pdf", mimeType: "application/pdf", size: 40 },
    });
    expect(sneaky.status).toBe(404);
    // the real client uploads
    const bytes = PDF("pan");
    const init = await call(portalUpload.POST, {
      method: "POST",
      cookie: client.cookie,
      params: { id },
      body: { filename: "pan.pdf", mimeType: "application/pdf", size: bytes.length },
    });
    expect(init.status).toBe(201);
    await local.PUT(
      new Request(init.json.upload.url, { method: "PUT", headers: init.json.upload.headers, body: bytes }),
    );
    expect(
      (
        await call(complete.POST, {
          method: "POST",
          cookie: client.cookie,
          params: { id: init.json.file.id },
        })
      ).status,
    ).toBe(200);
    const done = await call(portalFulfil.POST, {
      method: "POST",
      cookie: client.cookie,
      params: { id },
      body: { fileId: init.json.file.id },
    });
    expect(done.status).toBe(201);
    expect((await db().documentRequest.findUnique({ where: { id } })).status).toBe("FULFILLED");
    const fulfil = (fileId) =>
      call(portalFulfil.POST, { method: "POST", cookie: client.cookie, params: { id }, body: { fileId } });
    // The same file again (a lost answer) changes nothing; another file is refused
    expect((await fulfil(init.json.file.id)).json.document.id).toBe(done.json.document.id);
    expect(await db().documentVersion.count({ where: { documentId: done.json.document.id } })).toBe(1);
    expect((await fulfil(crypto.randomUUID())).status).toBe(400);
    const doc = await db().document.findUnique({ where: { id: done.json.document.id } });
    expect(doc.workspaceId).toBe(pro.workspaceId);
    expect(
      (await call(notifications.GET, { cookie: pro.cookie })).json.items.some(
        (n) => n.type === "document.received",
      ),
    ).toBe(true);
  });
});
