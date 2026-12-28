import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { AppError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { PROFESSION_IDS } from "@/config/site";
import { enquiryScope, ensureClientRecord, notify, notifyWorkspace } from "./common";
import { INFORMATIONAL, LISTED } from "./professionals";

/*
 * A client describes a requirement; verified professionals of that profession accept it with their terms
 * (an "offer"); the client chooses one. Choosing creates the client record and a task in that workspace.
 *   OPEN --> IN_PROGRESS (chosen) --> COMPLETED;  OPEN | IN_PROGRESS --> CANCELLED (client)
 * Professionals never see who the client is until they are chosen.
 */
export const MAX_OFFERS = 10;
const MAX_OPEN = 10;
const money = z.number().int().max(100_000_000);

export const requestCreate = z.object({
  title: z.string().trim().min(5, "Give a short title").max(120),
  description: z.string().trim().min(20, "Describe what you need in a sentence or two").max(4000),
  profession: z.enum(PROFESSION_IDS).refine((p) => !INFORMATIONAL.has(p), {
    message: "Advocates and lawyers cannot be invited to respond here. Contact them from their profile.",
  }),
  serviceSlug: z.string().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  budgetMax: money.min(1).optional(),
  neededBy: z.coerce.date().optional(),
});
export const requestAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("CHOOSE"), offerId: z.uuid() }),
  z.object({ action: z.literal("CANCEL") }),
  z.object({ action: z.literal("COMPLETE") }),
]);
export const offerInput = z.object({
  message: z.string().trim().min(10, "Say how you can help").max(2000),
  fee: money.min(0).nullable().optional(),
});
export const workspaceRequestAction = z.object({ action: z.literal("COMPLETE") });

const conflict = (message, code = "invalid_state") => new AppError(message, { status: 409, code });
const lockRequest = (tx, id) => tx.$queryRaw`SELECT id FROM service_requests WHERE id = ${id} FOR UPDATE`;
const log = (actor, action, id, workspaceId) =>
  audit({
    action: `service_request.${action}`,
    actorId: actor.user.id,
    workspaceId,
    resource: `service_request:${id}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

// ----- client side -----

export async function createRequest(actor, input) {
  if (actor.user.role !== "CLIENT")
    throw new ForbiddenError("Only client accounts can post service requests");
  await rateLimit(`service-request:user:${actor.user.id}`, { limit: 10, windowSeconds: 86400 });
  if (input.neededBy && input.neededBy <= new Date())
    throw new ValidationError([{ path: "neededBy", message: "Choose a future date" }]);
  const { serviceSlug, ...data } = input;
  let serviceId;
  if (serviceSlug) {
    serviceId = (await db().service.findFirst({ where: { slug: serviceSlug, isActive: true } }))?.id;
    if (!serviceId) throw new ValidationError([{ path: "serviceSlug", message: "Unknown service" }]);
  }
  const open = await db().serviceRequest.count({ where: { clientUserId: actor.user.id, status: "OPEN" } });
  if (open >= MAX_OPEN)
    throw conflict(`You can have up to ${MAX_OPEN} open requests. Close one first.`, "too_many_open");
  const r = await db().serviceRequest.create({ data: { ...data, serviceId, clientUserId: actor.user.id } });
  const pros = await db().professionalProfile.findMany({
    where: { ...LISTED, profession: r.profession, acceptingClients: true },
    select: { userId: true },
    take: 100,
  });
  // In the app only: emailing up to 100 professionals about every posted requirement would be spam
  if (pros.length)
    await db().notification.createMany({
      data: pros.map((p) => ({
        userId: p.userId,
        type: "service_request.posted",
        title: "New service request",
        body: r.title,
        link: "/pro/service-requests",
      })),
    });
  await log(actor, "create", r.id);
  return r;
}

const OFFER_FOR_CLIENT = {
  where: { status: { not: "WITHDRAWN" } },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: {
    id: true,
    message: true,
    fee: true,
    status: true,
    createdAt: true,
    workspace: {
      select: {
        professionalProfile: {
          select: {
            slug: true,
            profession: true,
            city: true,
            experienceYears: true,
            user: { select: { name: true } },
          },
        },
      },
    },
  },
};
const clientView = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description,
  profession: r.profession,
  service: r.service?.name ?? null,
  city: r.city,
  budgetMax: r.budgetMax,
  neededBy: r.neededBy,
  status: r.status,
  createdAt: r.createdAt,
  closedAt: r.closedAt,
  offers: r.offers.map(({ workspace, ...o }) => {
    const p = workspace.professionalProfile;
    return {
      ...o,
      professional: p && {
        slug: p.slug,
        name: p.user.name,
        profession: p.profession,
        city: p.city,
        experienceYears: p.experienceYears,
      },
    };
  }),
});

export async function listOwnRequests(actor, page) {
  const rows = await db().serviceRequest.findMany({
    where: { clientUserId: actor.user.id },
    include: { service: { select: { name: true } }, offers: OFFER_FOR_CLIENT },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map(clientView) };
}

async function choose(tx, r, offerId, clientUser) {
  if (r.status !== "OPEN") throw conflict("You have already chosen a professional or closed this request");
  const offer = await tx.serviceOffer.findFirst({
    where: { id: offerId, requestId: r.id },
    include: { workspace: { select: { professionalProfile: { select: { id: true, userId: true } } } } },
  });
  if (!offer) throw new NotFoundError("Response not found");
  if (offer.status !== "PENDING") throw conflict("This response is no longer available");
  const pro = offer.workspace.professionalProfile;
  // They may have been suspended or lost verification since responding
  const listed = pro && (await tx.professionalProfile.findFirst({ where: { id: pro.id, ...LISTED } }));
  if (!listed) throw conflict("This professional is no longer available. Choose another response.");
  const rec = await ensureClientRecord(tx, {
    workspaceId: offer.workspaceId,
    clientUser,
    createdById: pro.userId,
  });
  await tx.serviceOffer.updateMany({
    where: { requestId: r.id, status: "PENDING", id: { not: offer.id } },
    data: { status: "NOT_CHOSEN" },
  });
  await tx.serviceOffer.update({
    where: { id: offer.id },
    data: { status: "CHOSEN", clientRecordId: rec.id },
  });
  await tx.task.create({
    data: {
      workspaceId: offer.workspaceId,
      clientRecordId: rec.id,
      title: r.title,
      description: r.description,
      dueAt: r.neededBy,
      assigneeId: pro.userId,
      createdById: pro.userId,
      clientVisible: true,
    },
  });
  return { status: "IN_PROGRESS" };
}

export async function actOnOwnRequest(actor, id, input) {
  const before = await db().$transaction(async (tx) => {
    await lockRequest(tx, id);
    const r = await tx.serviceRequest.findFirst({
      where: { id, clientUserId: actor.user.id },
      include: { offers: { where: { status: { in: ["PENDING", "CHOSEN"] } } } },
    });
    if (!r) throw new NotFoundError("Request not found");
    let data;
    if (input.action === "CHOOSE") data = await choose(tx, r, input.offerId, actor.user);
    else if (input.action === "COMPLETE") {
      if (r.status !== "IN_PROGRESS") throw conflict("Only requests in progress can be completed");
      data = { status: "COMPLETED", closedAt: new Date() };
    } else {
      if (!["OPEN", "IN_PROGRESS"].includes(r.status)) throw conflict("This request is already closed");
      await tx.serviceOffer.updateMany({
        where: { requestId: id, status: "PENDING" },
        data: { status: "NOT_CHOSEN" },
      });
      data = { status: "CANCELLED", closedAt: new Date() };
    }
    await tx.serviceRequest.update({ where: { id }, data });
    return r;
  });
  const link = "/pro/service-requests";
  for (const o of before.offers) {
    const chosen = o.id === input.offerId || o.status === "CHOSEN";
    const title =
      input.action === "CHOOSE"
        ? chosen
          ? "A client chose you for their request"
          : "A client chose another professional"
        : input.action === "COMPLETE"
          ? "A client marked their request complete"
          : "A client cancelled their request";
    await notifyWorkspace(o.workspaceId, {
      type: `service_request.${input.action.toLowerCase()}`,
      title,
      body: before.title,
      link,
    });
  }
  await log(actor, input.action.toLowerCase(), id);
  return clientView(
    await db().serviceRequest.findUnique({
      where: { id },
      include: { service: { select: { name: true } }, offers: OFFER_FOR_CLIENT },
    }),
  );
}

// ----- professional side -----

/** The workspace's listed profile, or null when it may not use the open board. */
const boardProfile = (ctx) =>
  db().professionalProfile.findFirst({
    where: { workspaceId: ctx.workspaceId, ...LISTED, profession: { notIn: [...INFORMATIONAL] } },
    select: { id: true, profession: true },
  });

/** Open requests for this profession. The client's identity is deliberately not selected. */
export async function listBoard(ctx, page) {
  const profile = await boardProfile(ctx);
  if (!profile) return { items: [], nextCursor: null, eligible: false };
  const rows = await db().serviceRequest.findMany({
    where: { status: "OPEN", profession: profile.profession, clientUser: { status: "ACTIVE" } },
    select: {
      id: true,
      title: true,
      description: true,
      city: true,
      budgetMax: true,
      neededBy: true,
      createdAt: true,
      service: { select: { name: true } },
      offers: {
        where: { workspaceId: ctx.workspaceId },
        select: { id: true, message: true, fee: true, status: true },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map(({ offers, service, ...r }) => ({
      ...r,
      service: service?.name ?? null,
      myOffer: offers[0] ?? null,
    })),
    eligible: true,
  };
}

/** Requests this workspace has responded to. Client contact details appear only once chosen. */
export async function listWorkspaceOffers(ctx, page) {
  const rows = await ctx.db.serviceOffer.findMany({
    where: enquiryScope(ctx),
    include: {
      request: {
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          neededBy: true,
          clientUser: { select: { name: true, email: true, phone: true } },
        },
      },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map(({ request: { clientUser, ...request }, ...o }) => ({
      id: o.id,
      message: o.message,
      fee: o.fee,
      status: o.status,
      clientRecordId: o.clientRecordId,
      createdAt: o.createdAt,
      request,
      client: o.status === "CHOSEN" ? clientUser : null,
    })),
  };
}

/** Accept a request with your terms, or revise terms the client has not answered yet. */
export async function submitOffer(ctx, requestId, input) {
  await rateLimit(`service-offer:ws:${ctx.workspaceId}`, { limit: 60, windowSeconds: 86400 });
  const profile = await boardProfile(ctx);
  if (!profile)
    throw new ForbiddenError("Only verified, listed professionals can respond to service requests");
  const { offer, request, isNew } = await db().$transaction(async (tx) => {
    await lockRequest(tx, requestId);
    const r = await tx.serviceRequest.findFirst({
      where: { id: requestId, profession: profile.profession, clientUser: { status: "ACTIVE" } },
      include: { offers: { select: { id: true, workspaceId: true, status: true } } },
    });
    const mine = r?.offers.find((o) => o.workspaceId === ctx.workspaceId);
    if (!r || (r.status !== "OPEN" && !mine)) throw new NotFoundError("Request not found");
    if (r.status !== "OPEN") throw conflict("This request is closed");
    if (mine?.status !== "PENDING" && r.offers.filter((o) => o.status === "PENDING").length >= MAX_OFFERS)
      throw conflict("This request already has the maximum number of responses", "offers_full");
    const data = { message: input.message, fee: input.fee ?? null, status: "PENDING" };
    const saved = mine
      ? await tx.serviceOffer.update({ where: { id: mine.id }, data })
      : await tx.serviceOffer.create({ data: { ...data, requestId, workspaceId: ctx.workspaceId } });
    return { offer: saved, request: r, isNew: mine?.status !== "PENDING" };
  });
  await notify(request.clientUserId, {
    type: "service_request.offer",
    title: isNew ? "A professional accepted your request" : "A professional updated their response",
    body: request.title,
    link: "/client/service-requests",
  });
  await log(ctx, "offer", requestId, ctx.workspaceId);
  return offer;
}

export async function withdrawOffer(ctx, requestId) {
  await db().$transaction(async (tx) => {
    await lockRequest(tx, requestId);
    const { count } = await tx.serviceOffer.updateMany({
      where: { requestId, workspaceId: ctx.workspaceId, status: "PENDING" },
      data: { status: "WITHDRAWN" },
    });
    if (!count) throw new NotFoundError("No open response to withdraw");
  });
  await log(ctx, "withdraw_offer", requestId, ctx.workspaceId);
}

export async function completeAsProfessional(ctx, requestId) {
  const r = await db().$transaction(async (tx) => {
    await lockRequest(tx, requestId);
    const found = await tx.serviceRequest.findFirst({
      where: {
        id: requestId,
        offers: { some: { workspaceId: ctx.workspaceId, status: "CHOSEN", ...enquiryScope(ctx) } },
      },
    });
    if (!found) throw new NotFoundError("Request not found");
    if (found.status !== "IN_PROGRESS") throw conflict("Only requests in progress can be completed");
    return tx.serviceRequest.update({
      where: { id: requestId },
      data: { status: "COMPLETED", closedAt: new Date() },
    });
  });
  await notify(r.clientUserId, {
    type: "service_request.complete",
    title: "Your service request was marked complete",
    body: r.title,
    link: "/client/service-requests",
  });
  await log(ctx, "complete", requestId, ctx.workspaceId);
  return r;
}
