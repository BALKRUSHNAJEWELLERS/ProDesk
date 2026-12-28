import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, NotFoundError, ValidationError } from "../errors";
import { storage } from "../storage";
import { notifyAdmins } from "./common";
import { PROFESSION_IDS, isInformational } from "@/config/site";

// Listed in informational mode only (no fee, no promotion) until a legal opinion says otherwise.
export const INFORMATIONAL = new Set(PROFESSION_IDS.filter(isInformational));

const PUBLIC_SELECT = {
  slug: true,
  profession: true,
  headline: true,
  bio: true,
  city: true,
  state: true,
  experienceYears: true,
  languages: true,
  qualifications: true,
  expertise: true,
  photoFileId: true,
  acceptingClients: true,
  availabilityNote: true,
  consultationMinutes: true,
  availability: { select: { weekday: true } },
  feeFrom: true,
  user: { select: { name: true } },
  workspace: {
    select: {
      services: {
        where: { isListed: true },
        select: {
          priceFrom: true,
          description: true,
          service: { select: { name: true, slug: true, category: { select: { slug: true, name: true } } } },
        },
      },
    },
  },
};

// Listed = owner opted in AND an admin approved verification AND account active
export const LISTED = {
  isListed: true,
  verifications: { some: { status: "APPROVED" } },
  user: { status: "ACTIVE" },
};

function toPublic(p) {
  const informational = INFORMATIONAL.has(p.profession);
  return {
    slug: p.slug,
    name: p.user.name,
    profession: p.profession,
    headline: p.headline,
    bio: p.bio,
    city: p.city,
    state: p.state,
    experienceYears: p.experienceYears,
    languages: p.languages,
    qualifications: p.qualifications,
    expertise: p.expertise,
    hasPhoto: Boolean(p.photoFileId),
    acceptingClients: p.acceptingClients,
    availabilityNote: p.availabilityNote,
    consultationMinutes: p.consultationMinutes,
    // Weekdays with bookable hours (0 = Sunday); open slots come from /api/professionals/:slug/slots
    availableDays: [...new Set(p.availability.map((a) => a.weekday))].sort(),
    verified: true, // only verified professionals are ever returned by this module
    listingMode: informational ? "INFORMATIONAL" : "STANDARD",
    feeFrom: informational ? null : p.feeFrom,
    services: p.workspace.services.map((s) => ({
      name: s.service.name,
      slug: s.service.slug,
      category: s.service.category.name,
      description: s.description,
      priceFrom: informational ? null : s.priceFrom,
    })),
  };
}

export const SORTS = ["newest", "experience", "fee_low", "fee_high"];

export const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  profession: z.enum(PROFESSION_IDS).optional(),
  category: z.string().trim().max(80).optional(), // category slug
  service: z.string().trim().max(80).optional(), // service slug
  expertise: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  language: z.string().trim().max(30).optional(),
  feeMin: z.coerce.number().int().min(0).max(10_000_000).optional(),
  feeMax: z.coerce.number().int().min(0).max(10_000_000).optional(),
  available: z.enum(["1", "true"]).optional(), // only professionals accepting new clients
  day: z.coerce.number().int().min(0).max(6).optional(), // has bookable hours on this weekday
  sort: z.enum(SORTS).default("newest"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});

/**
 * Turn raw URL search params into validated filters. Blank and invalid values are dropped instead of
 * failing the page, so a hand-edited URL still renders. Returns the filters plus the cleaned raw values
 * (used to rebuild links and to repopulate the form).
 */
export function parseFilters(raw = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (typeof first === "string" && first.trim() !== "") clean[k] = first.trim();
  }
  let r = searchSchema.safeParse(clean);
  if (!r.success) {
    for (const i of r.error.issues) delete clean[i.path[0]];
    r = searchSchema.safeParse(clean);
  }
  const filters = r.data;
  if (filters.feeMin !== undefined && filters.feeMax !== undefined && filters.feeMin > filters.feeMax) {
    [filters.feeMin, filters.feeMax] = [filters.feeMax, filters.feeMin];
  }
  return { filters, values: clean };
}

const ORDER = {
  newest: [{ createdAt: "desc" }, { id: "asc" }],
  experience: [{ experienceYears: { sort: "desc", nulls: "last" } }, { id: "asc" }],
  fee_low: [{ feeFrom: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  fee_high: [{ feeFrom: { sort: "desc", nulls: "last" } }, { id: "asc" }],
};

export function buildWhere(f) {
  const and = [];
  const feeRelevant =
    f.feeMin !== undefined || f.feeMax !== undefined || f.sort === "fee_low" || f.sort === "fee_high";
  if (f.profession) and.push({ profession: f.profession });
  if (f.city) and.push({ city: { equals: f.city, mode: "insensitive" } });
  if (f.state) and.push({ state: { equals: f.state, mode: "insensitive" } });
  if (f.language) and.push({ languages: { has: f.language } });
  if (f.expertise) and.push({ expertise: { has: f.expertise } });
  if (f.available) and.push({ acceptingClients: true });
  if (f.day !== undefined) and.push({ acceptingClients: true, availability: { some: { weekday: f.day } } });
  if (f.category)
    and.push({
      workspace: {
        services: { some: { isListed: true, service: { category: { slug: f.category } } } },
      },
    });
  if (f.service)
    and.push({ workspace: { services: { some: { isListed: true, service: { slug: f.service } } } } });
  // Fees are not published for informational-mode professions, so they can never match a fee filter or sort.
  // (Otherwise the hidden figure could be inferred from filter results.)
  if (feeRelevant) {
    and.push({ profession: { notIn: [...INFORMATIONAL] } });
    and.push({ feeFrom: { not: null } });
  }
  if (f.feeMin !== undefined) and.push({ feeFrom: { gte: f.feeMin } });
  if (f.feeMax !== undefined) and.push({ feeFrom: { lte: f.feeMax } });
  if (f.q) {
    const c = { contains: f.q, mode: "insensitive" };
    and.push({
      OR: [
        { user: { name: c } },
        { headline: c },
        { city: c },
        { state: c },
        { expertise: { has: f.q } },
        { workspace: { services: { some: { isListed: true, service: { name: c } } } } },
      ],
    });
  }
  return { ...LISTED, ...(and.length && { AND: and }) };
}

export async function searchProfessionals(filters) {
  const where = buildWhere(filters);
  const [total, rows] = await Promise.all([
    db().professionalProfile.count({ where }),
    db().professionalProfile.findMany({
      where,
      select: PUBLIC_SELECT,
      orderBy: ORDER[filters.sort],
      take: filters.pageSize,
      skip: (filters.page - 1) * filters.pageSize,
    }),
  ]);
  return {
    items: rows.map(toPublic),
    total,
    page: filters.page,
    pageSize: filters.pageSize,
    pageCount: Math.max(1, Math.ceil(total / filters.pageSize)),
  };
}

/** Values to offer in filter dropdowns, derived from what is actually listed. */
export async function getSearchFacets() {
  const [profiles, categories] = await Promise.all([
    db().professionalProfile.findMany({
      where: LISTED,
      select: { city: true, state: true, languages: true, expertise: true, profession: true },
    }),
    db().category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { slug: true, name: true },
    }),
  ]);
  const uniq = (xs) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return {
    cities: uniq(profiles.map((p) => p.city)),
    states: uniq(profiles.map((p) => p.state)),
    languages: uniq(profiles.flatMap((p) => p.languages)),
    expertise: uniq(profiles.flatMap((p) => p.expertise)),
    professions: uniq(profiles.map((p) => p.profession)),
    categories,
  };
}

/** Featured = most recently verified, accepting clients. Small, cheap, public fields only. */
export async function getFeaturedProfessionals(limit = 6) {
  const rows = await db().professionalProfile.findMany({
    where: { ...LISTED, acceptingClients: true },
    select: PUBLIC_SELECT,
    orderBy: [{ experienceYears: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    take: limit,
  });
  return rows.map(toPublic);
}

/** Slugs for the sitemap. */
export async function listPublicSlugs() {
  const rows = await db().professionalProfile.findMany({
    where: LISTED,
    select: { slug: true, updatedAt: true },
    orderBy: { slug: "asc" },
    take: 5000,
  });
  return rows;
}

export async function getPublicProfessional(slug) {
  const p = await db().professionalProfile.findFirst({ where: { slug, ...LISTED }, select: PUBLIC_SELECT });
  if (!p) throw new NotFoundError("Professional not found");
  return toPublic(p);
}

/** Resolve a listed professional's photo to a short-lived signed URL (public avatar, still private storage). */
export async function getPublicPhotoUrl(slug) {
  const p = await db().professionalProfile.findFirst({
    where: { slug, ...LISTED, photoFileId: { not: null } },
    select: { photoFileId: true },
  });
  if (!p) throw new NotFoundError("No photo");
  const file = await db().storedFile.findFirst({
    where: { id: p.photoFileId, status: "READY", purpose: "profile-photo" },
  });
  if (!file) throw new NotFoundError("No photo");
  return storage().createDownloadUrl({
    key: file.storageKey,
    filename: file.filename,
    contentType: file.mimeType,
    expiresIn: 120,
  });
}

const tags = (max) => z.array(z.string().trim().min(1).max(60)).max(max);
export const profilePatch = z.object({
  headline: z.string().trim().max(160).nullable().optional(),
  bio: z.string().trim().max(4000).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  experienceYears: z.number().int().min(0).max(80).nullable().optional(),
  languages: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  qualifications: tags(10).optional(),
  expertise: tags(15).optional(),
  feeFrom: z.number().int().min(0).max(10_000_000).nullable().optional(),
  acceptingClients: z.boolean().optional(),
  availabilityNote: z.string().trim().max(160).nullable().optional(),
  photoFileId: z.uuid().nullable().optional(),
  isListed: z.boolean().optional(),
});

export async function getOwnProfile(userId) {
  const profile = await db().professionalProfile.findUnique({
    where: { userId },
    include: {
      verifications: {
        orderBy: { submittedAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          registrationBody: true,
          submittedAt: true,
          decidedAt: true,
          decisionNote: true,
        },
      },
    },
  });
  if (!profile) throw new NotFoundError("No professional profile");
  const { verifications, ...rest } = profile;
  return { ...rest, verification: verifications[0] ?? null };
}

export async function updateOwnProfile(userId, input) {
  const profile = await getOwnProfile(userId);
  if (input.isListed && profile.verification?.status !== "APPROVED") {
    throw new ValidationError([
      { path: "isListed", message: "Your profile can be listed only after verification is approved" },
    ]);
  }
  if (input.photoFileId) {
    const photo = await db().storedFile.findFirst({
      where: { id: input.photoFileId, uploaderId: userId, purpose: "profile-photo", status: "READY" },
    });
    if (!photo)
      throw new ValidationError([
        { path: "photoFileId", message: "Photo must be one of your completed profile-photo uploads" },
      ]);
  }
  return db().professionalProfile.update({ where: { id: profile.id }, data: input });
}

export const verificationSchema = z.object({
  registrationBody: z.string().trim().min(2).max(120),
  registrationNumber: z.string().trim().min(3).max(60),
  fileIds: z.array(z.uuid()).min(1).max(5),
});

export async function submitVerification(actor, input) {
  const profile = await getOwnProfile(actor.user.id);
  const current = profile.verification?.status;
  if (current === "PENDING" || current === "UNDER_REVIEW")
    throw new AppError("A verification is already under review", { status: 409, code: "already_pending" });
  if (current === "APPROVED")
    throw new AppError("Already verified", { status: 409, code: "already_verified" });
  const files = await db().storedFile.findMany({
    where: {
      id: { in: input.fileIds },
      uploaderId: actor.user.id,
      purpose: "verification",
      status: "READY",
      verification: null,
    },
  });
  if (files.length !== input.fileIds.length) {
    throw new ValidationError([
      {
        path: "fileIds",
        message: "Each file must be one of your completed verification uploads, not already used",
      },
    ]);
  }
  const sub = await db().verificationSubmission.create({
    data: {
      profileId: profile.id,
      registrationBody: input.registrationBody,
      registrationNumber: input.registrationNumber,
      qualifications: profile.qualifications,
      documents: { create: files.map((f) => ({ fileId: f.id, label: f.filename })) },
    },
  });
  await notifyAdmins({
    type: "verification.submitted",
    title: "New verification to review",
    link: `/admin/verification/${sub.id}`,
  });
  await audit({
    action: "verification.submit",
    actorId: actor.user.id,
    workspaceId: profile.workspaceId,
    resource: `verification:${sub.id}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
  return sub;
}
