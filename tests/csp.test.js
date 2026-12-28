import { expect, it } from "vitest";
import { contentSecurityPolicy, storageOrigin } from "@/lib/csp";
import { config } from "@/proxy";

it("names the storage address exactly as the S3 driver signs it", async () => {
  expect(storageOrigin({})).toBe("");
  expect(storageOrigin({ S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com/", S3_BUCKET: "b" })).toBe(
    "https://acc.r2.cloudflarestorage.com",
  );
  const { s3Driver } = await import("@/server/storage/s3");
  const env = {
    S3_BUCKET: "my-files",
    S3_REGION: "ap-south-1",
    S3_ACCESS_KEY_ID: "test",
    S3_SECRET_ACCESS_KEY: "test",
  };
  Object.assign(process.env, env);
  const url = await s3Driver.createDownloadUrl({
    key: "k",
    filename: "a.pdf",
    contentType: "application/pdf",
  });
  for (const k of Object.keys(env)) delete process.env[k];
  expect(storageOrigin(env)).toBe(new URL(url).origin);
});

it("allows data to go only to our server and the storage", () => {
  const csp = contentSecurityPolicy({ storage: "https://files.example.com" });
  expect(csp).toContain("connect-src 'self' https://files.example.com");
  expect(csp).not.toContain("unsafe-eval");
  expect(csp).not.toMatch(/https:(;| )|\*/);
});

it("covers pages, not the API or files", () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  for (const p of ["/", "/login", "/pro/clients/1", "/professionals/asha"]) expect(re.test(p)).toBe(true);
  for (const p of ["/api/health", "/_next/static/x.js", "/sw.js", "/icons/icon-192.png"])
    expect(re.test(p)).toBe(false);
});
