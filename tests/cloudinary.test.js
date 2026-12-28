import { afterEach, beforeEach, expect, it } from "vitest";
import { storageOrigin } from "@/lib/csp";

const env = {
  STORAGE_DRIVER: "cloudinary",
  CLOUDINARY_CLOUD_NAME: "demo-cloud",
  CLOUDINARY_API_KEY: "123456789012345",
  CLOUDINARY_API_SECRET: "test-secret",
};

beforeEach(() => Object.assign(process.env, env));
afterEach(() => {
  for (const k of Object.keys(env)) delete process.env[k];
});

it("hands the browser a signed form to post the file to", async () => {
  const { cloudinaryDriver } = await import("@/server/storage/cloudinary");
  const { v2: cloudinary } = await import("cloudinary");
  const upload = await cloudinaryDriver.createUploadUrl({ key: "w1/abc", contentType: "application/pdf" });
  expect(upload.method).toBe("POST");
  expect(upload.url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/raw/upload");
  // Private, not an ordinary public asset
  expect(upload.fields.type).toBe("authenticated");
  expect(upload.fields.public_id).toBe("w1/abc");
  expect(upload.fields.api_key).toBe(env.CLOUDINARY_API_KEY);
  const { signature, api_key, ...signed } = upload.fields;
  expect(signature).toBe(cloudinary.utils.api_sign_request(signed, env.CLOUDINARY_API_SECRET));
  expect(storageOrigin(env)).toBe(new URL(upload.url).origin);
});

it("gives out download links that stop working, and never a plain delivery address", async () => {
  const { cloudinaryDriver } = await import("@/server/storage/cloudinary");
  const url = new URL(
    cloudinaryDriver.createDownloadUrl({ key: "w1/abc", filename: "pan.pdf", expiresIn: 60 }),
  );
  expect(url.origin).toBe(storageOrigin(env));
  expect(url.pathname).toBe("/v1_1/demo-cloud/raw/download");
  expect(url.searchParams.get("type")).toBe("authenticated");
  expect(url.searchParams.get("signature")).toBeTruthy();
  const expires = Number(url.searchParams.get("expires_at")) - Math.floor(Date.now() / 1000);
  expect(expires).toBeGreaterThan(0);
  expect(expires).toBeLessThanOrEqual(60);
  // A link the browser shows in place must not ask the browser to save the file
  const inline = new URL(cloudinaryDriver.createDownloadUrl({ key: "w1/abc", inline: true }));
  expect(inline.searchParams.get("attachment")).toBe("false");
});

it("the policy lets the browser reach Cloudinary and nowhere else", async () => {
  const { contentSecurityPolicy } = await import("@/lib/csp");
  const csp = contentSecurityPolicy({ storage: storageOrigin(env) });
  expect(csp).toContain("connect-src 'self' https://api.cloudinary.com");
  expect(csp).toContain("default-src 'self'");
});
