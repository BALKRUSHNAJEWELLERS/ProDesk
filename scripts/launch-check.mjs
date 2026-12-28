// Is this installation ready for real people? Asks the real services, changes nothing that stays.
//
//   node scripts/launch-check.mjs                 settings, database, storage, email, scanner, backups, public site
//   node scripts/launch-check.mjs --mail you@…    also sends one test email
//
// FAIL: do not open to the public. WARN: decide on purpose. Exit code 1 when anything fails.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { parseArgs } from "node:util";
import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v2 as cloudinary } from "cloudinary";
import nodemailer from "nodemailer";
import pg from "pg";

const { values: args } = parseArgs({ options: { mail: { type: "string" } } });
const e = process.env;
const app = (e.APP_URL ?? "").replace(/\/$/, "");
const HOUR = 3600_000;
const counts = { ok: 0, WARN: 0, FAIL: 0 };
const say = (level, what, hint) => {
  counts[level]++;
  console.log(`${level.padEnd(5)} ${what}${hint && level !== "ok" ? `\n      ${hint}` : ""}`);
};
const must = (good, what, hint) => say(good ? "ok" : "FAIL", what, hint);
const should = (good, what, hint) => say(good ? "ok" : "WARN", what, hint);
/** Runs one group; a group that cannot run at all is a failure. */
async function group(title, fn) {
  console.log(`\n${title}`);
  try {
    await fn();
  } catch (err) {
    say("FAIL", `${title}: could not be checked`, String(err.message || err.code || err).slice(0, 300));
  }
}
const get = (url, options) =>
  fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000), ...options });

await group("Settings", () => {
  must(/^https:\/\/[^/]+$/.test(app), "APP_URL is an https address", "For example https://app.example.com");
  must((e.SESSION_SECRET ?? "").length >= 32 && !/dev-only/i.test(e.SESSION_SECRET), "SESSION_SECRET is set");
  must(
    ["s3", "cloudinary"].includes(e.STORAGE_DRIVER),
    "Files go to storage outside this server",
    "Set STORAGE_DRIVER=s3 with S3_*, or STORAGE_DRIVER=cloudinary with CLOUDINARY_*",
  );
  must(
    e.SMTP_URL && e.MAIL_FROM,
    "Email is set up",
    "Without it nobody can confirm an address or reset a password",
  );
  must(e.CLAMAV_HOST, "Uploads are scanned for viruses", "Set CLAMAV_HOST");
  should(
    e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY,
    "Push messages are set up",
    "npx web-push generate-vapid-keys",
  );
  should(e.ALERT_WEBHOOK_URL, "Server errors are reported to someone", "Set ALERT_WEBHOOK_URL");
});

await group("Database", async () => {
  const db = new pg.Client({ connectionString: e.DATABASE_URL, connectionTimeoutMillis: 10_000 });
  await db.connect();
  try {
    const one = async (sql) => (await db.query(sql)).rows[0];
    const { v } = await one("select current_setting('server_version_num')::int as v");
    must(v >= 150000, `PostgreSQL ${Math.floor(v / 10000)}`);
    const { bad } = await one(
      `select count(*)::int as bad from _prisma_migrations where finished_at is null and rolled_back_at is null`,
    );
    must(!bad, "All database changes are complete", "npx prisma migrate status");
    const n = await one(`select
      (select count(*)::int from users where role = 'SUPER_ADMIN' and status = 'ACTIVE') as admins,
      (select count(*)::int from users where email like '%@demo.invalid') as demo,
      (select count(*)::int from services where "isActive") as services`);
    must(n.admins > 0, `Administrators: ${n.admins}`, "npm run admin:create");
    must(
      !n.demo,
      "No demo accounts",
      `${n.demo} accounts end in @demo.invalid. Start with an empty database`,
    );
    must(n.services > 0, `Services on offer: ${n.services}`, "npm run db:catalogue");
    const contact = await one(`select value from platform_settings where key = 'contactEmail'`);
    should(contact?.value, "A contact email is published", "Administration, Settings");
  } finally {
    await db.end();
  }
});

const s3 = (p) =>
  new S3Client({
    region: e[`${p}REGION`] || "ap-south-1",
    endpoint: e[`${p}ENDPOINT`] || undefined,
    forcePathStyle: Boolean(e[`${p}ENDPOINT`]),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: e[`${p}ACCESS_KEY_ID`]
      ? { accessKeyId: e[`${p}ACCESS_KEY_ID`], secretAccessKey: e[`${p}SECRET_ACCESS_KEY`] }
      : undefined,
  });

if (e.STORAGE_DRIVER === "s3")
  await group("Document storage", async () => {
    const client = s3("S3_");
    const at = { Bucket: e.S3_BUCKET, Key: `launch-check/${randomUUID()}` };
    const text = "launch check";
    const headers = { "content-type": "text/plain" };
    const put = await getSignedUrl(
      client,
      new PutObjectCommand({ ...at, ContentType: "text/plain", ContentLength: text.length }),
      { expiresIn: 60, unhoistableHeaders: new Set(["content-length"]) },
    );
    const sent = await get(put, { method: "PUT", headers, body: text });
    must(sent.ok, "A file can be sent with an upload link", `The storage answered ${sent.status}`);
    if (!sent.ok) return;
    try {
      const link = await getSignedUrl(client, new GetObjectCommand(at), { expiresIn: 60 });
      const back = await get(link);
      must(back.ok && (await back.text()) === text, "It can be read with a download link");
      const open = await get(link.split("?")[0]);
      must(
        !open.ok,
        "Nobody can read it without a link",
        "The bucket is PUBLIC. Block all public access now",
      );
      const cors = async (origin) =>
        (
          await get(put, {
            method: "OPTIONS",
            headers: {
              origin,
              "access-control-request-method": "PUT",
              "access-control-request-headers": "content-type",
            },
          })
        ).headers.get("access-control-allow-origin");
      must(
        [app, "*"].includes(await cors(app)),
        "Browsers on this site may upload (CORS)",
        `Allow PUT and GET from ${app}`,
      );
      const other = await cors("https://elsewhere.example");
      should(
        !other || other === app,
        "Browsers on other sites may not",
        "Name only this site in the CORS rule",
      );
    } finally {
      await client.send(new DeleteObjectCommand(at));
    }
    const versions = await client
      .send(new GetBucketVersioningCommand({ Bucket: e.S3_BUCKET }))
      .then((r) => r.Status === "Enabled")
      .catch(() => false);
    should(versions, "Deleted files can be recovered (versioning)", "Not on, or this key may not ask");
  });

if (e.STORAGE_DRIVER === "cloudinary")
  await group("Document storage", async () => {
    cloudinary.config({
      cloud_name: e.CLOUDINARY_CLOUD_NAME,
      api_key: e.CLOUDINARY_API_KEY,
      api_secret: e.CLOUDINARY_API_SECRET,
      secure: true,
    });
    const { cloud_name, api_key, api_secret } = cloudinary.config();
    must(cloud_name && api_key && api_secret, "The Cloudinary account is named in the settings");
    if (!(cloud_name && api_key && api_secret)) return;
    const raw = { resource_type: "raw", type: "authenticated" };
    const key = `launch-check/${randomUUID()}`;
    const text = "launch check";
    const expiry = (seconds) => Math.floor(Date.now() / 1000) + seconds;
    const link = (seconds = 60, attachment = false) =>
      cloudinary.utils.private_download_url(key, "", { ...raw, attachment, expires_at: expiry(seconds) });

    // The browser's own upload: a signed form, exactly as the app hands it out
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: key, type: "authenticated", timestamp };
    const form = new FormData();
    for (const [name, value] of Object.entries(params)) form.append(name, String(value));
    form.append("api_key", api_key);
    form.append("signature", cloudinary.utils.api_sign_request(params, api_secret));
    form.append("file", new Blob([text], { type: "text/plain" }), "launch-check.txt");
    const sent = await get(`https://api.cloudinary.com/v1_1/${cloud_name}/raw/upload`, {
      method: "POST",
      body: form,
    });
    must(sent.ok, "A file can be sent with an upload link", `Cloudinary answered ${sent.status}`);
    if (!sent.ok) return;
    const uploaded = await sent.json();
    try {
      must(
        uploaded.type === "authenticated",
        "It is stored privately",
        `It landed as "${uploaded.type}". The app moves it, but it is briefly reachable at ${uploaded.secure_url}`,
      );
      if (uploaded.type !== "authenticated")
        await cloudinary.uploader.rename(key, key, { ...raw, type: uploaded.type, to_type: "authenticated" });

      const found = await cloudinary.api.resource(key, raw).catch(() => null);
      must(found?.bytes === text.length, "Its size can be read back");

      const back = await get(link());
      must(back.ok && (await back.text()) === text, "It can be read with a download link");

      const open = await get(uploaded.secure_url.replace("/upload/", "/authenticated/"));
      must(!open.ok, "Nobody can read it without a link", "This asset is PUBLIC");

      const stale = await get(
        cloudinary.utils.private_download_url(key, "", { ...raw, expires_at: expiry(-60) }),
      );
      must(!stale.ok, "A link stops working once it is old", "Expiry is being ignored");

      const part = await get(link(), { headers: { Range: "bytes=0-3" } });
      should(
        part.status === 206,
        "Part of a file can be read on its own",
        "Cloudinary sends whole files; the app reads the whole file to check its type",
      );

      const copy = `${key}-sealed`;
      const copied = await cloudinary.uploader
        .upload(link(300), { public_id: copy, ...raw, overwrite: true })
        .then(() => true)
        .catch(() => false);
      should(
        copied,
        "A file can be copied before it is checked",
        "Cloudinary refused the copy; the app moves the file instead, so a failed scan cannot be retried",
      );
      if (copied) await cloudinary.uploader.destroy(copy, { ...raw, invalidate: true });

      const named = await get(link(60, "statement.txt"));
      should(
        named.ok && /statement\.txt/.test(named.headers.get("content-disposition") ?? ""),
        "A download keeps the file's own name",
        "Downloads will be named after the stored id instead",
      );
    } finally {
      await cloudinary.uploader.destroy(key, { ...raw, invalidate: true }).catch(() => {});
    }
  });

if (e.SMTP_URL)
  await group("Email", async () => {
    const mail = nodemailer.createTransport(e.SMTP_URL, { connectionTimeout: 10_000 });
    await mail.verify();
    say("ok", "The mail server accepts the sign-in");
    if (args.mail) {
      await mail.sendMail({
        from: e.MAIL_FROM,
        to: args.mail,
        subject: "Launch check",
        text: "Email works. Look at the headers: SPF, DKIM and DMARC should all say pass.",
      });
      say("ok", "A test email is on its way: check that it is not in the spam folder");
    }
  });

if (e.CLAMAV_HOST)
  await group("Virus scanner", async () => {
    const answer = await new Promise((resolve, reject) => {
      const s = net.connect({ host: e.CLAMAV_HOST, port: Number(e.CLAMAV_PORT) || 3310 });
      let text = "";
      s.setTimeout(20_000, () => s.destroy(new Error("no answer")));
      s.on("error", reject);
      s.on("data", (d) => (text += d));
      s.on("end", () => resolve(text));
      // The harmless text every scanner is made to recognise; in two halves, so this file is not taken for a virus
      const sample = Buffer.from(
        "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR" + "-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
      );
      const size = Buffer.alloc(4);
      size.writeUInt32BE(sample.length);
      s.write(Buffer.concat([Buffer.from("zINSTREAM\0"), size, sample, Buffer.alloc(4)]));
    });
    must(/FOUND/.test(answer), "It recognises the test virus", `It said: ${answer.slice(0, 100)}`);
  });

await group("Backups", async () => {
  if (!e.BACKUP_S3_BUCKET)
    return say("FAIL", "Backups are not set up", "Set BACKUP_* or use your provider's backups");
  must(
    Buffer.from(e.BACKUP_KEY ?? "", "base64").length === 32,
    "BACKUP_KEY is a proper key",
    "openssl rand -base64 32",
  );
  must(e.BACKUP_S3_BUCKET !== e.S3_BUCKET, "They are kept in a bucket of their own");
  const { Contents = [] } = await s3("BACKUP_S3_").send(
    new ListObjectsV2Command({ Bucket: e.BACKUP_S3_BUCKET, Prefix: "database/" }),
  );
  const newest = Math.max(0, ...Contents.map((o) => o.LastModified.getTime()));
  must(
    Date.now() - newest < 30 * HOUR,
    "The newest is less than 30 hours old",
    "node scripts/backup.mjs run",
  );
  should(e.BACKUP_PING_URL, "Someone is told when they stop", "Set BACKUP_PING_URL");
});

await group("Public site", async () => {
  const health = await get(`${app}/api/health`);
  must(health.ok, "Server, database and background jobs are up", (await health.text()).slice(0, 200));
  const home = await get(`${app}/`);
  const h = (name) => home.headers.get(name) ?? "";
  must(/default-src/.test(h("content-security-policy")), "Security headers are sent");
  must(/max-age=\d{7,}/.test(h("strict-transport-security")), "Browsers are told to use only https");
  if (app.startsWith("https:")) {
    const plain = await get(`${app.replace("https:", "http:")}/`).catch(() => null);
    must(!plain || [301, 302, 307, 308].includes(plain.status), "http leads to https");
  }
  for (const [path, want] of [
    ["/design-system", 404],
    ["/dev/outbox", 404],
    ["/api/admin/users", 401],
    ["/api/clients", 401],
    ["/manifest.webmanifest", 200],
    ["/sw.js", 200],
    ["/sitemap.xml", 200],
  ]) {
    const { status } = await get(app + path);
    must(status === want, `${path} answers ${want}`, `It answered ${status}`);
  }
  for (const page of ["privacy", "terms"]) {
    const text = await (await get(`${app}/${page}`)).text();
    must(
      !/placeholder/i.test(text),
      `The ${page} page has its real text`,
      "Have it written by a lawyer first",
    );
  }
  const updates = e.UPDATE_URL ?? app.replace("https://", "https://downloads.") + "/desktop";
  const feed = await get(`${updates}/latest.yml`).catch(() => null);
  should(
    feed?.ok,
    "The Windows app and its updates can be downloaded",
    `Nothing at ${updates}/latest.yml yet`,
  );
});

console.log(`\n${counts.ok} ok, ${counts.WARN} warnings, ${counts.FAIL} failures`);
console.log(counts.FAIL ? "NOT ready for the public." : "Ready, as far as a program can tell.");
process.exit(counts.FAIL ? 1 : 0);
