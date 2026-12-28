import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Works with AWS S3 and S3-compatible stores (Cloudflare R2, MinIO). The bucket must be PRIVATE
// (block all public access) with default encryption enabled; this driver never creates public URLs.
let client;
function s3() {
  client ??= new S3Client({
    region: process.env.S3_REGION || "ap-south-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    // By default the library puts the checksum of an empty body into upload links, and S3 then refuses the file
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: process.env.S3_ACCESS_KEY_ID
      ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
      : undefined,
  });
  return client;
}
const Bucket = () => process.env.S3_BUCKET;

export const s3Driver = {
  name: "s3",
  async createUploadUrl({ key, contentType, size, expiresIn = 300 }) {
    // ContentLength is part of the signature, so the client cannot upload a different size.
    const cmd = new PutObjectCommand({
      Bucket: Bucket(),
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    });
    const url = await getSignedUrl(s3(), cmd, { expiresIn, unhoistableHeaders: new Set(["content-length"]) });
    return { url, method: "PUT", headers: { "Content-Type": contentType } };
  },
  async createDownloadUrl({ key, filename, contentType, expiresIn = 60, inline = false }) {
    const cmd = new GetObjectCommand({
      Bucket: Bucket(),
      Key: key,
      ResponseContentType: contentType,
      ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
    return getSignedUrl(s3(), cmd, { expiresIn });
  },
  async head(key) {
    try {
      const r = await s3().send(new HeadObjectCommand({ Bucket: Bucket(), Key: key }));
      return { size: r.ContentLength };
    } catch {
      return null;
    }
  },
  async readHead(key, bytes = 16) {
    const r = await s3().send(
      new GetObjectCommand({ Bucket: Bucket(), Key: key, Range: `bytes=0-${bytes - 1}` }),
    );
    return Buffer.from(await r.Body.transformToByteArray());
  },
  async readTail(key, bytes) {
    const r = await s3().send(new GetObjectCommand({ Bucket: Bucket(), Key: key, Range: `bytes=-${bytes}` }));
    return Buffer.from(await r.Body.transformToByteArray());
  },
  /** The whole object, in pieces. */
  async stream(key) {
    return (await s3().send(new GetObjectCommand({ Bucket: Bucket(), Key: key }))).Body;
  },
  async copy(from, to) {
    await s3().send(new CopyObjectCommand({ Bucket: Bucket(), CopySource: `${Bucket()}/${from}`, Key: to }));
  },
  async remove(key) {
    await s3().send(new DeleteObjectCommand({ Bucket: Bucket(), Key: key }));
  },
};
