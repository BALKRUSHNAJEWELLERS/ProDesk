import { beforeAll, describe, expect, it, vi } from "vitest";
import { call, makeAdmin, makeListedPro, signUp, uniq, uploadFile } from "./helpers";
import * as clients from "@/app/api/clients/route";
import * as client from "@/app/api/clients/[id]/route";
import * as pan from "@/app/api/clients/[id]/pan/route";
import * as notes from "@/app/api/clients/[id]/notes/route";
import * as note from "@/app/api/clients/[id]/notes/[noteId]/route";
import * as assignments from "@/app/api/clients/[id]/assignments/route";
import * as clientServices from "@/app/api/clients/[id]/services/route";
import * as workflows from "@/app/api/clients/[id]/workflows/route";
import * as engagement from "@/app/api/client-services/[id]/route";
import * as deliverables from "@/app/api/client-services/[id]/deliverables/route";
import * as offerings from "@/app/api/workspace/services/route";
import * as offering from "@/app/api/workspace/services/[id]/route";
import * as services from "@/app/api/services/route";
import * as tasks from "@/app/api/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as checklist from "@/app/api/tasks/[id]/checklist/route";
import * as fromTemplate from "@/app/api/tasks/from-template/route";
import * as templates from "@/app/api/task-templates/route";
import * as template from "@/app/api/task-templates/[id]/route";
import * as starters from "@/app/api/task-templates/starters/route";
import * as docRequests from "@/app/api/document-requests/route";
import * as fulfil from "@/app/api/document-requests/[id]/fulfil/route";
import * as activity from "@/app/api/activity/route";
import * as members from "@/app/api/workspaces/members/route";
import * as member from "@/app/api/workspaces/members/[id]/route";
import * as active from "@/app/api/workspaces/active/route";
import * as portalTasks from "@/app/api/portal/tasks/route";
import { proOverview } from "@/server/modules/dashboard";
import { getPublicProfessional } from "@/server/modules/professionals";
import { tenantDb } from "@/server/tenant";
import { db } from "@/server/db";

const jar = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar, headers: async () => new Headers() }));

const run = describe.skipIf(!process.env.RUN_DB_TESTS);
const GSTIN = "27AAPFU0939F1ZV";
const PAN = "AAPFU0939F";

run("practice management", () => {
  let owner, other, staff, viewer, portal, ws;
  // As owner by default; `as` picks another person. Staff belong to two practices, so ws is always sent.
  const send = (h, method, { as = owner, ...o } = {}) =>
    call(h[method], { method, cookie: as.cookie, ws: as === other ? undefined : ws, ...o });
  const make = async (body = {}, as) => {
    const r = await send(clients, "POST", { as, body: { displayName: `Client ${uniq()}`, ...body } });
    expect(r.status, r.text).toBe(201);
    return r.json.client;
  };
  const makeTask = async (body) => {
    const r = await send(tasks, "POST", { body: { title: "A task", ...body } });
    expect(r.status, r.text).toBe(201);
    return r.json.task;
  };
  const patchTask = (id, body, as) => send(task, "PATCH", { as, params: { id }, body });
  const error = (r) => r.json.error.details?.[0]?.path;

  beforeAll(async () => {
    const admin = await makeAdmin();
    [owner, other, staff, viewer, portal] = [
      await makeListedPro(admin, { name: "Practice Owner" }),
      await makeListedPro(admin, { name: "Other Practice" }),
      await signUp({ accountType: "ACCOUNTANT", name: "Staff Member" }),
      await signUp({ accountType: "ACCOUNTANT", name: "View Only" }),
      await signUp({ name: "Portal Client" }),
    ];
    ws = owner.workspaceId;
    for (const [p, role, restrictToAssigned] of [
      [staff, "STAFF", true],
      [viewer, "VIEWER", false],
    ]) {
      const r = await send(members, "POST", { body: { email: p.email, role, restrictToAssigned } });
      expect(r.status, r.text).toBe(201);
      p.memberId =
        r.json.member?.id ??
        (
          await db().membership.findFirst({
            where: { userId: p.userId, workspaceId: ws },
          })
        ).id;
    }
  }, 60_000);

  describe("client records", () => {
    it("stores every field, masks the PAN and audits each reveal", async () => {
      const c = await make({
        contactPerson: "Asha Rao",
        phone: "9876500000",
        businessName: "Rao Traders",
        type: "Proprietorship",
        address: "12 MG Road\nPune",
        pan: PAN.toLowerCase(),
        gstin: GSTIN,
      });
      expect(c).toMatchObject({ businessName: "Rao Traders", gstin: GSTIN, panMasked: "••••••939F" });
      const got = await send(client, "GET", { params: { id: c.id } });
      expect(got.json.client.address).toBe("12 MG Road\nPune");
      const list = await send(clients, "GET", { query: { q: "rao trad" } });
      expect(list.json.items.map((i) => i.id)).toContain(c.id);
      for (const r of [got, list]) expect(r.json).not.toHaveProperty("client.pan");
      expect("pan" in list.json.items[0]).toBe(false);

      expect((await send(pan, "POST", { as: viewer, params: { id: c.id } })).status).toBe(403);
      expect((await send(pan, "POST", { as: other, params: { id: c.id } })).status).toBe(404);
      const full = await send(pan, "POST", { params: { id: c.id } });
      expect(full.json.pan).toBe(PAN);
      expect(full.headers.get("cache-control")).toBe("no-store");
      const log = { action: "client.pan_view", resource: `client:${c.id}` };
      expect(await db().auditLog.count({ where: log })).toBe(1);
    });

    it("rejects wrong, mismatched and duplicate tax ids", async () => {
      const post = (body) => send(clients, "POST", { body: { displayName: "Bad ids", ...body } });
      expect(error(await post({ pan: "12345" }))).toBe("pan");
      expect(error(await post({ gstin: "27AAPFU0939F1ZW" }))).toBe("gstin");
      expect(error(await post({ pan: "ABCDE1234F", gstin: GSTIN }))).toBe("gstin");
      expect(error(await post({ gstin: GSTIN }))).toBe("gstin"); // used in the test above
      const c = await make({ pan: "ABCDE1234F" });
      const r = await send(client, "PATCH", { params: { id: c.id }, body: { gstin: "27AAPFU0939F1ZV" } });
      expect(r.status).toBe(400); // checked against the saved PAN too
    });

    it("an edit changes only the fields that were sent", async () => {
      const c = await make({ tags: ["gst"], pan: PAN, notes: "Keep me" });
      const r = await send(client, "PATCH", { params: { id: c.id }, body: { phone: "1234567890" } });
      expect(r.json.client).toMatchObject({ tags: ["gst"], notes: "Keep me", panMasked: "••••••939F" });
    });

    it("notes: team only, edited by the author, removable by a manager", async () => {
      const c = await make();
      const params = { id: c.id };
      await send(assignments, "POST", { params, body: { userId: staff.userId } });
      const n = await send(notes, "POST", { as: staff, params, body: { body: "Called about GST" } });
      expect(n.status).toBe(201);
      const list = await send(notes, "GET", { as: viewer, params });
      expect(list.json.items[0]).toMatchObject({ body: "Called about GST", authorName: "Staff Member" });
      const one = { ...params, noteId: n.json.note.id };
      expect((await send(note, "PATCH", { params: one, body: { body: "x" } })).status).toBe(403);
      expect((await send(note, "PATCH", { as: staff, params: one, body: { body: "Edited" } })).status).toBe(
        200,
      );
      expect((await send(notes, "POST", { as: viewer, params, body: { body: "x" } })).status).toBe(403);
      expect((await send(notes, "GET", { as: other, params })).status).toBe(404);
      expect((await send(note, "DELETE", { params: one })).status).toBe(204);
      const log = await send(activity, "GET", { query: { clientRecordId: c.id } });
      expect(log.json.items.find((a) => a.verb === "note.created").actorName).toBe("Staff Member");
      expect(JSON.stringify(log.json)).not.toContain("Called about GST"); // text stays in the note
    });
  });

  describe("tasks", () => {
    it("editing a finished task does not reopen it", async () => {
      const t = await makeTask({ priority: "HIGH" });
      await patchTask(t.id, { status: "DONE" });
      const r = await patchTask(t.id, { title: "Renamed" });
      expect(r.json.task).toMatchObject({ title: "Renamed", status: "DONE", priority: "HIGH" });
      expect(r.json.task.completedAt).toBeTruthy();
    });

    it("the checklist must be finished first", async () => {
      const t = await makeTask({ checklist: ["One", "Two"] });
      expect((await patchTask(t.id, { status: "DONE" })).status).toBe(409);
      const tick = (index, done = true) =>
        send(checklist, "PATCH", { params: { id: t.id }, body: { index, done } });
      const both = await Promise.all([tick(0), tick(1)]); // at the same time: neither tick may be lost
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect((await tick(5)).status).toBe(404);
      expect((await patchTask(t.id, { status: "DONE" })).status).toBe(200);
      expect((await tick(0, false)).status).toBe(409);
    });

    it("finishing a repeating task creates the next one exactly once", async () => {
      const c = await make();
      const t = await makeTask({
        clientRecordId: c.id,
        title: "GSTR-3B",
        dueAt: "2031-01-31T18:29:59Z",
        recurrence: "MONTHLY",
        recurUntil: "2031-03-31",
        assigneeId: owner.userId,
        checklist: ["Filed"],
      });
      const open = async () =>
        (await send(tasks, "GET", { query: { clientRecordId: c.id, state: "open" } })).json.items;
      await send(checklist, "PATCH", { params: { id: t.id }, body: { index: 0, done: true } });
      await Promise.all([patchTask(t.id, { status: "DONE" }), patchTask(t.id, { status: "DONE" })]);
      let [next, ...more] = await open();
      expect(more).toHaveLength(0);
      expect(next).toMatchObject({
        title: "GSTR-3B",
        dueAt: "2031-02-28T18:29:59.000Z",
        assigneeId: owner.userId,
        checklist: [{ title: "Filed", done: false }],
      });
      // Reopening and finishing again must not add another
      await patchTask(t.id, { status: "TODO" });
      await patchTask(t.id, { status: "DONE" });
      expect(await open()).toHaveLength(1);
      // February leads to 31 March, the last allowed day; then the series ends
      const finish = async (x) => {
        await send(checklist, "PATCH", { params: { id: x.id }, body: { index: 0, done: true } });
        return (await patchTask(x.id, { status: "DONE" })).json.task.nextDueAt;
      };
      expect(await finish(next)).toBe("2031-03-31T18:29:59.000Z");
      [next] = await open();
      expect(await finish(next)).toBeNull();
      expect(await open()).toHaveLength(0);
    });

    it("validates repeat settings, assignee, client and service", async () => {
      const post = (body, as) => send(tasks, "POST", { as, body: { title: "Bad task", ...body } });
      expect(error(await post({ recurrence: "WEEKLY" }))).toBe("dueAt");
      expect((await post({ assigneeId: other.userId })).status).toBe(400);
      const c = await make();
      expect((await post({ clientRecordId: c.id }, other)).status).toBe(404);
      expect((await post({ clientRecordId: c.id, clientServiceId: c.id })).status).toBe(404);
      expect((await post({}, viewer)).status).toBe(403);
      const t = await makeTask({ dueAt: "2031-01-01T00:00:00Z", recurrence: "WEEKLY" });
      expect((await patchTask(t.id, { dueAt: null })).status).toBe(400);
      const stopped = await patchTask(t.id, { recurrence: null });
      expect(stopped.json.task).toMatchObject({ recurrence: null, recurAnchor: null });
    });

    it("filters pending, overdue, assigned and unassigned work", async () => {
      const c = await make();
      const mine = { clientRecordId: c.id };
      const late = await makeTask({ ...mine, dueAt: "2020-01-01T00:00:00Z", assigneeId: owner.userId });
      const later = await makeTask({ ...mine, dueAt: "2031-01-01T00:00:00Z" });
      const ids = async (query) =>
        (await send(tasks, "GET", { query: { ...mine, ...query } })).json.items.map((t) => t.id);
      expect(await ids({ state: "overdue" })).toEqual([late.id]);
      expect(await ids({ state: "open" })).toEqual([late.id, later.id]);
      expect(await ids({ assignee: "me" })).toEqual([late.id]);
      expect(await ids({ assignee: "none" })).toEqual([later.id]);
    });

    it("removing a member returns their open tasks to the team", async () => {
      const temp = await signUp({ accountType: "ACCOUNTANT", name: "Leaver" });
      await send(members, "POST", { body: { email: temp.email, role: "STAFF" } });
      const m = await db().membership.findFirst({ where: { userId: temp.userId, workspaceId: ws } });
      const t = await makeTask({ assigneeId: temp.userId });
      expect((await send(member, "DELETE", { params: { id: m.id } })).status).toBe(204);
      const got = await send(task, "GET", { params: { id: t.id } });
      expect(got.json.task.assigneeId).toBeNull();
    });
  });

  describe("services", () => {
    it("own services stay private; pausing takes a listed service off the profile", async () => {
      const own = await send(offerings, "POST", {
        body: { name: "Bookkeeping desk", priceFrom: 5000, deliverables: ["Monthly P&L"], isListed: true },
      });
      expect(own.status, own.text).toBe(201);
      expect(own.json.offering.isListed).toBe(false);
      const list = (id) => send(offering, "PATCH", { params: { id }, body: { isListed: true } });
      expect(error(await list(own.json.offering.id))).toBe("isListed");
      expect((await send(offerings, "POST", { body: { priceFrom: 1 } })).status).toBe(400); // no name

      const [s] = (await call(services.GET)).json.items;
      const o = (await send(offerings, "POST", { body: { serviceId: s.id, deliverables: ["Report"] } })).json
        .offering;
      expect(o.isListed).toBe(true);
      expect((await getPublicProfessional(owner.slug)).services.map((x) => x.name)).toEqual([s.name]);
      const edit = await send(offering, "PATCH", { params: { id: o.id }, body: { priceFrom: 900 } });
      expect(edit.json.offering).toMatchObject({
        isListed: true,
        deliverables: ["Report"],
        status: "ACTIVE",
      });
      const paused = await send(offering, "PATCH", { params: { id: o.id }, body: { status: "PAUSED" } });
      expect(paused.json.offering.isListed).toBe(false);
      expect((await getPublicProfessional(owner.slug)).services).toEqual([]);
      expect((await list(o.id)).status).toBe(400);
      expect((await send(offerings, "POST", { as: staff, body: { name: "Nope" } })).status).toBe(403);
    });

    it("a client keeps their own copy of fee and deliverables", async () => {
      const o = (
        await send(offerings, "POST", {
          body: { name: `Audit ${uniq()}`, priceFrom: 20000, deliverables: ["Audit report", "Letter"] },
        })
      ).json.offering;
      const c = await make();
      const e = await send(clientServices, "POST", { params: { id: c.id }, body: { offeringId: o.id } });
      expect(e.status, e.text).toBe(201);
      expect(e.json.service).toMatchObject({ fee: 20000, status: "NOT_STARTED" });
      const params = { id: e.json.service.id };
      const set = (body) => send(engagement, "PATCH", { params, body });
      expect((await set({ status: "COMPLETED" })).status).toBe(409);
      for (const index of [0, 1]) await send(deliverables, "PATCH", { params, body: { index, done: true } });
      const done = await set({ status: "COMPLETED" });
      expect(done.json.service.completedAt).toBeTruthy();
      expect((await set({ deliverables: ["Audit report", "New"] })).status).toBe(409);
      expect((await set({ status: "IN_PROGRESS" })).json.service.completedAt).toBeNull();
      expect((await send(offering, "DELETE", { params: { id: o.id } })).status).toBe(204);
      const kept = await send(clientServices, "GET", { params: { id: c.id } });
      expect(kept.json.items).toHaveLength(1);
      expect((await send(engagement, "PATCH", { as: other, params, body: { fee: 1 } })).status).toBe(404);
      expect((await send(clientServices, "GET", { as: other, params: { id: c.id } })).json.items).toEqual([]);
    });
  });

  describe("workflows", () => {
    it("runs GST registration from new client to client update", async () => {
      const tpl = (await send(starters, "POST", { body: { key: "gst-registration" } })).json.template;
      expect((await send(starters, "POST", { body: { key: "gst-registration" } })).status).toBe(409);
      expect((await send(starters, "POST", { as: staff, body: { key: "itr-filing" } })).status).toBe(403);
      const c = await make({ templateId: tpl.id });
      await db().clientRecord.update({ where: { id: c.id }, data: { clientUserId: portal.userId } });
      const load = async () => (await send(workflows, "GET", { params: { id: c.id } })).json.items[0];
      let wf = await load();
      expect(wf.steps.map((s) => s.title)).toEqual([
        "Create client",
        "PAN card",
        "Aadhaar card (masked copy)",
        "Address proof of the business",
        "Bank details",
        "Review documents",
        "Complete checklist",
        "Update client",
      ]);
      expect([wf.done, wf.total]).toEqual([0, 8]);
      const log = await send(activity, "GET", { query: { clientRecordId: c.id } });
      expect(log.json.items.map((a) => a.verb)).toEqual(["workflow.started", "client.created"]);

      for (const s of wf.steps) {
        if (s.kind === "DOCUMENT_REQUEST") {
          const { file } = await uploadFile(owner.cookie, { ws });
          const give = () => send(fulfil, "POST", { params: { id: s.id }, body: { fileId: file.id } });
          const r = await give();
          expect(r.status, r.text).toBe(201);
          expect((await give()).status).toBe(400); // already received
        } else {
          for (const index of (s.checklist ?? []).keys())
            await send(checklist, "PATCH", { params: { id: s.id }, body: { index, done: true } });
          expect((await patchTask(s.id, { status: "DONE" })).status).toBe(200);
        }
      }
      wf = await load();
      expect([wf.done, wf.total]).toEqual([8, 8]);
      const seen = await call(portalTasks.GET, { cookie: portal.cookie });
      expect(seen.json.items.map((t) => t.title)).toEqual(["Update client"]); // internal steps stay internal
      const told = { userId: portal.userId, type: "task.completed" };
      expect(await db().notification.count({ where: told })).toBe(1);
      expect((await send(workflows, "GET", { as: other, params: { id: c.id } })).json.items).toEqual([]);
    });

    it("tells the client once, however many documents are requested", async () => {
      const mate = await signUp({ name: "Second Client" });
      const c = await make();
      await db().clientRecord.update({ where: { id: c.id }, data: { clientUserId: mate.userId } });
      const step = (title) => ({ kind: "DOCUMENT_REQUEST", title });
      const tpl = (
        await send(templates, "POST", {
          body: { name: `Docs ${uniq()}`, items: [step("Doc 1"), step("Doc 2")] },
        })
      ).json.template;
      const r = await send(fromTemplate, "POST", { body: { templateId: tpl.id, clientRecordId: c.id } });
      expect(r.json.created).toBe(2);
      const got = await db().notification.findMany({
        where: { userId: mate.userId, type: "document.requested" },
      });
      expect(got.map((n) => n.title)).toEqual(["2 documents were requested"]);
    });

    it("editing a template leaves running work alone, and other practices cannot use it", async () => {
      const name = `Custom ${uniq()}`;
      const body = { name, items: [{ title: "First" }, { title: "Second", checklist: ["x"] }] };
      const tpl = (await send(templates, "POST", { body })).json.template;
      expect(error(await send(templates, "POST", { body }))).toBe("name");
      const c = await make({ templateId: tpl.id });
      const params = { id: tpl.id };
      const edited = await send(template, "PATCH", { params, body: { items: [{ title: "Only step" }] } });
      expect(edited.json.template).toMatchObject({ name, items: [{ title: "Only step" }] });
      const [wf] = (await send(workflows, "GET", { params: { id: c.id } })).json.items;
      expect(wf.total).toBe(2);
      expect((await patchTask(wf.steps[0].id, { clientRecordId: null })).status).toBe(409);
      expect((await send(template, "GET", { as: other, params })).status).toBe(404);
      expect((await send(template, "PATCH", { as: other, params, body: { name: "Mine" } })).status).toBe(404);
      const theirs = (await send(clients, "POST", { as: other, body: { displayName: "Theirs" } })).json
        .client;
      const steal = { templateId: tpl.id, clientRecordId: theirs.id };
      expect((await send(fromTemplate, "POST", { as: other, body: steal })).status).toBe(404);
    });

    it("a failed workflow leaves no half-created client behind", async () => {
      const displayName = `Ghost ${uniq()}`;
      const r = await send(clients, "POST", {
        body: { displayName, templateId: "00000000-0000-4000-8000-000000000000" },
      });
      expect(r.status).toBe(404);
      expect(await db().clientRecord.count({ where: { displayName } })).toBe(0);
    });

    it("assigning a service can start its workflow", async () => {
      const items = [{ title: "Kick-off" }];
      const tpl = (await send(templates, "POST", { body: { name: `Svc ${uniq()}`, items } })).json.template;
      const o = (await send(offerings, "POST", { body: { name: `Svc ${uniq()}`, templateId: tpl.id } })).json
        .offering;
      const c = await make({ offeringId: o.id });
      const [e] = (await send(clientServices, "GET", { params: { id: c.id } })).json.items;
      expect(e.status).toBe("IN_PROGRESS");
      const [t] = (await send(tasks, "GET", { query: { clientRecordId: c.id } })).json.items;
      expect(t).toMatchObject({ title: "Kick-off", clientServiceId: e.id });
      expect(
        (await send(offerings, "POST", { as: other, body: { name: "X y", templateId: tpl.id } })).status,
      ).toBe(400);
    });
  });

  it("members limited to assigned clients see nothing of the others", async () => {
    const hidden = await make();
    const o = (await send(offerings, "POST", { body: { name: `Hidden ${uniq()}` } })).json.offering;
    const params = { id: hidden.id };
    const e = (await send(clientServices, "POST", { params, body: { offeringId: o.id } })).json.service;
    const t = await makeTask({ clientRecordId: hidden.id });
    const q = (await send(docRequests, "POST", { body: { clientRecordId: hidden.id, title: "Hidden doc" } }))
      .json.request;
    const as = staff;
    expect((await send(client, "GET", { as, params })).status).toBe(404);
    expect((await send(notes, "GET", { as, params })).status).toBe(404);
    expect((await send(clientServices, "GET", { as, params })).json.items).toEqual([]);
    expect((await send(engagement, "PATCH", { as, params: { id: e.id }, body: { fee: 1 } })).status).toBe(
      404,
    );
    expect((await patchTask(t.id, { title: "Mine now" }, staff)).status).toBe(404);
    const { file } = await uploadFile(staff.cookie, { ws });
    const give = { as, params: { id: q.id }, body: { fileId: file.id } };
    expect((await send(fulfil, "POST", give)).status).toBe(404);

    const membership = await db().membership.findUnique({ where: { id: staff.memberId } });
    const profile = await db().professionalProfile.findUnique({ where: { userId: staff.userId } });
    const ctx = { user: { id: staff.userId }, membership, profile, workspaceId: ws, db: tenantDb(ws) };
    const seen = await proOverview(ctx);
    expect(seen.counts.clients).toBe(1); // the one from the notes test
    expect(seen.tasks.map((x) => x.id)).not.toContain(t.id);
    expect(seen.verification).toBeNull(); // the firm's page, not their own practice

    // Assigning the client opens it up
    await send(assignments, "POST", { params, body: { userId: staff.userId } });
    expect((await send(client, "GET", { as, params })).status).toBe(200);
    expect((await patchTask(t.id, { title: "Mine now" }, staff)).status).toBe(200);
  });

  it("the practice switcher only accepts practices you belong to", async () => {
    const put = (as, workspaceId) =>
      call(active.PUT, { method: "PUT", cookie: as.cookie, body: { workspaceId } });
    expect((await put(other, ws)).status).toBe(403);
    expect(jar.set).not.toHaveBeenCalled();
    expect((await put(staff, ws)).status).toBe(200);
    expect(jar.set).toHaveBeenCalledWith("pd_workspace", ws, expect.objectContaining({ httpOnly: true }));
  });

  it("the database itself refuses inconsistent rows", async () => {
    const c = await make();
    const row = { workspaceId: ws, clientRecordId: c.id, name: "x", createdById: owner.userId };
    await expect(db().clientService.create({ data: { ...row, status: "COMPLETED" } })).rejects.toThrow();
    await expect(
      db().workspaceService.create({ data: { workspaceId: ws, name: "x", isListed: true } }),
    ).rejects.toThrow();
    await expect(
      db().task.create({
        data: { workspaceId: ws, title: "x", createdById: owner.userId, recurrence: "WEEKLY" },
      }),
    ).rejects.toThrow();
  });
});
