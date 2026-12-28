/** Only same-site relative paths are allowed as post-login targets (blocks open redirects). */
export function safeNext(next) {
  // Browsers drop tabs and line breaks from addresses, so "/<tab>/evil.example" would become "//evil.example"
  if (typeof next !== "string" || !/^\/(?!\/)[^\\\p{Cc}]*$/u.test(next)) return null;
  return next;
}
export const homeForRole = (role) =>
  role === "SUPER_ADMIN" ? "/admin" : role === "CLIENT" ? "/client" : "/pro";

/** Does this address carry a zero character? The database refuses it, so nothing useful can come of it. */
export const hasNul = (url) => /%00|\0/.test(url);
