import "server-only";
import { can } from "../policy";
import { listAppointments, listOwnAppointments } from "./appointments";
import { clientOptions } from "./clients";
import { listOwnConsultations, listWorkspaceConsultations } from "./consultations";
import { listDocuments } from "./documents";
import { listNotifications } from "./notifications";
import { listOwnWaiting, listSharedDocuments } from "./portal-documents";
import { listTasks, listVisibleTasks } from "./tasks";

/*
 * The copy a person may keep on their own device to read without a connection. Every list comes from the same
 * function as the page it belongs to, so it obeys the same permissions, and every field is named here, so a new
 * column never reaches a device by accident. Left out on purpose: file contents and links to them, messages,
 * notes, meeting links, free-text descriptions, tax numbers, fees, phone numbers and email addresses.
 */
const pick =
  (...keys) =>
  (row) =>
    Object.fromEntries(keys.map((k) => [k, row[k] ?? null]));

const DAY = 86400_000;
const notificationView = pick("id", "title", "body", "link", "readAt", "createdAt");
const notifications = async (actor) =>
  (await listNotifications(actor, {}, { limit: 30 })).items.map(notificationView);

const appointmentView = pick("id", "title", "startsAt", "endsAt", "mode", "location");
const consultationView = pick("id", "status", "startsAt", "mode", "service", "createdAt");

export async function clientSnapshot(actor) {
  const [requests, appointments, consultations, documents, tasks, notes] = await Promise.all([
    listOwnWaiting(actor, 50),
    listOwnAppointments(actor, { limit: 50 }),
    listOwnConsultations(actor, {}, { limit: 30 }),
    listSharedDocuments(actor, { limit: 50 }),
    listVisibleTasks(actor, { limit: 50 }),
    notifications(actor),
  ]);
  return {
    requests: requests.map((r) => ({
      ...pick("id", "title", "category", "dueAt", "state")(r),
      practice: r.workspace.name,
    })),
    appointments: appointments.items.map((a) => ({ ...appointmentView(a), with: a.workspace.name })),
    consultations: consultations.items.map((c) => ({
      ...consultationView(c),
      with: c.professional?.name ?? null,
    })),
    documents: documents.items.map((d) => ({
      ...pick("id", "name", "category", "reviewStatus", "updatedAt")(d),
      with: d.workspace.name,
    })),
    tasks: tasks.items.map((t) => ({ ...pick("id", "title", "status", "dueAt")(t), with: t.workspace.name })),
    notifications: notes,
  };
}

export async function practiceSnapshot(ctx) {
  const allowed = (permission, load) => (can(ctx.role, permission) ? load() : { items: [] });
  const [tasks, appointments, consultations, documents, clients, notes] = await Promise.all([
    allowed("tasks:read", () => listTasks(ctx, { state: "open" }, { limit: 200 })),
    allowed("appointments:read", () =>
      listAppointments(
        ctx,
        { status: "SCHEDULED", endsAfter: new Date(), to: new Date(Date.now() + 60 * DAY) },
        { limit: 100 },
      ),
    ),
    allowed("clients:read", () => listWorkspaceConsultations(ctx, {}, { limit: 30 })),
    allowed("documents:read", () => listDocuments(ctx, {}, { limit: 50 })),
    can(ctx.role, "clients:read") ? clientOptions(ctx) : [],
    notifications(ctx),
  ]);
  const names = Object.fromEntries(clients);
  return {
    workspaceId: ctx.workspaceId,
    can: { tasks: can(ctx.role, "tasks:write"), documents: can(ctx.role, "documents:write") },
    clients,
    tasks: tasks.items.map((t) => ({
      ...pick("id", "title", "status", "priority", "dueAt", "clientName", "assigneeName")(t),
      checklist: (t.checklist ?? []).map(({ title, done }) => ({ title, done })),
    })),
    appointments: appointments.items.map((a) => ({ ...appointmentView(a), with: a.clientName })),
    consultations: consultations.items.map((c) => ({ ...consultationView(c), with: c.clientUser.name })),
    documents: documents.items.map((d) => ({
      ...pick("id", "name", "category", "reviewStatus", "updatedAt")(d),
      with: d.clientRecordId ? (names[d.clientRecordId] ?? null) : "Practice files",
    })),
    notifications: notes,
  };
}
