import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, rm, stat } from "node:fs/promises";
import path from "node:path";
import { env } from "../env";

// Development driver. Same contract as the S3 driver: files are private, access is by short-lived signed URL.
const ROOT = () => path.resolve(/* turbopackIgnore: true */ process.env.STORAGE_LOCAL_DIR || ".storage");

function filePath(key) {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("invalid storage key");
  return path.join(ROOT(), key);
}

const sign = (payload) => createHmac("sha256", env().SESSION_SECRET).update(payload).digest("base64url");

export function signToken(claims) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
/** Returns the claims if the signature is valid and not expired, else null. */
export function verifyToken(token) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
    return null;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  return claims.e > Date.now() ? claims : null;
}

export const localDriver = {
  name: "local",
  async createUploadUrl({ key, contentType, size, expiresIn = 300 }) {
    const t = signToken({ k: key, m: "PUT", e: Date.now() + expiresIn * 1000, size, ct: contentType });
    return {
      url: `${env().APP_URL}/api/storage/local?t=${t}`,
      method: "PUT",
      headers: { "Content-Type": contentType },
    };
  },
  async createDownloadUrl({ key, filename, contentType, expiresIn = 60, inline = false }) {
    const t = signToken({
      k: key,
      m: "GET",
      e: Date.now() + expiresIn * 1000,
      fn: filename,
      ct: contentType,
      ...(inline && { inl: 1 }),
    });
    return `${env().APP_URL}/api/storage/local?t=${t}`;
  },
  async head(key) {
    try {
      return { size: (await stat(filePath(key))).size };
    } catch {
      return null;
    }
  },
  async readHead(key, bytes = 16) {
    const fh = await open(filePath(key), "r");
    try {
      const buf = Buffer.alloc(bytes);
      const { bytesRead } = await fh.read(buf, 0, bytes, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
  },
  async readTail(key, bytes) {
    const { size } = await stat(filePath(key));
    const fh = await open(filePath(key), "r");
    try {
      const buf = Buffer.alloc(Math.min(bytes, size));
      await fh.read(buf, 0, buf.length, size - buf.length);
      return buf;
    } finally {
      await fh.close();
    }
  },
  async stream(key) {
    return createReadStream(filePath(key));
  },
  async copy(from, to) {
    await mkdir(path.dirname(filePath(to)), { recursive: true });
    await copyFile(filePath(from), filePath(to));
  },
  async remove(key) {
    await rm(filePath(key), { force: true });
  },
  // Used only by the signed local route
  async write(key, bytes) {
    const p = filePath(key);
    await mkdir(path.dirname(p), { recursive: true });
    const fh = await open(p, "w");
    try {
      await fh.write(bytes);
    } finally {
      await fh.close();
    }
  },
  path: filePath,
};
