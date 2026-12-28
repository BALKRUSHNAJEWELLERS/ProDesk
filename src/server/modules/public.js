import "server-only";
import { cacheLife } from "next/cache";
import { db } from "../db";
import {
  buildWhere,
  INFORMATIONAL,
  LISTED,
  getFeaturedProfessionals,
  getPublicProfessional,
  getSearchFacets,
  searchProfessionals,
  listPublicSlugs,
} from "./professionals";

// Cached read models for the public website. Short revalidation so newly verified professionals appear
// within minutes, while the database is not hit on every page view.
const life = () => cacheLife({ stale: 60, revalidate: 120, expire: 3600 });

export async function cachedSearch(filters) {
  "use cache";
  life();
  return searchProfessionals(filters);
}
export async function cachedFacets() {
  "use cache";
  life();
  return getSearchFacets();
}
export async function cachedFeatured(limit = 6) {
  "use cache";
  life();
  return getFeaturedProfessionals(limit);
}
export async function cachedProfessional(slug) {
  "use cache";
  life();
  return getPublicProfessional(slug).catch((e) => (e?.status === 404 ? null : Promise.reject(e)));
}
export async function cachedSlugs() {
  "use cache";
  life();
  return listPublicSlugs();
}

/** Categories with the number of listed professionals offering a service in each. */
export async function cachedCategories() {
  "use cache";
  life();
  const cats = await db().category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { slug: true, name: true, description: true, listingMode: true },
  });
  const counts = await Promise.all(
    cats.map((c) =>
      db().professionalProfile.count({
        where: buildWhere({ category: c.slug, sort: "newest", page: 1, pageSize: 1 }),
      }),
    ),
  );
  return cats.map((c, i) => ({ ...c, professionals: counts[i] }));
}

/** Services ordered by how many professionals list them. */
export async function cachedServices({ limit } = {}) {
  "use cache";
  life();
  const rows = await db().service.findMany({
    where: { isActive: true },
    select: {
      slug: true,
      name: true,
      summary: true,
      category: { select: { slug: true, name: true, listingMode: true } },
      // only offerings by professionals who are verified, opted in and active
      offerings: {
        where: { isListed: true, workspace: { professionalProfile: LISTED } },
        select: {
          priceFrom: true,
          workspace: { select: { professionalProfile: { select: { profession: true } } } },
        },
      },
    },
  });
  return rows
    .map((s) => {
      // fees of informational-mode professions (advocates) are never published
      const prices = s.offerings
        .filter((o) => !INFORMATIONAL.has(o.workspace.professionalProfile?.profession))
        .map((o) => o.priceFrom)
        .filter((x) => x != null);
      const informational = s.category.listingMode === "INFORMATIONAL";
      return {
        slug: s.slug,
        name: s.name,
        summary: s.summary,
        category: s.category.name,
        categorySlug: s.category.slug,
        professionals: s.offerings.length,
        // Never publish a fee for informational-mode categories (e.g. legal advisory)
        priceFrom: informational || !prices.length ? null : Math.min(...prices),
      };
    })
    .sort((a, b) => b.professionals - a.professionals || a.name.localeCompare(b.name))
    .slice(0, limit ?? rows.length);
}
