// Security decisions as plain functions, so they can be tested without starting Electron.

const LOCAL = ["localhost", "127.0.0.1"];

/** The server's origin. Must be HTTPS; plain HTTP is accepted only for a server on this computer. */
export function parseAppUrl(value) {
  const u = URL.canParse(value ?? "") ? new URL(value) : null;
  if (!u || !(u.protocol === "https:" || (u.protocol === "http:" && LOCAL.includes(u.hostname))))
    throw new Error("The app address must start with https:// (http:// only for localhost)");
  if (u.username || u.password || u.pathname !== "/" || u.search || u.hash)
    throw new Error("The app address must contain only the host, for example https://app.example.com");
  return u.origin;
}

export const isAppUrl = (url, origin) => URL.canParse(url ?? "") && new URL(url).origin === origin;

/** Links that may be handed to Windows. Anything else could start another program. */
export const canOpenOutside = (url) =>
  URL.canParse(url ?? "") && ["https:", "mailto:", "tel:"].includes(new URL(url).protocol);

const PDF_VIEWER = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/"; // part of Electron

/** Embedded frames show file previews, which come from our server or from the private file storage. */
export const canFrame = (url, origin) =>
  url === "about:blank" ||
  url === "about:srcdoc" ||
  Boolean(url?.startsWith(PDF_VIEWER)) ||
  isAppUrl(url, origin) ||
  (URL.canParse(url ?? "") && new URL(url).protocol === "https:");

export const canDownloadFrom = (url, origin) =>
  isAppUrl(url, origin) || (URL.canParse(url ?? "") && new URL(url).protocol === "https:");

const PERMISSIONS = ["notifications", "clipboard-sanitized-write", "fullscreen"];
export const allowPermission = (permission, url, origin) =>
  PERMISSIONS.includes(permission) && isAppUrl(url, origin);

// The same types the server accepts, plus calendar files
const TYPES = "pdf png jpg jpeg webp doc docx xls xlsx csv txt ics".split(" ");
export const canSave = (filename) => TYPES.includes(/\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase());

/** Use saved window bounds only if enough of the window would be on a connected screen. */
export function usableBounds(saved, displays) {
  const n = ["x", "y", "width", "height"].map((k) => saved?.[k]);
  if (!n.every(Number.isInteger) || saved.width < 400 || saved.height < 300) return null;
  const visible = displays.some(({ workArea: a }) => {
    const w = Math.min(saved.x + saved.width, a.x + a.width) - Math.max(saved.x, a.x);
    // The title bar must be reachable, or the window could not be moved back
    return w >= 100 && saved.y >= a.y - 10 && saved.y <= a.y + a.height - 40;
  });
  return visible ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : null;
}
