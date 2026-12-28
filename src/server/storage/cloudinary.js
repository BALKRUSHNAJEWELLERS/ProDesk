import "server-only";
import { Readable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";

/**
 * Cloudinary driver. Every object is stored as a RAW asset of type "authenticated": Cloudinary will not
 * serve it from an ordinary delivery URL, only through a signed, time-limited link.
 *
 * Two things work differently from S3 and are handled here:
 *  - Cloudinary's *signed delivery* URLs never expire, so downloads use its download API instead, which
 *    takes an `expires_at`.
 *  - The browser uploads with a signed POST (multipart), not a PUT, so `createUploadUrl` returns `fields`.
 */

const RESOURCE_TYPE = "raw";
const TYPE = "authenticated";

let configured = false;
function api() {
  if (!configured) {
    const cloud_name = process.env.CLOUDINARY_CLOUD_NAME;
    const api_key = process.env.CLOUDINARY_API_KEY;
    const api_secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloud_name || !api_key || !api_secret)
      throw new Error(
        "Cloudinary storage needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET",
      );
    cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
    configured = true;
  }
  return cloudinary;
}

const notFound = (err) => err?.error?.http_code === 404 || err?.http_code === 404;

/** A link that lets Cloudinary hand out the bytes for a short while. Not cached by the CDN. */
function downloadUrl(key, { expiresIn = 60, attachment = false } = {}) {
  return api().utils.private_download_url(key, "", {
    resource_type: RESOURCE_TYPE,
    type: TYPE,
    attachment,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  });
}

/** Where the asset actually is, which tells us whether the upload landed as authenticated. */
async function locate(key) {
  for (const type of [TYPE, "upload"]) {
    try {
      const res = await api().api.resource(key, { resource_type: RESOURCE_TYPE, type });
      return { type, size: res.bytes };
    } catch (err) {
      if (!notFound(err)) throw err;
    }
  }
  return null;
}

async function fetchRange(key, range) {
  const res = await fetch(downloadUrl(key), { headers: range ? { Range: range } : undefined });
  if (!res.ok) throw new Error(`Cloudinary download failed (${res.status})`);
  return { partial: res.status === 206, body: Buffer.from(await res.arrayBuffer()) };
}

export const cloudinaryDriver = {
  /** Step 1: a signed POST the browser sends the file to. Cloudinary has no equivalent of a signed size. */
  async createUploadUrl({ key, expiresIn = 600 }) {
    const c = api();
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: key, type: TYPE, timestamp };
    const signature = c.utils.api_sign_request(params, c.config().api_secret);
    return {
      url: `https://api.cloudinary.com/v1_1/${c.config().cloud_name}/${RESOURCE_TYPE}/upload`,
      method: "POST",
      fields: { ...params, api_key: c.config().api_key, signature },
      expiresIn,
    };
  },

  createDownloadUrl({ key, filename, expiresIn = 60, inline = false }) {
    return downloadUrl(key, { expiresIn, attachment: inline ? false : filename || true });
  },

  /**
   * Size of what landed. A browser upload cannot always pin the asset to "authenticated", so anything that
   * arrived as an ordinary public asset is moved there first: the window where it was reachable is seconds
   * long and the name is a random id, and after this it is private.
   */
  async head(key) {
    const at = await locate(key);
    if (!at) return null;
    if (at.type !== TYPE) {
      await api().uploader.rename(key, key, {
        resource_type: RESOURCE_TYPE,
        type: at.type,
        to_type: TYPE,
        invalidate: true,
      });
    }
    return { size: at.size };
  },

  async readHead(key, bytes) {
    const { partial, body } = await fetchRange(key, `bytes=0-${bytes - 1}`);
    return partial ? body : body.subarray(0, bytes);
  },

  async readTail(key, bytes) {
    const { partial, body } = await fetchRange(key, `bytes=-${bytes}`);
    return partial ? body : body.subarray(Math.max(0, body.length - bytes));
  },

  async stream(key) {
    const res = await fetch(downloadUrl(key, { expiresIn: 300 }));
    if (!res.ok) throw new Error(`Cloudinary download failed (${res.status})`);
    return Readable.fromWeb(res.body);
  },

  /**
   * Cloudinary has no copy, so the bytes are uploaded again from a short-lived link to the original.
   * If that is refused the asset is moved instead, which still seals it under a key nobody had a link for.
   */
  async copy(from, to) {
    const options = { public_id: to, resource_type: RESOURCE_TYPE, type: TYPE, overwrite: true };
    try {
      await api().uploader.upload(downloadUrl(from, { expiresIn: 300 }), options);
    } catch {
      await api().uploader.rename(from, to, {
        resource_type: RESOURCE_TYPE,
        type: TYPE,
        to_type: TYPE,
        overwrite: true,
        invalidate: true,
      });
    }
  },

  async remove(key) {
    await api().uploader.destroy(key, { resource_type: RESOURCE_TYPE, type: TYPE, invalidate: true });
  },
};
