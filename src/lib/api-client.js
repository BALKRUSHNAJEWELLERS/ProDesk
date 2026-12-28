// Browser-side helpers for calling our own JSON API. Same-origin, cookie-authenticated.
import { MAX_UPLOAD_BYTES, typeFromName } from "./file-types";

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = Array.isArray(details) ? details : []; // field problems; some errors carry other details
  }
  /** Field-level messages keyed by field path, e.g. { email: "Enter a valid email" } */
  get fields() {
    return Object.fromEntries(this.details.filter((d) => d.path).map((d) => [d.path, d.message]));
  }
}

/**
 * `background`: an automatic request. It must not count as activity, or an open tab would never be signed out.
 * `userId`: refuse (401) if somebody else is signed in by now.
 */
export async function api(path, { method = "GET", body, workspaceId, background, userId } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(workspaceId && { "x-workspace-id": workspaceId }),
        ...(background && { "x-background": "1" }),
        ...(userId && { "x-user-id": userId }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", { status: 0 });
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  if (!res.ok) {
    throw new ApiError(json?.error?.message ?? "Something went wrong. Please try again.", {
      status: res.status,
      code: json?.error?.code,
      details: json?.error?.details,
    });
  }
  return json;
}

/**
 * Three-step private upload: register metadata -> send the bytes to the signed URL -> complete (server verifies
 * size and file signature). `start` overrides step 1 for flows with their own endpoint; other options go to api().
 */
export async function uploadFile(file, { purpose, start, ...options } = {}) {
  const mimeType = typeFromName(file.name);
  if (!mimeType)
    throw new ApiError("This file type is not accepted. Use PDF, PNG, JPEG, WebP, Word, Excel, CSV or TXT.");
  if (!file.size) throw new ApiError("This file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError("This file is larger than 25 MB.");
  const meta = { filename: file.name, mimeType, size: file.size };
  const first = start
    ? await api(start, { method: "POST", body: meta, ...options })
    : await api("/api/files", { method: "POST", body: { ...meta, purpose }, ...options });
  // A driver either takes the raw bytes (PUT) or a form with its own signed fields (POST)
  let body = file;
  if (first.upload.fields) {
    body = new FormData();
    for (const [name, value] of Object.entries(first.upload.fields)) body.append(name, String(value));
    body.append("file", file);
  }
  const sent = await fetch(first.upload.url, {
    method: first.upload.method ?? "PUT",
    headers: first.upload.headers,
    body,
  }).catch(() => null);
  if (!sent?.ok) throw new ApiError("Upload failed. Please try again.", { status: sent?.status ?? 0 });
  await api(`/api/files/${first.file.id}/complete`, { method: "POST", ...options });
  return first.file;
}
