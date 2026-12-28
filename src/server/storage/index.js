import "server-only";
import { cloudinaryDriver } from "./cloudinary";
import { localDriver } from "./local";
import { s3Driver } from "./s3";

/**
 * Storage driver chosen by STORAGE_DRIVER ("local" for development, "s3" or "cloudinary" for production).
 * File CONTENT lives here; file METADATA lives in PostgreSQL (stored_files).
 */
export function storage() {
  const driver = process.env.STORAGE_DRIVER || (process.env.NODE_ENV === "production" ? "s3" : "local");
  if (driver === "s3") return s3Driver;
  if (driver === "cloudinary") return cloudinaryDriver;
  if (process.env.NODE_ENV === "production")
    throw new Error("STORAGE_DRIVER=local is not allowed in production");
  return localDriver;
}
