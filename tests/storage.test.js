import { describe, it, expect } from "vitest";
import { ALLOWED_TYPES, matchesMagic, safeFilename } from "@/server/storage/rules";

const bytes = (...b) => Buffer.from(b);

describe("upload rules", () => {
  it("accepts real signatures and rejects mismatches", () => {
    expect(matchesMagic("application/pdf", Buffer.from("%PDF-1.7"))).toBe(true);
    expect(matchesMagic("application/pdf", bytes(0x4d, 0x5a, 0x90))).toBe(false); // Windows executable
    expect(matchesMagic("image/png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d))).toBe(true);
    expect(matchesMagic("image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(matchesMagic("image/png", bytes(0xff, 0xd8, 0xff))).toBe(false);
    expect(
      matchesMagic(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes(0x50, 0x4b, 0x03, 0x04),
      ),
    ).toBe(true);
    expect(matchesMagic("image/webp", Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 "))).toBe(true);
    expect(matchesMagic("image/webp", Buffer.from("RIFF\x10\x00\x00\x00WAVEfmt "))).toBe(false);
  });
  it("text types must not contain binary data and unknown types are refused", () => {
    expect(matchesMagic("text/csv", Buffer.from("a,b\n1,2"))).toBe(true);
    expect(matchesMagic("text/csv", Buffer.from("a,b\x00\x01\x02"))).toBe(false);
    expect(matchesMagic("application/x-msdownload", bytes(0x4d, 0x5a))).toBe(false);
    expect(Object.keys(ALLOWED_TYPES)).not.toContain("text/html");
    expect(Object.keys(ALLOWED_TYPES)).not.toContain("image/svg+xml"); // scriptable
    expect(Object.keys(ALLOWED_TYPES)).not.toContain("application/zip");
  });
  it("sanitises filenames", () => {
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("C:\\Users\\x\\secret.pdf")).toBe("secret.pdf");
    expect(safeFilename("..hidden.pdf")).toBe("hidden.pdf");
    expect(safeFilename('a"<b>|c?.pdf')).toBe("abc.pdf");
    expect(safeFilename("")).toBe("file");
    expect(safeFilename("x".repeat(500)).length).toBe(200);
  });
});

describe("S3 driver presigning (offline)", () => {
  it("creates short-lived signed URLs bound to the object and never public ones", async () => {
    process.env.S3_BUCKET = "test-bucket";
    process.env.S3_REGION = "ap-south-1";
    process.env.S3_ACCESS_KEY_ID = "AKIATESTTESTTESTTEST";
    process.env.S3_SECRET_ACCESS_KEY = "secretsecretsecretsecretsecretsecret12";
    const { s3Driver } = await import("@/server/storage/s3");
    const up = await s3Driver.createUploadUrl({
      key: "ws/abc",
      contentType: "application/pdf",
      size: 123,
      expiresIn: 300,
    });
    expect(up.method).toBe("PUT");
    expect(up.url).toContain("X-Amz-Signature=");
    expect(up.url).toContain("X-Amz-Expires=300");
    expect(up.url).toContain("test-bucket");
    // The library would add the checksum of an empty file, and S3 would then refuse every upload
    expect(up.url).not.toMatch(/checksum/i);
    const down = await s3Driver.createDownloadUrl({
      key: "ws/abc",
      filename: "Report 1.pdf",
      contentType: "application/pdf",
      expiresIn: 60,
    });
    expect(down).toContain("X-Amz-Expires=60");
    expect(down).toContain("response-content-disposition=attachment");
  });
});
