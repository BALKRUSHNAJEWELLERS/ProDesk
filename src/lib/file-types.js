// The accepted file types: MIME type -> file extensions. The first extension is the usual one.
export const FILE_TYPES = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "application/msword": ["doc"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "text/csv": ["csv"],
  "text/plain": ["txt"],
};
export const ACCEPT = Object.values(FILE_TYPES)
  .flat()
  .map((e) => `.${e}`)
  .join(",");
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // matches the stored_files_size_range DB constraint

const extension = (name) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
export const extensionMatches = (name, mimeType) => FILE_TYPES[mimeType]?.includes(extension(name)) ?? false;

/** Type by extension. Browsers are unreliable here: Windows with Excel reports .csv as an Excel file. */
export const typeFromName = (name) =>
  Object.keys(FILE_TYPES).find((type) => extensionMatches(name, type)) ?? null;

/** Types a browser shows safely by itself. Everything else is download only. */
const PREVIEW = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"]);
export const canPreview = (mimeType) => PREVIEW.has(mimeType);
