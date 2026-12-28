import { MAX_UPLOAD_BYTES } from "../../lib/file-types";

// Upload policy shared by every driver. Pure functions, no server-only imports (unit-testable).
export const MAX_BYTES = MAX_UPLOAD_BYTES;

const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
// mime -> magic-byte signature (null = text, validated as "no NUL bytes")
export const ALLOWED_TYPES = {
  "application/pdf": { ext: "pdf", sig: [0x25, 0x50, 0x44, 0x46] },
  "image/png": { ext: "png", sig: [0x89, 0x50, 0x4e, 0x47] },
  "image/jpeg": { ext: "jpg", sig: [0xff, 0xd8, 0xff] },
  "image/webp": { ext: "webp", riff: "WEBP" },
  "application/msword": { ext: "doc", sig: OLE },
  "application/vnd.ms-excel": { ext: "xls", sig: OLE },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", sig: ZIP },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: "xlsx", sig: ZIP },
  "text/csv": { ext: "csv", sig: null },
  "text/plain": { ext: "txt", sig: null },
};

/** Does the first bytes of the object match the declared type? */
export function matchesMagic(mimeType, head) {
  const rule = ALLOWED_TYPES[mimeType];
  if (!rule) return false;
  if (rule.riff) {
    return (
      head.length >= 12 &&
      head.subarray(0, 4).toString("latin1") === "RIFF" &&
      head.subarray(8, 12).toString("latin1") === rule.riff
    );
  }
  if (rule.sig) return rule.sig.every((b, i) => head[i] === b);
  return !head.includes(0); // text: reject binary
}

const OFFICE_PART = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word/",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xl/",
};
export const ZIP_TAIL_BYTES = 256 * 1024;
export const isOfficeZip = (mimeType) => mimeType in OFFICE_PART;

/**
 * DOCX and XLSX are ZIP files, so the first bytes only prove "some ZIP". The list of contents sits at the
 * end of the file: it must describe a Word or Excel document and must not include macros.
 */
export function matchesOfficeZip(mimeType, tail) {
  const names = tail.toString("latin1");
  return (
    names.includes("[Content_Types].xml") &&
    names.includes(OFFICE_PART[mimeType]) &&
    !/vbaProject/i.test(names)
  );
}

/** Safe display filename: no path parts, control chars or leading dots; bounded length. */
export function safeFilename(name) {
  const base = name
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f"<>|:*?]/g, "")
    .replace(/^\.+/, "")
    .trim();
  return (base || "file").slice(0, 200);
}
