import { beforeAll, describe, expect, it, vi } from "vitest";
import { call, makeAdmin, makeListedPro, signUp } from "./helpers";
import { db } from "@/server/db";
import { outbox } from "@/server/mail";
import { deliverDue } from "@/server/jobs/deliver";
import { appointmentReminders, dailyDigest } from "@/server/jobs/reminders";
import { addDays, dayStart } from "@/lib/calendar";
import { istDate } from "@/lib/dates";
import * as consultations from "@/app/api/consultations/route";
import * as consultation from "@/app/api/consultations/[id]/route";
import * as proConsultation from "@/app/api/workspace/consultations/[id]/route";
import * as availability from "@/app/api/professionals/me/availability/route";
import * as slots from "@/app/api/professionals/[slug]/slots/route";
import * as timeOff from "@/app/api/professionals/me/time-off/route";
import * as timeOffOne from "@/app/api/professionals/me/time-off/[id]/route";
import * as appointments from "@/app/api/appointments/route";
import * as appointment from "@/app/api/appointments/[id]/route";
import * as proposal from "@/app/api/appointments/[id]/proposal/route";
import * as ics from "@/app/api/appointments/[id]/calendar/route";
import * as ownAppointments from "@/app/api/portal/appointments/route";
import * as ownAppointment from "@/app/api/portal/appointments/[id]/route";
import * as ownSlots from "@/app/api/portal/appointments/[id]/slots/route";
import * as ownIcs from "@/app/api/portal/appointments/[id]/calendar/route";
import * as conversations from "@/app/api/conversations/route";
import * as messages from "@/app/api/conversations/[id]/messages/route";
import * as read from "@/app/api/conversations/[id]/read/route";
import * as ownConversations from "@/app/api/portal/conversations/route";
import * as ownMessages from "@/app/api/portal/conversations/[id]/messages/route";
import * as ownRead from "@/app/api/portal/conversations/[id]/read/route";
import * as notifications from "@/app/api/notifications/route";
import * as summary from "@/app/api/notifications/summary/route";
import * as settings from "@/app/api/notifications/settings/route";
import * as push from "@/app/api/push/route";
import * as pushStatus from "@/app/api/push/status/route";
import * as jobs from "@/app/api/jobs/run/route";
import * as password from "@/app/api/users/me/password/route";
import { PASSWORD } from "./helpers";

process.env.VAPID_PUBLIC_KEY = "B".repeat(87);
process.env.VAPID_PRIVATE_KEY = "k".repeat(43);
process.env.VAPID_SUBJECT = "mailto:test@example.com";
process.env.CRON_SECRET = "c".repeat(40);

const pushed = vi.hoisted(() => ({ sent: [], fail: null }));
vi.mock("web-push", () => ({
  sendNotification: async (sub, payload) => {
    if (pushed.fail) throw Object.assign(new Error("push"), { statusCode: pushed.fail });
    pushed.sent.push({ endpoint: sub.endpoint, ...JSON.parse(payload) });
  },
}));

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const HOUR = 3600_000;
const inbox = async (who) => (await call(notifications.GET, { cookie: who.cookie })).json.items;
const latest = async (who, type) => (await inbox(who)).find((n) => n.type === type);
const deliveriesOf = (notificationId) => db().notificationDelivery.findMany({ where: { notificationId } });
const drain = async () => {
  while (await deliverDue());
};
/** Make everything queued for these people due now (message emails wait five minutes on purpose). */
const hurry = (...people) =>
  db().notificationDelivery.updateMany({
    where: { status: "PENDING", notification: { userId: { in: people.map((p) => p.userId) } } },
    data: { nextAttemptAt: new Date(0) },
  });

run("appointments and communication", () => {
  let pro, rival, client, stranger, rec, day;
  const patch = (mod, who, id, body) =>
    call(mod.PATCH, { method: "PATCH", cookie: who.cookie, params: { id }, body });
  const post = (mod, who, body, params) =>
    call(mod.POST, { method: "POST", cookie: who.cookie, body, params });
  const book = async (hour, extra = {}) => {
    const startsAt = new Date(+dayStart(day) + hour * HOUR);
    const r = await post(appointments, pro, {
      title: `Review ${hour}`,
      clientRecordId: rec,
      startsAt,
      endsAt: new Date(+startsAt + HOUR),
      ...extra,
    });
    if (r.status !== 201) throw new Error(r.text);
    return r.json.appointment;
  };

  beforeAll(async () => {
    const admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Comm Pro" });
    rival = await makeListedPro(admin, { name: "Rival" });
    client = await signUp({ name: "Comm Client" });
    stranger = await signUp({ name: "Stranger" });
    day = addDays(istDate(new Date()), 10);
    await call(availability.PUT, {
      method: "PUT",
      cookie: pro.cookie,
      body: {
        consultationMinutes: 60,
        rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 600, endMin: 1080 })),
      },
    });
    // Other tests leave mail for their throwaway accounts behind; sending it here would only take time
    await db().notificationDelivery.updateMany({
      where: { status: "PENDING", notification: { user: { email: { endsWith: "@example.com" } } } },
      data: { status: "SKIPPED" },
    });
    await drain();
  }, 60_000);

  it("books, confirms and moves a consultation, and tells both sides", async () => {
    const open = (await call(slots.GET, { params: { slug: pro.slug }, query: { days: "20" } })).json.items;
    const [first, second] = [open[10].startsAt, open[12].startsAt];
    const made = await post(consultations, client, { professionalSlugs: [pro.slug], startsAt: first });
    expect(made.status).toBe(201);
    const id = (await db().consultationRequest.findFirst({ where: { clientUserId: client.userId } })).id;
    expect(await latest(pro, "consultation.requested")).toBeTruthy();
    expect((await patch(proConsultation, pro, id, { action: "ACCEPT" })).status).toBe(200);
    expect((await latest(client, "consultation.accept")).body).toContain("Booked for");
    const a = await db().appointment.findFirst({ where: { consultation: { id } } });
    rec = a.clientRecordId;

    await patch(proConsultation, pro, id, { action: "PROPOSE_TIME", startsAt: second });
    expect((await patch(consultation, client, id, { action: "ACCEPT_TIME" })).status).toBe(200);
    expect((await latest(client, "consultation.confirmed")).title).toContain("is confirmed");
    const moved = await db().appointment.findUnique({ where: { id: a.id } });
    expect(moved.startsAt.toISOString()).toBe(second);
    expect(+moved.timeSetAt).toBeGreaterThan(+a.timeSetAt);

    // The appointment routes for clients refuse consultations: those have their own agreement rules
    const direct = await patch(ownAppointment, client, a.id, { action: "CANCEL" });
    expect([direct.status, direct.json.error.code]).toEqual([409, "use_consultation"]);
    // Cancelling from the calendar passes the reason on to the client's consultation
    await patch(appointment, pro, a.id, { status: "CANCELLED", cancelReason: "In court that day" });
    const c = await db().consultationRequest.findUnique({ where: { id } });
    expect([c.status, c.responseNote]).toEqual(["CANCELLED", "In court that day"]);
    expect((await latest(client, "appointment.cancelled")).link).toBe("/client/consultations");
  });

  it("time off removes slots, keeps appointments, and is private to its owner", async () => {
    const free = async () =>
      (await call(slots.GET, { params: { slug: pro.slug }, query: { days: "20" } })).json.items.filter(
        (s) => istDate(s.startsAt) === day,
      ).length;
    expect(await free()).toBe(8);
    const a = await book(10);
    expect(await free()).toBe(7);
    const half = await post(timeOff, pro, { from: day, startTime: "14:00", note: "School event" });
    expect(half.json.appointments).toBe(0);
    expect(await free()).toBe(3);
    const whole = await post(timeOff, pro, { from: day });
    expect(whole.json.appointments).toBe(1);
    expect(await free()).toBe(0);
    expect((await db().appointment.findUnique({ where: { id: a.id } })).status).toBe("SCHEDULED");
    expect((await call(slots.GET, { params: { slug: pro.slug } })).text).not.toContain("School event");

    const one = { method: "DELETE", params: { id: whole.json.timeOff.id } };
    expect((await call(timeOffOne.DELETE, { ...one, cookie: rival.cookie })).status).toBe(404);
    expect((await call(timeOff.GET, { cookie: rival.cookie })).json.items).toHaveLength(0);
    expect((await call(timeOff.GET, { cookie: client.cookie })).status).toBe(404);
    for (const t of [half, whole])
      await call(timeOffOne.DELETE, { ...one, params: { id: t.json.timeOff.id }, cookie: pro.cookie });
    expect(await free()).toBe(7);
    await patch(appointment, pro, a.id, { status: "CANCELLED" });
  });

  it("moving an appointment keeps its length and tells the client", async () => {
    const a = await book(11, { endsAt: new Date(+dayStart(day) + 11.5 * HOUR) });
    const confirmed = await latest(client, "appointment.scheduled");
    expect(confirmed.body).toContain("Video");
    const to = new Date(+dayStart(day) + 12 * HOUR);
    const r = await patch(appointment, pro, a.id, { startsAt: to });
    expect(new Date(r.json.appointment.endsAt) - to).toBe(HOUR / 2);
    expect((await latest(client, "appointment.moved")).body).toContain("Before:");
    // Changing the internal notes is nobody else's business
    const before = (await inbox(client)).length;
    await patch(appointment, pro, a.id, { notes: "Client is late with papers" });
    expect((await inbox(client)).length).toBe(before);
    expect((await call(ownAppointments.GET, { cookie: client.cookie })).text).not.toContain(
      "late with papers",
    );
    await patch(appointment, pro, a.id, { status: "CANCELLED" });
  });

  it("the client asks for another time and the practice decides", async () => {
    const a = await book(10);
    const times = await call(ownSlots.GET, {
      cookie: client.cookie,
      params: { id: a.id },
      query: { days: "20" },
    });
    expect(times.json.published).toBe(true);
    const wanted = times.json.items.find((s) => istDate(s.startsAt) === day).startsAt;
    const ask = (startsAt, who = client) =>
      patch(ownAppointment, who, a.id, { action: "PROPOSE_TIME", startsAt, note: "Clash at work" });
    expect((await ask(wanted, stranger)).status).toBe(404);
    expect((await ask(new Date(+dayStart(day) + 3 * HOUR))).status).toBe(409); // not an open slot
    expect((await ask(wanted)).status).toBe(200);
    expect((await latest(pro, "appointment.time_suggested")).link).toBe(`/pro/appointments/${a.id}`);
    // Still booked at the old time until answered
    expect((await db().appointment.findUnique({ where: { id: a.id } })).startsAt.toISOString()).toBe(
      a.startsAt,
    );

    const answer = (who, accept) => post(proposal, who, { accept }, { id: a.id });
    expect((await answer(rival, true)).status).toBe(404);
    // Double click: only one of the two answers counts
    const both = await Promise.all([answer(pro, true), answer(pro, true)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const now = await db().appointment.findUnique({ where: { id: a.id } });
    expect([now.startsAt.toISOString(), now.proposedStartsAt]).toEqual([wanted, null]);

    const again = (
      await call(ownSlots.GET, { cookie: client.cookie, params: { id: a.id }, query: { days: "20" } })
    ).json.items.at(-1).startsAt;
    await ask(again);
    expect((await answer(pro, false)).status).toBe(200);
    expect((await latest(client, "appointment.time_declined")).body).toContain("Still booked for");

    expect((await patch(ownAppointment, client, a.id, { action: "CANCEL", note: "Not needed" })).status).toBe(
      200,
    );
    expect((await latest(pro, "appointment.cancelled")).body).toContain("Not needed");
    expect((await patch(ownAppointment, client, a.id, { action: "CANCEL" })).status).toBe(409);
    const past = await call(ownAppointments.GET, { cookie: client.cookie, query: { past: "1" } });
    expect(past.json.items.some((x) => x.id === a.id)).toBe(true);
  });

  it("gives calendar files only to the people involved", async () => {
    const a = await book(13);
    const get = (mod, who, more) => call(mod.GET, { cookie: who.cookie, params: { id: a.id }, ...more });
    const mine = await get(ics, pro, { query: { ws: pro.workspaceId } });
    expect(mine.headers.get("content-type")).toContain("text/calendar");
    expect(mine.text).toContain("SUMMARY:Review 13");
    expect((await get(ownIcs, client)).text).toContain("SUMMARY:Appointment with");
    expect((await get(ownIcs, stranger)).status).toBe(404);
    expect((await get(ics, rival)).status).toBe(404);
    expect((await get(ics, rival, { query: { ws: pro.workspaceId } })).status).toBe(403);
    await patch(appointment, pro, a.id, { status: "CANCELLED" });
  });

  it("reminds both sides once, and again after a move", async () => {
    const a = await book(15);
    await db().appointment.update({ where: { id: a.id }, data: { timeSetAt: new Date(0) } });
    const mine = async (who) =>
      (await inbox(who)).filter((n) => n.type === "reminder.appointment" && n.title.startsWith("Reminder"));
    const start = +new Date(a.startsAt);
    // Two servers at the same moment
    const soon = new Date(start - 50 * 60_000);
    await Promise.all([appointmentReminders(soon), appointmentReminders(soon)]);
    await appointmentReminders(new Date(start - 45 * 60_000));
    expect([(await mine(pro)).length, (await mine(client)).length]).toEqual([1, 1]);
    expect((await mine(client))[0].link).toBe("/client/appointments");

    await patch(appointment, pro, a.id, { startsAt: new Date(start + HOUR) });
    await db().appointment.update({ where: { id: a.id }, data: { timeSetAt: new Date(0) } });
    // The client only wants to hear 15 minutes before
    const saved = await call(settings.PUT, {
      method: "PUT",
      cookie: client.cookie,
      body: { emailOff: [], pushOff: [], reminderMinutes: [15] },
    });
    expect(saved.json.reminderMinutes).toEqual([15]);
    await appointmentReminders(new Date(start + HOUR - 50 * 60_000));
    expect([(await mine(pro)).length, (await mine(client)).length]).toEqual([2, 1]);
    await patch(appointment, pro, a.id, { status: "CANCELLED" });
    await appointmentReminders(new Date(start + HOUR - 14 * 60_000));
    expect((await mine(client)).length).toBe(1); // cancelled
  });

  it("sends one daily summary of work and documents that are due", async () => {
    const today = istDate(new Date());
    const morning = new Date(+dayStart(addDays(today, 1)) + 9.5 * HOUR);
    const dueAt = new Date(+dayStart(addDays(today, 2)) - 1000);
    const base = { workspaceId: pro.workspaceId, createdById: pro.userId, dueAt };
    await db().task.createMany({
      data: [
        { ...base, title: "File GSTR-3B", assigneeId: pro.userId },
        { ...base, title: "Nobody's job" },
        { ...base, title: "Already done", assigneeId: pro.userId, status: "DONE", completedAt: new Date() },
      ],
    });
    await db().documentRequest.create({ data: { ...base, clientRecordId: rec, title: "Form 16" } });
    expect(await dailyDigest(new Date(+dayStart(addDays(today, 1)) + 8 * HOUR))).toBe(0); // too early
    await dailyDigest(morning);
    await dailyDigest(new Date(+morning + HOUR));
    const tasks = (await inbox(pro)).filter((n) => n.type === "reminder.tasks");
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe("Tasks: 2 due today");
    expect(tasks[0].body).toContain("File GSTR-3B");
    const docs = (await inbox(client)).filter((n) => n.type === "reminder.documents");
    expect(docs.map((d) => d.title)).toEqual(["Document needed: 1 due today"]);
  });

  it("messages: unread counts, reading, and one notification for several messages", async () => {
    const started = await post(conversations, pro, { clientRecordId: rec, subject: "ITR", body: "One" });
    const id = started.json.conversation.id;
    await post(messages, pro, { body: "Two" }, { id });
    const three = (await post(messages, pro, { body: "Three" }, { id })).json.message;
    const mine = async () =>
      (await call(ownConversations.GET, { cookie: client.cookie })).json.items.find((c) => c.id === id);
    const theirs = async () =>
      (await call(conversations.GET, { cookie: pro.cookie })).json.items.find((c) => c.id === id);
    expect([(await mine()).unread, (await theirs()).unread]).toEqual([3, 0]);
    const told = (await inbox(client)).filter((n) => n.link === `/client/messages?c=${id}`);
    expect(told).toHaveLength(1);
    expect(JSON.stringify(told)).not.toContain("Three"); // the text stays inside the app
    const emails = (await deliveriesOf(told[0].id)).filter((d) => d.channel === "EMAIL");
    expect(emails).toHaveLength(1);
    expect(+emails[0].nextAttemptAt).toBeGreaterThan(Date.now() + 60_000);

    // Newest page first, earlier ones on request
    const page = await call(ownMessages.GET, {
      cookie: client.cookie,
      params: { id },
      query: { limit: "2" },
    });
    expect(page.json.items.map((m) => m.body)).toEqual(["Two", "Three"]);
    const older = await call(ownMessages.GET, {
      cookie: client.cookie,
      params: { id },
      query: { limit: "2", cursor: page.json.nextCursor },
    });
    expect(older.json.items.map((m) => m.body)).toEqual(["One"]);

    const seen = (who, mod) => post(mod, who, { messageId: three.id }, { id });
    expect((await seen(stranger, ownRead)).status).toBe(404);
    expect((await seen(rival, read)).status).toBe(404);
    expect((await seen(client, ownRead)).status).toBe(200);
    expect((await mine()).unread).toBe(0);
    expect((await inbox(client)).find((n) => n.id === told[0].id).readAt).toBeTruthy();
    // Read in the app within five minutes: no email
    outbox.length = 0;
    await hurry(client);
    await drain();
    expect(outbox.some((m) => m.to === client.email && m.subject.startsWith("New message"))).toBe(false);
    expect((await deliveriesOf(told[0].id))[0]).toMatchObject({
      status: "SKIPPED",
      lastError: "already read",
    });

    await post(ownMessages, client, { body: "Thanks" }, { id });
    expect((await theirs()).unread).toBe(1);
    expect((await latest(pro, "message.received")).title).toBe("New message from Comm Client");
  });

  it("refuses messages to clients without an account", async () => {
    const offline = await db().clientRecord.create({
      data: { workspaceId: pro.workspaceId, displayName: "Paper Only" },
    });
    const r = await post(conversations, pro, { clientRecordId: offline.id, body: "Hello" });
    expect([r.status, r.json.error.code]).toEqual([409, "no_account"]);
  });

  describe("delivery", () => {
    const sub = (n) => ({
      endpoint: `https://fcm.googleapis.com/fcm/send/${n}-${pro.userId}`,
      keys: { p256dh: "p".repeat(80), auth: "a".repeat(20) },
    });
    const subscribe = (who, s) => call(push.PUT, { method: "PUT", cookie: who.cookie, body: s });
    const status = async (who, s) => (await post(pushStatus, who, { endpoint: s.endpoint })).json.mine;

    it("emails and pushes what each person asked for", async () => {
      expect((await subscribe(client, sub("phone"))).status).toBe(200);
      outbox.length = 0;
      pushed.sent.length = 0;
      const a = await book(16, { title: "Audit <b>kick-off</b>" });
      await hurry(client);
      await Promise.all([deliverDue(), deliverDue()]); // two servers: each delivery goes out once
      const mail = outbox.filter(
        (m) => m.to === client.email && m.subject.startsWith("Appointment confirmed"),
      );
      expect(mail).toHaveLength(1);
      expect(mail[0].text).toContain("/client/appointments");
      expect(pushed.sent.filter((p) => p.title.includes("kick-off"))).toHaveLength(1);

      const off = { emailOff: ["bookings"], pushOff: ["bookings"], reminderMinutes: [] };
      await call(settings.PUT, { method: "PUT", cookie: client.cookie, body: off });
      await patch(appointment, pro, a.id, { status: "CANCELLED" });
      expect(await deliveriesOf((await latest(client, "appointment.cancelled")).id)).toHaveLength(0);
      const bad = { ...off, emailOff: ["security"] };
      expect((await call(settings.PUT, { method: "PUT", cookie: client.cookie, body: bad })).status).toBe(
        400,
      );
      await call(settings.PUT, {
        method: "PUT",
        cookie: client.cookie,
        body: { emailOff: [], pushOff: [], reminderMinutes: [60] },
      });
    });

    it("retries a failing push later, and forgets devices that withdrew", async () => {
      const a = await book(17);
      const n = await latest(client, "appointment.scheduled");
      const pushRow = async () => (await deliveriesOf(n.id)).find((d) => d.channel === "PUSH");
      pushed.fail = 503;
      await hurry(client);
      await drain();
      const failed = await pushRow();
      expect([failed.status, failed.attempts]).toEqual(["PENDING", 1]);
      expect(+failed.nextAttemptAt).toBeGreaterThan(Date.now());
      pushed.fail = 410;
      await hurry(client);
      await drain();
      expect(await pushRow()).toBeUndefined();
      expect(await status(client, sub("phone"))).toBe(false);
      pushed.fail = null;
      await patch(appointment, pro, a.id, { status: "CANCELLED" });
    });

    it("a shared computer never shows the previous person's notifications", async () => {
      const shared = sub("shared");
      await subscribe(client, shared);
      const a = await book(14); // queued for the client on this computer
      await subscribe(pro, shared);
      expect([await status(client, shared), await status(pro, shared)]).toEqual([false, true]);
      pushed.sent.length = 0;
      await hurry(client);
      await drain();
      expect(pushed.sent.some((p) => p.endpoint === shared.endpoint)).toBe(false);
      // Nobody can remove someone else's device
      await call(push.DELETE, {
        method: "DELETE",
        cookie: client.cookie,
        body: { endpoint: shared.endpoint },
      });
      expect(await status(pro, shared)).toBe(true);
      await patch(appointment, pro, a.id, { status: "CANCELLED" });

      const evil = { ...shared, endpoint: "https://169.254.169.254/latest/meta-data" };
      expect((await subscribe(pro, evil)).status).toBe(400);
      // A new password signs every device out of push too
      await post(password, pro, { currentPassword: PASSWORD, newPassword: `${PASSWORD}-2` });
      expect(await status(pro, shared)).toBe(false);
    });

    it("the scheduler endpoint needs its secret", async () => {
      const go = (authorization) =>
        call(jobs.POST, { method: "POST", headers: authorization ? { authorization } : {} });
      expect((await go()).status).toBe(401);
      expect((await go("Bearer wrong")).status).toBe(401);
      expect((await go(`Bearer ${process.env.CRON_SECRET}`)).status).toBe(200);
    });
  });

  it("automatic checks do not keep an unattended session alive", async () => {
    const who = await signUp();
    const old = new Date(Date.now() - 7 * HOUR);
    const age = async () =>
      Date.now() - +(await db().session.findFirst({ where: { userId: who.userId } })).lastUsedAt;
    await db().session.updateMany({ where: { userId: who.userId }, data: { lastUsedAt: old } });
    const r = await call(summary.GET, { cookie: who.cookie, headers: { "x-background": "1" } });
    expect(r.json).toEqual({ unreadCount: 0, items: [] });
    expect(await age()).toBeGreaterThan(6 * HOUR);
    await call(summary.GET, { cookie: who.cookie });
    expect(await age()).toBeLessThan(HOUR);
  });
});
