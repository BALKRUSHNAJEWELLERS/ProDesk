import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { AppError, NotFoundError, ValidationError } from "../errors";
import { canPreview, extensionMatches } from "@/lib/file-types";
import { storage } from "../storage";
import { isClean } from "../storage/scan";
import { assertRoom, bytesToMb } from "./plan-limits";
import {
  ALLOWED_TYPES,
  MAX_BYTES,
  ZIP_TAIL_BYTES,
  isOfficeZip,
  matchesMagic,
  matchesOfficeZip,
  safeFilename,
} from "../storage/rules";

const PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const PHOTO_MAX = 5 * 1024 * 1024;

export const uploadBase = z.object({
  filename: z.string().min(1).max(255),
  mimeType: z.enum(Object.keys(ALLOWED_TYPES)),
  size: z.number().int().positive().max(MAX_BYTES),
  purpose: z.enum(["document", "verification", "profile-photo"]),
});
export const uploadSchema = uploadBase.refine(
  (v) => v.purpose !== "profile-photo" || (PHOTO_TYPES.has(v.mimeType) && v.size <= PHOTO_MAX),
  {
    path: ["mimeType"],
    message: "Profile photos must be PNG, JPEG or WebP and at most 5 MB",
  },
);

export const publicFile = (f) => ({
  id: f.id,
  filename: f.filename,
  mimeType: f.mimeType,
  sizeBytes: f.sizeBytes,
  status: f.status,
  purpose: f.purpose,
  createdAt: f.createdAt,
});

// Random keys: the filename never appears in storage paths
const newKey = ({ workspaceId, uploaderId }) => `${workspaceId ?? `u/${uploaderId}`}/${randomUUID()}`;

/** Step 1: register metadata and hand back a short-lived upload URL. Content never passes through the app. */
export async function createPendingFile({ workspaceId, uploaderId, filename, mimeType, size, purpose }) {
  if (!extensionMatches(filename, mimeType))
    throw new ValidationError([{ path: "filename", message: "The file name does not match the file type" }]);
  const key = newKey({ workspaceId, uploaderId });
  const file = await db().$transaction(async (tx) => {
    if (workspaceId && purpose === "document")
      await assertRoom(tx, workspaceId, "storageMb", bytesToMb(size));
    return tx.storedFile.create({
      data: {
        workspaceId,
        uploaderId,
        storageKey: key,
        filename: safeFilename(filename),
        mimeType,
        sizeBytes: size,
        purpose,
      },
    });
  });
  const upload = await storage().createUploadUrl({ key, contentType: mimeType, size });
  return { file: publicFile(file), upload };
}

const discard = (key) =>
  storage()
    .remove(key)
    .catch(() => {});

async function reject(file, sealedKey, reason) {
  await Promise.all([discard(file.storageKey), discard(sealedKey)]);
  await db().storedFile.updateMany({
    where: { id: file.id, status: "PENDING_UPLOAD" },
    data: { status: "REJECTED" },
  });
  throw new AppError(reason, { status: 422, code: "file_rejected" });
}

/**
 * Step 2: after the client PUT the bytes, verify what actually landed in storage (size + content).
 * The upload link stays valid for a few minutes, so the bytes are first copied to a key the uploader never
 * had a link for. The copy is what gets checked and kept: it cannot be swapped after the check.
 * READY means: right size, content matches the type, and no known malware when a scanner is set up.
 */
export async function completeFile(fileId, userId, { ip, userAgent } = {}) {
  const file = await db().storedFile.findUnique({ where: { id: fileId } });
  if (!file || file.uploaderId !== userId) throw new NotFoundError("File not found");
  if (file.status === "READY") return publicFile(file);
  if (file.status === "REJECTED")
    throw new AppError("This upload was rejected", { status: 422, code: "file_rejected" });
  const head = await storage().head(file.storageKey);
  if (!head) throw new AppError("No uploaded content found", { status: 409, code: "upload_missing" });
  const key = newKey(file);
  await storage().copy(file.storageKey, key);
  const sealed = await storage().head(key);
  if (sealed?.size !== file.sizeBytes)
    return reject(file, key, "Uploaded size does not match the declared size");
  if (
    !matchesMagic(file.mimeType, await storage().readHead(key, 512)) ||
    (isOfficeZip(file.mimeType) &&
      !matchesOfficeZip(file.mimeType, await storage().readTail(key, ZIP_TAIL_BYTES)))
  )
    return reject(file, key, "File content does not match its declared type");
  const clean = await isClean(await storage().stream(key)).catch(async (err) => {
    await discard(key); // the upload itself stays, so "complete" can be called again
    throw err;
  });
  if (!clean) {
    await audit({
      action: "file.malware",
      outcome: "deny",
      actorId: userId,
      workspaceId: file.workspaceId,
      resource: `file:${file.id}`,
      ip,
      userAgent,
    });
    return reject(file, key, "This file contains a virus or other harmful content and was not accepted");
  }
  const { count } = await db().storedFile.updateMany({
    where: { id: file.id, status: "PENDING_UPLOAD" },
    data: { status: "READY", storageKey: key },
  });
  if (!count) {
    await discard(key); // a second "complete" call for the same upload won
    return completeFile(fileId, userId, { ip, userAgent });
  }
  await discard(file.storageKey);
  await audit({
    action: "file.upload",
    actorId: userId,
    workspaceId: file.workspaceId,
    resource: `file:${file.id}`,
    ip,
    userAgent,
    meta: { mimeType: file.mimeType, size: file.sizeBytes },
  });
  return publicFile({ ...file, status: "READY" });
}

/**
 * Issue a 60-second signed URL and audit it. Caller MUST have authorised access already.
 * `preview` lets the browser show the file in place, for safe types only; otherwise it is saved as a file.
 */
export async function signedDownload(file, actor, { workspaceId, preview = false } = {}) {
  await rateLimit(`download:user:${actor.user.id}`, { limit: 600, windowSeconds: 3600 });
  if (preview && !canPreview(file.mimeType))
    throw new AppError("This file type has no preview. Download it instead.", {
      status: 415,
      code: "no_preview",
    });
  const url = await storage().createDownloadUrl({
    key: file.storageKey,
    filename: file.filename,
    contentType: file.mimeType,
    expiresIn: 60,
    inline: preview,
  });
  await audit({
    action: preview ? "file.preview" : "file.download",
    actorId: actor.user.id,
    workspaceId: workspaceId ?? file.workspaceId,
    resource: `file:${file.id}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
  return { url, expiresInSeconds: 60, filename: file.filename, mimeType: file.mimeType };
}
