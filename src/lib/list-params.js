const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isUuid = (v) => UUID.test(v ?? "");

/** Read a list page's address: valid filters only, and the cursor. Anything unexpected is ignored. */
export function listParams(schema, sp) {
  const filters = {};
  for (const key of Object.keys(schema.shape)) {
    const one = schema.shape[key].safeParse(sp[key] || undefined);
    if (one.success && one.data !== undefined) filters[key] = one.data;
  }
  return { filters, cursor: isUuid(sp.cursor) ? sp.cursor : undefined };
}
