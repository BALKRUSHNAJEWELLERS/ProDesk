import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, makeListedPro, signUp, uniq, uploadFile } from "./helpers";
import * as clients from "@/app/api/clients/route";
import * as client from "@/app/api/clients/[id]/route";
import * as assignments from "@/app/api/clients/[id]/assignments/route";
import * as tasks from "@/app/api/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as documents from "@/app/api/documents/route";
import * as document from "@/app/api/documents/[id]/route";
import * as download from "@/app/api/documents/[id]/download/route";
import * as appointments from "@/app/api/appointments/route";
import * as members from "@/app/api/workspaces/members/route";
import * as member from "@/app/api/workspaces/members/[id]/route";
import * as conversations from "@/app/api/conversations/route";
import * as activity from "@/app/api/activity/route";
import * as consultations from "@/app/api/consultations/route";
import * as wsConsultations from "@/app/api/workspace/consultations/route";
import * as wsConsultation from "@/app/api/workspace/consultations/[id]/route";
import * as docRequests from "@/app/api/document-requests/route";
import { tenantDb } from "@/server/tenant";
import { db } from "@/server/db";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);

run("tenant isolation", () => {
  let admin, A, B, clientA, taskA, docA;

  beforeAll(async () => {
    admin = await makeAdmin();
    A = await makeListedPro(admin, { name: "Firm A" });
    B = await makeListedPro(admin, { name: "Firm B" });
    clientA = (
      await call(clients.POST, {
        method: "POST",
        cookie: A.cookie,
        body: { displayName: "Secret Client A", email: `c-${uniq()}@example.com` },
      })
    ).json.client;
    taskA = (
      await call(tasks.POST, {
        method: "POST",
        cookie: A.cookie,
        body: { title: "A's task", clientRecordId: clientA.id },
      })
    ).json.task;
    const { file } = await uploadFile(A.cookie);
    docA = (
      await call(documents.POST, {
        method: "POST",
        cookie: A.cookie,
        body: { name: "A secret.pdf", clientRecordId: clientA.id, fileId: file.id },
      })
    ).json.document;
  });

  it("B cannot read, list, edit or archive A's client", async () => {
    expect((await call(client.GET, { cookie: B.cookie, params: { id: clientA.id } })).status).toBe(404);
    expect(
      (
        await call(client.PATCH, {
          method: "PATCH",
          cookie: B.cookie,
          params: { id: clientA.id },
          body: { displayName: "pwned" },
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(client.DELETE, { method: "DELETE", cookie: B.cookie, params: { id: clientA.id } })).status,
    ).toBe(404);
    const list = await call(clients.GET, { cookie: B.cookie });
    expect(list.json.items.find((c) => c.id === clientA.id)).toBeUndefined();
    expect((await db().clientRecord.findUnique({ where: { id: clientA.id } })).displayName).toBe(
      "Secret Client A",
    );
  });

  it("B cannot touch A's tasks, documents, or download A's files", async () => {
    expect((await call(task.GET, { cookie: B.cookie, params: { id: taskA.id } })).status).toBe(404);
    expect(
      (await call(task.DELETE, { method: "DELETE", cookie: B.cookie, params: { id: taskA.id } })).status,
    ).toBe(404);
    expect((await call(document.GET, { cookie: B.cookie, params: { id: docA.id } })).status).toBe(404);
    expect((await call(download.GET, { cookie: B.cookie, params: { id: docA.id } })).status).toBe(404);
    expect(
      (await call(document.DELETE, { method: "DELETE", cookie: B.cookie, params: { id: docA.id } })).status,
    ).toBe(404);
    expect((await call(tasks.GET, { cookie: B.cookie })).json.items).toHaveLength(0);
    expect((await call(documents.GET, { cookie: B.cookie })).json.items).toHaveLength(0);
  });

  it("B cannot attach its records to A's client (foreign id injection)", async () => {
    expect(
      (
        await call(tasks.POST, {
          method: "POST",
          cookie: B.cookie,
          body: { title: "xx", clientRecordId: clientA.id },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(appointments.POST, {
          method: "POST",
          cookie: B.cookie,
          body: {
            title: "xx",
            clientRecordId: clientA.id,
            startsAt: "2030-01-01T10:00:00Z",
            endsAt: "2030-01-01T11:00:00Z",
          },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(conversations.POST, {
          method: "POST",
          cookie: B.cookie,
          body: { clientRecordId: clientA.id, body: "hi" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(docRequests.POST, {
          method: "POST",
          cookie: B.cookie,
          body: { clientRecordId: clientA.id, title: "Give me docs" },
        })
      ).status,
    ).toBe(404);
    const { file } = await uploadFile(B.cookie);
    expect(
      (
        await call(documents.POST, {
          method: "POST",
          cookie: B.cookie,
          body: { name: "xx", clientRecordId: clientA.id, fileId: file.id },
        })
      ).status,
    ).toBe(404);
  });

  it("B cannot reuse A's uploaded file or assign A's staff", async () => {
    const { file } = await uploadFile(A.cookie);
    const res = await call(documents.POST, {
      method: "POST",
      cookie: B.cookie,
      body: { name: "stolen", fileId: file.id },
    });
    expect(res.status).toBe(400);
    const mine = (
      await call(clients.POST, { method: "POST", cookie: B.cookie, body: { displayName: "B client" } })
    ).json.client;
    const assign = await call(assignments.POST, {
      method: "POST",
      cookie: B.cookie,
      params: { id: mine.id },
      body: { userId: A.userId },
    });
    expect(assign.status).toBe(400);
  });

  it("a workspace header for someone else's workspace is refused", async () => {
    const res = await call(clients.GET, { cookie: B.cookie, ws: A.workspaceId });
    expect(res.status).toBe(403);
  });

  it("client accounts and admins have no workspace access", async () => {
    const c = await signUp();
    expect((await call(clients.GET, { cookie: c.cookie })).status).toBe(403);
    expect((await call(clients.GET, { cookie: admin.cookie })).status).toBe(403);
    expect((await call(documents.GET, { cookie: c.cookie })).status).toBe(403);
  });

  it("unauthenticated requests get 401", async () => {
    expect((await call(clients.GET)).status).toBe(401);
    expect((await call(tasks.POST, { method: "POST", body: { title: "xx" } })).status).toBe(401);
  });

  it("the scoped database forces workspaceId on every query and forbids upsert", async () => {
    const dbB = tenantDb(B.workspaceId);
    expect(await dbB.clientRecord.findUnique({ where: { id: clientA.id } })).toBeNull();
    expect(await dbB.clientRecord.count({ where: { id: clientA.id } })).toBe(0);
    expect(
      (await dbB.clientRecord.updateMany({ where: { id: clientA.id }, data: { displayName: "xx" } })).count,
    ).toBe(0);
    const made = await dbB.task.create({
      data: { title: "forced", createdById: B.userId, workspaceId: A.workspaceId },
    });
    expect(made.workspaceId).toBe(B.workspaceId); // caller cannot override the tenant
    await expect(
      dbB.task.upsert({ where: { id: made.id }, create: { title: "xx", createdById: B.userId }, update: {} }),
    ).rejects.toThrow(/upsert/);
  });

  it("activity feeds are per workspace", async () => {
    const a = (await call(activity.GET, { cookie: A.cookie })).json.items;
    const b = (await call(activity.GET, { cookie: B.cookie })).json.items;
    expect(a.length).toBeGreaterThan(0);
    expect(b.some((x) => x.clientRecordId === clientA.id)).toBe(false);
  });

  it("consultation requests reach only the targeted workspace", async () => {
    const c = await signUp();
    const made = await call(consultations.POST, {
      method: "POST",
      cookie: c.cookie,
      body: { professionalSlugs: [A.slug], message: "Help" },
    });
    expect(made.status).toBe(201);
    const id = made.json.items[0].id;
    expect((await call(wsConsultations.GET, { cookie: A.cookie })).json.items.some((x) => x.id === id)).toBe(
      true,
    );
    expect((await call(wsConsultations.GET, { cookie: B.cookie })).json.items.some((x) => x.id === id)).toBe(
      false,
    );
    expect(
      (
        await call(wsConsultation.PATCH, {
          method: "PATCH",
          cookie: B.cookie,
          params: { id },
          body: { action: "ACCEPT" },
        })
      ).status,
    ).toBe(404);
  });
});

run("staff roles and assignments", () => {
  let admin, owner, staff, viewer, c1, c2;

  beforeAll(async () => {
    admin = await makeAdmin();
    owner = await makeListedPro(admin, { name: "Owner" });
    staff = await signUp({ accountType: "ACCOUNTANT", name: "Staffer" });
    viewer = await signUp({ accountType: "ACCOUNTANT", name: "Viewer" });
    const s = await call(members.POST, {
      method: "POST",
      cookie: owner.cookie,
      body: { email: staff.email, role: "STAFF", restrictToAssigned: true },
    });
    const v = await call(members.POST, {
      method: "POST",
      cookie: owner.cookie,
      body: { email: viewer.email, role: "VIEWER" },
    });
    staff.membershipId = s.json.member.id;
    viewer.membershipId = v.json.member.id;
    c1 = (
      await call(clients.POST, { method: "POST", cookie: owner.cookie, body: { displayName: "Client One" } })
    ).json.client;
    c2 = (
      await call(clients.POST, { method: "POST", cookie: owner.cookie, body: { displayName: "Client Two" } })
    ).json.client;
    await call(assignments.POST, {
      method: "POST",
      cookie: owner.cookie,
      params: { id: c1.id },
      body: { userId: staff.userId },
    });
  });

  it("a restricted staff member sees only assigned clients", async () => {
    const list = await call(clients.GET, { cookie: staff.cookie, ws: owner.workspaceId });
    expect(list.json.items.map((c) => c.id)).toEqual([c1.id]);
    expect(
      (await call(client.GET, { cookie: staff.cookie, ws: owner.workspaceId, params: { id: c2.id } })).status,
    ).toBe(404);
    expect(
      (
        await call(tasks.POST, {
          method: "POST",
          cookie: staff.cookie,
          ws: owner.workspaceId,
          body: { title: "xx", clientRecordId: c2.id },
        })
      ).status,
    ).toBe(404);
  });

  it("a restricted member can see clients they create themselves", async () => {
    const mine = await call(clients.POST, {
      method: "POST",
      cookie: staff.cookie,
      ws: owner.workspaceId,
      body: { displayName: "Staff-made" },
    });
    expect(mine.status).toBe(201);
    const ids = (await call(clients.GET, { cookie: staff.cookie, ws: owner.workspaceId })).json.items.map(
      (c) => c.id,
    );
    expect(ids).toContain(mine.json.client.id);
  });

  it("a viewer can read but not write, and the denial is audited", async () => {
    expect((await call(clients.GET, { cookie: viewer.cookie, ws: owner.workspaceId })).status).toBe(200);
    const denied = await call(clients.POST, {
      method: "POST",
      cookie: viewer.cookie,
      ws: owner.workspaceId,
      body: { displayName: "nope" },
    });
    expect(denied.status).toBe(403);
    expect(
      (
        await call(tasks.POST, {
          method: "POST",
          cookie: viewer.cookie,
          ws: owner.workspaceId,
          body: { title: "nope" },
        })
      ).status,
    ).toBe(403);
    expect(
      await db().auditLog.count({ where: { actorId: viewer.userId, action: "authz.deny" } }),
    ).toBeGreaterThan(0);
  });

  it("staff cannot manage members, delete clients or change roles", async () => {
    expect(
      (
        await call(members.POST, {
          method: "POST",
          cookie: staff.cookie,
          ws: owner.workspaceId,
          body: { email: viewer.email },
        })
      ).status,
    ).toBe(403);
    expect((await call(members.GET, { cookie: staff.cookie, ws: owner.workspaceId })).status).toBe(403);
    expect(
      (
        await call(client.DELETE, {
          method: "DELETE",
          cookie: staff.cookie,
          ws: owner.workspaceId,
          params: { id: c1.id },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(member.PATCH, {
          method: "PATCH",
          cookie: staff.cookie,
          ws: owner.workspaceId,
          params: { id: viewer.membershipId },
          body: { role: "OWNER" },
        })
      ).status,
    ).toBe(403);
  });

  it("the last owner cannot be demoted or removed", async () => {
    const mine = (await call(members.GET, { cookie: owner.cookie })).json.items.find(
      (m) => m.userId === owner.userId,
    );
    expect(
      (
        await call(member.PATCH, {
          method: "PATCH",
          cookie: owner.cookie,
          params: { id: mine.id },
          body: { role: "STAFF" },
        })
      ).status,
    ).toBe(400);
    expect(
      (await call(member.DELETE, { method: "DELETE", cookie: owner.cookie, params: { id: mine.id } })).status,
    ).toBe(400);
  });

  it("clients and unknown users cannot be added as staff", async () => {
    const c = await signUp();
    expect(
      (await call(members.POST, { method: "POST", cookie: owner.cookie, body: { email: c.email } })).status,
    ).toBe(400);
    expect(
      (
        await call(members.POST, {
          method: "POST",
          cookie: owner.cookie,
          body: { email: `ghost-${uniq()}@example.com` },
        })
      ).status,
    ).toBe(400);
  });

  it("removing a member drops their access immediately", async () => {
    expect(
      (
        await call(member.DELETE, {
          method: "DELETE",
          cookie: owner.cookie,
          params: { id: viewer.membershipId },
        })
      ).status,
    ).toBe(204);
    expect((await call(clients.GET, { cookie: viewer.cookie, ws: owner.workspaceId })).status).toBe(403);
  });
});
