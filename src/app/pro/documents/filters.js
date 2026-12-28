import { documentFilter } from "@/server/modules/documents";

const UUID = /^[0-9a-f-]{36}$/;

/** Read the document search from the address bar. Anything invalid is ignored rather than an error. */
export function readFilters(sp) {
  const one = (v) => (typeof v === "string" && v ? v : undefined);
  const parsed = documentFilter.safeParse({
    q: one(sp.q),
    category: one(sp.category),
    folder: one(sp.folder),
    reviewStatus: one(sp.review),
  });
  const filter = parsed.success ? parsed.data : {};
  const cursor = UUID.test(sp.cursor ?? "") ? sp.cursor : undefined;
  return { filter, cursor, active: Boolean(cursor) || Object.values(filter).some(Boolean) };
}

/** Query string for the same search, with changes such as a next-page cursor. */
export function filterQuery({ reviewStatus, ...f }, extra) {
  const all = { ...f, review: reviewStatus, ...extra };
  return `?${new URLSearchParams(Object.entries(all).filter(([, v]) => v))}`;
}
