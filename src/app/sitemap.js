import { connection } from "next/server";
import { siteUrl } from "@/config/site";
import { cachedSlugs } from "@/server/modules/public";

const staticPaths = [
  ["", 1],
  ["/professionals", 0.9],
  ["/categories", 0.7],
  ["/services", 0.7],
  ["/itr-filing", 0.6],
  ["/for-professionals", 0.6],
  ["/about", 0.5],
  ["/faqs", 0.5],
  ["/contact", 0.4],
  ["/privacy", 0.2],
  ["/terms", 0.2],
];

export default async function sitemap() {
  await connection(); // the professional list changes; do not freeze it at build time
  const base = siteUrl();
  const slugs = await cachedSlugs().catch(() => []);
  return [
    ...staticPaths.map(([path, priority]) => ({
      url: `${base}${path}`,
      changeFrequency: "weekly",
      priority,
    })),
    ...slugs.map((s) => ({
      url: `${base}/professionals/${s.slug}`,
      lastModified: s.updatedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    })),
  ];
}
