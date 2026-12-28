import "server-only";
import { z } from "zod";

/**
 * Schema for a partial update. Plain `.partial()` keeps `.default()` values, so a PATCH that omits a field
 * would silently reset it to the default. This drops the defaults: an omitted field stays unchanged.
 */
export const patchOf = (schema) =>
  z.object(
    Object.fromEntries(
      Object.entries(schema.shape).map(([k, v]) => [
        k,
        (v instanceof z.ZodDefault ? v.unwrap() : v).optional(),
      ]),
    ),
  );

/** Tick-list stored as JSON [{ title, done }], written by callers as plain titles. */
export const titles = (max) => z.array(z.string().trim().min(1).max(200)).max(max);

/** New titles, keeping the ticks of items whose title did not change. */
export function mergeChecklist(list, before) {
  const done = new Set((before ?? []).filter((i) => i.done).map((i) => i.title));
  return list.map((title) => ({ title, done: done.has(title) }));
}
/** `title`: the item the person saw, sent with ticks made offline, because the list may have been edited since. */
export const tickSchema = z.object({
  index: z.number().int().min(0).max(99),
  done: z.boolean(),
  title: z.string().max(200).optional(),
});
