import { readFileSync, renameSync, writeFileSync } from "node:fs";

/** Small settings file. Written to a temporary file first, so a crash cannot leave half a file. */
export function openStore(path, defaults) {
  let data = { ...defaults };
  try {
    const saved = JSON.parse(readFileSync(path, "utf8"));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) data = { ...defaults, ...saved };
  } catch {
    // Missing or damaged: start with the defaults
  }
  return {
    get: (key) => data[key],
    set(key, value) {
      data = { ...data, [key]: value };
      try {
        writeFileSync(`${path}.tmp`, JSON.stringify(data, null, 2));
        renameSync(`${path}.tmp`, path);
      } catch {
        // For example a full disk. Remembering a window position is not worth an error message.
      }
    },
  };
}
