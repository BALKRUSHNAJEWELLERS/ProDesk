/** Where the browser uploads to and downloads from. Must match how the storage driver builds its addresses. */
export function storageOrigin(env = process.env) {
  if (env.STORAGE_DRIVER === "cloudinary") return "https://api.cloudinary.com";
  if (env.S3_ENDPOINT) return new URL(env.S3_ENDPOINT).origin;
  if (env.S3_BUCKET) return `https://${env.S3_BUCKET}.s3.${env.S3_REGION || "ap-south-1"}.amazonaws.com`;
  return "";
}

/**
 * Content Security Policy for every page. Only our own scripts can load, and data can only be sent to our server
 * and the file storage. Inline scripts stay allowed, because Next.js puts them into pages built ahead of time,
 * where a per-request nonce is impossible.
 */
export function contentSecurityPolicy({ storage = "", dev = false } = {}) {
  const files = storage && ` ${storage}`;
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${files}`,
    "font-src 'self'",
    `connect-src 'self'${files}`,
    `frame-src 'self'${files}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
