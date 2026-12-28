// Changes made without a connection: kept in the vault, sent in order when the server can be reached again.
import { api, ApiError, uploadFile } from "@/lib/api-client";
import { MAX_UPLOAD_BYTES, typeFromName } from "@/lib/file-types";
import { listOps, loadFile, removeOp, saveOp, updateOp } from "./vault";

export const MAX_OPS = 200;
export const MAX_FILE_BYTES = 100 * 1024 * 1024; // all waiting files together
const MAX_ATTEMPTS = 5;

/**
 * Add a change. `content`: { label, request: { path, method, body, workspaceId } }, for uploads also
 * `upload`: { purpose, start, fileIdKey, nameKey }. The request must be safe to repeat, because an answer can
 * get lost: new records carry their own id, uploads are recognised by their file.
 */
export async function enqueue(userId, content, file) {
  const ops = await listOps(userId);
  if (ops.length >= MAX_OPS)
    throw new ApiError("Too many changes are waiting on this device. Connect to the internet to send them.");
  if (file) {
    if (!typeFromName(file.name))
      throw new ApiError(
        "This file type is not accepted. Use PDF, PNG, JPEG, WebP, Word, Excel, CSV or TXT.",
      );
    if (!file.size) throw new ApiError("This file is empty.");
    if (file.size > MAX_UPLOAD_BYTES) throw new ApiError("This file is larger than 25 MB.");
    const used = ops.reduce((sum, o) => sum + (o.content.upload?.size ?? 0), 0);
    if (used + file.size > MAX_FILE_BYTES)
      throw new ApiError("The files waiting on this device are full (100 MB). Connect to send them first.");
    content = { ...content, upload: { ...content.upload, name: file.name, size: file.size } };
  }
  const op = {
    id: crypto.randomUUID(),
    userId,
    at: Math.max(Date.now(), (ops.at(-1)?.at ?? 0) + 1), // keeps the order even if the clock moves
    state: "waiting", // "waiting" | "failed" | "conflict"
    attempts: 0,
    error: null,
    content,
  };
  try {
    await saveOp(op, file);
  } catch (e) {
    if (e?.name === "QuotaExceededError")
      throw new ApiError("There is not enough free space on this device to keep this until you are online.");
    throw e;
  }
  return op;
}

async function send(op) {
  const { request, upload } = op.content;
  const options = { userId: op.userId, background: true, workspaceId: request.workspaceId };
  let body = request.body;
  if (upload) {
    let { fileId } = upload;
    if (!fileId) {
      const bytes = await loadFile(op.userId, op.id);
      if (!bytes)
        throw new ApiError("The file is no longer on this device. Please add it again.", { status: 410 });
      const file = new File([bytes], upload.name);
      ({ id: fileId } = await uploadFile(file, { purpose: upload.purpose, start: upload.start, ...options }));
      // The file is with the server now: if the next step fails, only that step is repeated
      op.content = { ...op.content, upload: { ...upload, fileId } };
      await updateOp(op);
    }
    body = {
      ...body,
      [upload.fileIdKey ?? "fileId"]: fileId,
      ...(upload.nameKey && { [upload.nameKey]: upload.name.slice(0, 200) }),
    };
  }
  await api(request.path, { method: request.method, body, ...options });
}

const REASON = { 401: "login", 403: "refused", 0: "offline" };
/** Not the change's fault: no connection, too many requests, or a server in trouble. Try again later. */
const passing = (e) => e.status === 0 || e.status === 429 || e.status === 408 || e.status >= 500;

/**
 * Send what is waiting, oldest first. Stops at the first sign that sending cannot work now, and keeps the rest.
 * Returns { sent, stopped }, `stopped` being null, "offline", "login" or "busy".
 */
export async function flush(userId, { onProgress } = {}) {
  let sent = 0;
  for (const op of await listOps(userId)) {
    if (op.state !== "waiting") continue;
    try {
      await send(op);
      await removeOp(op.id);
      sent += 1;
    } catch (e) {
      if (e.status === undefined && !(e instanceof ApiError)) throw e; // our own fault, not the server's answer
      if (e.status === 401) return { sent, stopped: REASON[401] };
      if (passing(e)) {
        // A change the server keeps stumbling over must not block the others for ever
        if (e.status >= 500) {
          op.attempts += 1;
          if (op.attempts >= MAX_ATTEMPTS) Object.assign(op, { state: "failed", error: e.message });
          await updateOp(op);
          if (op.state === "failed") continue;
        }
        return { sent, stopped: e.status === 0 ? REASON[0] : "busy" };
      }
      await updateOp({
        ...op,
        state: e.code === "changed_elsewhere" ? "conflict" : "failed",
        error: Object.values(e.fields ?? {})[0] ?? e.message,
      });
    } finally {
      onProgress?.();
    }
  }
  return { sent, stopped: null };
}

/** Try a stopped change again. `force`: apply it although someone else changed the same thing. */
export async function retryOp(op, { force = false } = {}) {
  const { request } = op.content;
  const body = { ...request.body };
  if (force) delete body.expectStatus;
  await updateOp({
    ...op,
    state: "waiting",
    attempts: 0,
    error: null,
    content: { ...op.content, request: { ...request, body } },
  });
}
export const canForce = (op) => op.state === "conflict" && "expectStatus" in (op.content.request.body ?? {});
export { removeOp as discardOp };
