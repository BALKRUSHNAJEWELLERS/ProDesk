import "server-only";
import { db } from "../db";
import { awaitingClient } from "../modules/common";
import { notify } from "../modules/notifications";
import { DEFAULT_REMINDERS, dueReminder, REMINDER_CHOICES } from "@/lib/notifications";
import { addDays, dayStart } from "@/lib/calendar";
import { istDate } from "@/lib/dates";
import { fmtDateTime, MODES } from "@/lib/format";

const MAX_LEAD_MS = Math.max(...REMINDER_CHOICES.map(([m]) => m)) * 60_000;
const PAGE = 500;

/** Create only the notifications whose key does not exist yet. */
async function createNew(items) {
  if (!items.length) return 0;
  const known = new Set(
    (
      await db().notification.findMany({
        where: { dedupeKey: { in: items.map((i) => i.dedupeKey) } },
        select: { dedupeKey: true },
      })
    ).map((n) => n.dedupeKey),
  );
  let made = 0;
  for (const { userId, ...message } of items)
    if (!known.has(message.dedupeKey) && (await notify(userId, message))) made++;
  return made;
}

/** Remind the professional and the client of upcoming appointments, each at the times they chose. */
export async function appointmentReminders(now = new Date()) {
  let made = 0;
  for (let cursor; ;) {
    const rows = await db().appointment.findMany({
      where: { status: "SCHEDULED", startsAt: { gt: now, lte: new Date(+now + MAX_LEAD_MS) } },
      select: {
        id: true,
        title: true,
        startsAt: true,
        timeSetAt: true,
        mode: true,
        location: true,
        assigneeId: true,
        clientRecord: { select: { clientUserId: true } },
        workspace: { select: { name: true, memberships: { select: { userId: true } } } },
        consultation: { select: { id: true } },
      },
      orderBy: { id: "asc" },
      take: PAGE,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    const people = [...new Set(rows.flatMap((a) => [a.assigneeId, a.clientRecord?.clientUserId]))];
    const settings = new Map(
      (
        await db().notificationSetting.findMany({
          where: { userId: { in: people.filter(Boolean) } },
          select: { userId: true, reminderMinutes: true },
        })
      ).map((s) => [s.userId, s.reminderMinutes]),
    );
    const due = [];
    const add = (a, userId, message) => {
      const lead = dueReminder({ ...a, leads: settings.get(userId) ?? DEFAULT_REMINDERS }, now);
      if (!lead) return;
      due.push({
        userId,
        type: "reminder.appointment",
        body: [fmtDateTime(a.startsAt), MODES[a.mode], a.location].filter(Boolean).join(" · "),
        // The time is part of the key: a moved appointment gets fresh reminders
        dedupeKey: `appointment:${a.id}:${+a.startsAt}:${userId}:${lead}`,
        expiresAt: a.startsAt,
        ...message,
      });
    };
    for (const a of rows) {
      // Someone who left the practice must not hear about its clients
      if (a.workspace.memberships.some((m) => m.userId === a.assigneeId))
        add(a, a.assigneeId, { title: `Reminder: ${a.title}`, link: `/pro/appointments/${a.id}` });
      if (a.clientRecord?.clientUserId)
        add(a, a.clientRecord.clientUserId, {
          title: `Reminder: appointment with ${a.workspace.name}`,
          link: a.consultation ? "/client/consultations" : "/client/appointments",
        });
    }
    made += await createNew(due);
    if (rows.length < PAGE) return made;
    cursor = rows.at(-1).id;
  }
}

const FROM_HOUR = 9;
const UNTIL_HOUR = 20;
const GROUPS = [
  ["today", "due today"],
  ["tomorrow", "due tomorrow"],
  ["overdue", "overdue since yesterday"],
];

/** "2 tasks due today, 1 due tomorrow" plus the names, as one message instead of one per item. */
function summarise(one, many, groups) {
  const shown = GROUPS.filter(([k]) => groups[k].length);
  const count = shown.reduce((n, [k]) => n + groups[k].length, 0);
  const parts = shown.map(([k, label]) => `${groups[k].length} ${label}`);
  const names = (list) =>
    list.slice(0, 5).join(", ") + (list.length > 5 ? ` and ${list.length - 5} more` : "");
  return {
    title: `${count === 1 ? one : many}: ${parts.join(", ")}`,
    body: shown
      .map(([k, label]) => `${label[0].toUpperCase()}${label.slice(1)}: ${names(groups[k])}`)
      .join("\n"),
  };
}

/**
 * Once a day from 9 am India time: tasks for the person who has to do them (or the practice's owners when nobody
 * is assigned), and requested documents for the client. Things added later that day are left out, because the
 * person has only just dealt with them.
 */
export async function dailyDigest(now = new Date()) {
  const today = istDate(now);
  const start = dayStart(today);
  const opensAt = new Date(+start + FROM_HOUR * 3600_000);
  if (now < opensAt || now >= new Date(+start + UNTIL_HOUR * 3600_000)) return 0;
  const tomorrow = dayStart(addDays(today, 1));
  const window = {
    dueAt: { gte: dayStart(addDays(today, -1)), lt: dayStart(addDays(today, 2)) },
    createdAt: { lt: opensAt },
  };
  const when = (d) => (d < start ? "overdue" : d < tomorrow ? "today" : "tomorrow");
  const [tasks, documents] = await Promise.all([
    db().task.findMany({
      where: {
        ...window,
        status: { not: "DONE" },
        OR: [{ clientRecordId: null }, { clientRecord: { status: "ACTIVE" } }],
      },
      select: {
        title: true,
        dueAt: true,
        assigneeId: true,
        workspace: { select: { memberships: { where: { role: "OWNER" }, select: { userId: true } } } },
      },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    }),
    db().documentRequest.findMany({
      where: {
        ...window,
        ...awaitingClient,
        clientRecord: { status: "ACTIVE", clientUserId: { not: null } },
      },
      select: { title: true, dueAt: true, clientRecord: { select: { clientUserId: true } } },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const collect = (rows, usersOf) => {
    const people = new Map();
    for (const r of rows)
      for (const id of usersOf(r)) {
        if (!people.has(id)) people.set(id, { today: [], tomorrow: [], overdue: [] });
        people.get(id)[when(r.dueAt)].push(r.title);
      }
    return people;
  };
  const byTask = collect(tasks, (t) =>
    t.assigneeId ? [t.assigneeId] : t.workspace.memberships.map((m) => m.userId),
  );
  const byDocument = collect(documents, (d) => [d.clientRecord.clientUserId]);
  const messages = [
    ...[...byTask].map(([userId, g]) => ({
      userId,
      type: "reminder.tasks",
      link: "/pro/tasks",
      dedupeKey: `tasks:${userId}:${today}`,
      ...summarise("Task", "Tasks", g),
    })),
    ...[...byDocument].map(([userId, g]) => ({
      userId,
      type: "reminder.documents",
      link: "/client/document-requests",
      dedupeKey: `documents:${userId}:${today}`,
      ...summarise("Document needed", "Documents needed", g),
    })),
  ];
  let made = 0;
  for (let i = 0; i < messages.length; i += PAGE) made += await createNew(messages.slice(i, i + PAGE));
  return made;
}
