import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, makeListedPro, signUp, uniq } from "./helpers";
import * as clients from "@/app/api/clients/route";
import * as tasks from "@/app/api/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as fromTemplate from "@/app/api/tasks/from-template/route";
import * as templates from "@/app/api/task-templates/route";
import * as appointments from "@/app/api/appointments/route";
import * as appointment from "@/app/api/appointments/[id]/route";
import * as consultations from "@/app/api/consultations/route";
import * as consultation from "@/app/api/consultations/[id]/route";
import * as wsConsultation from "@/app/api/workspace/consultations/[id]/route";
import * as conversations from "@/app/api/conversations/route";
import * as messages from "@/app/api/conversations/[id]/messages/route";
import * as portalConversations from "@/app/api/portal/conversations/route";
import * as portalMessages from "@/app/api/portal/conversations/[id]/messages/route";
import * as portalTasks from "@/app/api/portal/tasks/route";
import * as portalAppointments from "@/app/api/portal/appointments/route";
import * as notifications from "@/app/api/notifications/route";
import * as notification from "@/app/api/notifications/[id]/route";
import * as readAll from "@/app/api/notifications/read-all/route";
import { financialYears } from "@/lib/financial-year";
import * as itr from "@/app/api/itr-enquiries/route";
import * as adminItr from "@/app/api/admin/itr-enquiries/route";
import * as adminItrOne from "@/app/api/admin/itr-enquiries/[id]/route";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);

run("tasks, appointments, messaging, notifications, ITR", () => {
  let admin, pro, client, rec, other;

  beforeAll(async () => {
    admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Work Pro" });
    client = await signUp({ name: "Work Client" });
    other = await signUp();
    const made = await call(consultations.POST, {
      method: "POST",
      cookie: client.cookie,
      body: { professionalSlugs: [pro.slug], message: "Hi" },
    });
    rec = (
      await call(wsConsultation.PATCH, {
        method: "PATCH",
        cookie: pro.cookie,
        params: { id: made.json.items[0].id },
        body: { action: "ACCEPT" },
      })
    ).json.consultation.clientRecordId;
  });

  it("tasks: create, filter, complete (sets completedAt), delete", async () => {
    const t = (
      await call(tasks.POST, {
        method: "POST",
        cookie: pro.cookie,
        body: { title: "File GSTR-3B", clientRecordId: rec, priority: "HIGH", dueAt: "2031-02-01T00:00:00Z" },
      })
    ).json.task;
    expect(t.status).toBe("TODO");
    expect(
      (
        await call(tasks.GET, { cookie: pro.cookie, query: { status: "TODO", assignee: "me" } })
      ).json.items.some((x) => x.id === t.id),
    ).toBe(false); // unassigned
    const done = await call(task.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: t.id },
      body: { status: "DONE" },
    });
    expect(done.json.task.completedAt).toBeTruthy();
    const reopened = await call(task.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: t.id },
      body: { status: "TODO" },
    });
    expect(reopened.json.task.completedAt).toBeNull();
    expect(
      (await call(task.DELETE, { method: "DELETE", cookie: pro.cookie, params: { id: t.id } })).status,
    ).toBe(204);
  });

  it("tasks can only be assigned to workspace members", async () => {
    const res = await call(tasks.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { title: "Bad assignee", assigneeId: other.userId },
    });
    expect(res.status).toBe(400);
  });

  it("clients see only tasks flagged visible", async () => {
    await call(tasks.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { title: "Internal only", clientRecordId: rec },
    });
    await call(tasks.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { title: "Shared with client", clientRecordId: rec, clientVisible: true },
    });
    const titles = (await call(portalTasks.GET, { cookie: client.cookie })).json.items.map((t) => t.title);
    expect(titles).toContain("Shared with client");
    expect(titles).not.toContain("Internal only");
    expect((await call(portalTasks.GET, { cookie: other.cookie })).json.items).toHaveLength(0);
  });

  it("task templates generate dated tasks for a client", async () => {
    const tpl = await call(templates.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: {
        name: `Monthly GST ${uniq()}`,
        items: [
          { title: "Collect data", offsetDays: 0 },
          { title: "File return", offsetDays: 18, priority: "HIGH" },
        ],
      },
    });
    expect(tpl.status).toBe(201);
    const res = await call(fromTemplate.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { templateId: tpl.json.template.id, clientRecordId: rec, startDate: "2031-03-01T00:00:00Z" },
    });
    expect(res.json.created).toBe(2);
    const list = (
      await call(tasks.GET, { cookie: pro.cookie, query: { clientRecordId: rec } })
    ).json.items.filter((t) => t.templateId === tpl.json.template.id);
    expect(list.map((t) => t.dueAt.slice(0, 10)).sort()).toEqual(["2031-03-01", "2031-03-19"]);
  });

  it("appointments: validates times, blocks double-booking, notifies the client", async () => {
    const body = {
      title: "GST review",
      clientRecordId: rec,
      startsAt: "2031-04-01T10:00:00Z",
      endsAt: "2031-04-01T11:00:00Z",
    };
    const a = await call(appointments.POST, { method: "POST", cookie: pro.cookie, body });
    expect(a.status).toBe(201);
    expect(
      (
        await call(appointments.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { ...body, endsAt: "2031-04-01T09:00:00Z" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(appointments.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { ...body, endsAt: "2031-04-01T20:00:00Z" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(appointments.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { ...body, startsAt: "2031-04-01T10:30:00Z", endsAt: "2031-04-01T11:30:00Z" },
        })
      ).status,
    ).toBe(409);
    const back = await call(appointments.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { ...body, startsAt: "2031-04-01T11:00:00Z", endsAt: "2031-04-01T12:00:00Z" },
    });
    expect(back.status).toBe(201); // back-to-back is fine
    expect(
      (await call(portalAppointments.GET, { cookie: client.cookie })).json.items.length,
    ).toBeGreaterThanOrEqual(2);
    expect((await call(portalAppointments.GET, { cookie: other.cookie })).json.items).toHaveLength(0);
    // cancel frees the slot
    await call(appointment.PATCH, {
      method: "PATCH",
      cookie: pro.cookie,
      params: { id: a.json.appointment.id },
      body: { status: "CANCELLED" },
    });
    expect(
      (
        await call(appointments.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { ...body, startsAt: "2031-04-01T10:15:00Z", endsAt: "2031-04-01T10:45:00Z" },
        })
      ).status,
    ).toBe(201);
    expect(
      (await call(notifications.GET, { cookie: client.cookie })).json.items.some(
        (n) => n.type === "appointment.cancelled",
      ),
    ).toBe(true);
  });

  it("appointment links must be https", async () => {
    const res = await call(appointments.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: {
        title: "Bad link",
        startsAt: "2031-05-01T10:00:00Z",
        endsAt: "2031-05-01T11:00:00Z",
        meetingLink: "javascript:alert(1)",
      },
    });
    expect(res.status).toBe(400);
  });

  it("messaging works both ways and stays private to the two parties", async () => {
    const start = await call(conversations.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { clientRecordId: rec, subject: "Documents", body: "Please share your bank statement" },
    });
    expect(start.status).toBe(201);
    const id = start.json.conversation.id;
    expect(
      (await call(portalConversations.GET, { cookie: client.cookie })).json.items.some((c) => c.id === id),
    ).toBe(true);
    const reply = await call(portalMessages.POST, {
      method: "POST",
      cookie: client.cookie,
      params: { id },
      body: { body: "Uploaded just now" },
    });
    expect(reply.status).toBe(201);
    const thread = await call(messages.GET, { cookie: pro.cookie, params: { id } });
    expect(thread.json.items.map((m) => m.body)).toEqual([
      "Please share your bank statement",
      "Uploaded just now",
    ]);
    expect((await call(portalMessages.GET, { cookie: other.cookie, params: { id } })).status).toBe(404);
    expect(
      (
        await call(portalMessages.POST, {
          method: "POST",
          cookie: other.cookie,
          params: { id },
          body: { body: "intruder" },
        })
      ).status,
    ).toBe(404);
    expect((await call(portalConversations.GET, { cookie: other.cookie })).json.items).toHaveLength(0);
    expect(
      (
        await call(messages.POST, {
          method: "POST",
          cookie: pro.cookie,
          params: { id },
          body: { body: "   " },
        })
      ).status,
    ).toBe(400);
  });

  it("notifications are per user and can be marked read", async () => {
    const mine = (await call(notifications.GET, { cookie: client.cookie })).json;
    expect(mine.unreadCount).toBeGreaterThan(0);
    const first = mine.items[0];
    expect(
      (await call(notification.PATCH, { method: "PATCH", cookie: other.cookie, params: { id: first.id } }))
        .status,
    ).toBe(404);
    expect(
      (await call(notification.PATCH, { method: "PATCH", cookie: client.cookie, params: { id: first.id } }))
        .status,
    ).toBe(200);
    expect((await call(readAll.POST, { method: "POST", cookie: client.cookie })).status).toBe(200);
    expect(
      (await call(notifications.GET, { cookie: client.cookie, query: { unread: "1" } })).json.items,
    ).toHaveLength(0);
  });

  it("consultation requests: validation, cancellation, and clients-only", async () => {
    const c = await signUp();
    expect(
      (
        await call(consultations.POST, {
          method: "POST",
          cookie: c.cookie,
          body: { professionalSlugs: ["does-not-exist"] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(consultations.POST, {
          method: "POST",
          cookie: c.cookie,
          body: { professionalSlugs: ["a", "b", "c", "d"] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(consultations.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { professionalSlugs: [pro.slug] },
        })
      ).status,
    ).toBe(403); // professionals cannot request
    const made = await call(consultations.POST, {
      method: "POST",
      cookie: c.cookie,
      body: { professionalSlugs: [pro.slug] },
    });
    const id = made.json.items[0].id;
    expect(
      (
        await call(consultation.PATCH, {
          method: "PATCH",
          cookie: other.cookie,
          params: { id },
          body: { action: "CANCEL" },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(consultation.PATCH, {
          method: "PATCH",
          cookie: c.cookie,
          params: { id },
          body: { action: "CANCEL" },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(wsConsultation.PATCH, {
          method: "PATCH",
          cookie: pro.cookie,
          params: { id },
          body: { action: "ACCEPT" },
        })
      ).status,
    ).toBe(409);
  });

  it("ITR enquiry: public form routes to the chosen professional or to the admin pool", async () => {
    const base = {
      name: "Ravi",
      email: "ravi@example.com",
      financialYear: financialYears()[1],
      consent: true,
      incomeSources: ["SALARY"],
    };
    const direct = await call(itr.POST, { method: "POST", body: { ...base, professionalSlug: pro.slug } });
    expect(direct.status).toBe(201);
    expect(
      (await call(itr.GET, { cookie: pro.cookie })).json.items.some((e) => e.id === direct.json.id),
    ).toBe(true);
    const pool = await call(itr.POST, { method: "POST", body: base });
    expect((await call(itr.GET, { cookie: pro.cookie })).json.items.some((e) => e.id === pool.json.id)).toBe(
      false,
    );
    // The pool is oldest first and the dev database keeps rows from earlier runs, so read every page
    let found = false;
    for (let cursor; !found;) {
      const { json } = await call(adminItr.GET, {
        cookie: admin.cookie,
        query: { limit: "100", ...(cursor && { cursor }) },
      });
      found = json.items.some((e) => e.id === pool.json.id);
      cursor = json.nextCursor;
      if (!cursor) break;
    }
    expect(found).toBe(true);
    expect(
      (
        await call(adminItrOne.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: pool.json.id },
          body: { workspaceId: pro.workspaceId },
        })
      ).status,
    ).toBe(200);
    expect((await call(itr.GET, { cookie: pro.cookie })).json.items.some((e) => e.id === pool.json.id)).toBe(
      true,
    );
    expect(
      (await call(itr.POST, { method: "POST", body: { ...base, financialYear: "next year" } })).status,
    ).toBe(400);
  });

  it("ITR form is rate limited per IP", async () => {
    const base = {
      name: "Spam",
      email: "spam@example.com",
      financialYear: financialYears()[1],
      consent: true,
      incomeSources: ["OTHER"],
    };
    const ip = `198.51.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`; // fresh bucket every run
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await call(itr.POST, { method: "POST", ip, body: base })).status);
    expect(codes.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(codes[6]).toBe(429);
  });

  it("lists paginate with a stable cursor", async () => {
    for (let i = 0; i < 3; i++)
      await call(clients.POST, {
        method: "POST",
        cookie: pro.cookie,
        body: { displayName: `Page Client ${i}` },
      });
    const p1 = await call(clients.GET, { cookie: pro.cookie, query: { limit: "2" } });
    expect(p1.json.items).toHaveLength(2);
    expect(p1.json.nextCursor).toBeTruthy();
    const p2 = await call(clients.GET, {
      cookie: pro.cookie,
      query: { limit: "2", cursor: p1.json.nextCursor },
    });
    const ids = new Set([...p1.json.items, ...p2.json.items].map((c) => c.id));
    expect(ids.size).toBe(p1.json.items.length + p2.json.items.length); // no overlap
  });
});
