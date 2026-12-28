// Encrypted database backups in S3-compatible storage.
//
//   node scripts/backup.mjs run              make one now
//   node scripts/backup.mjs daily            make one at start if the newest is older than 20 h, then every night
//   node scripts/backup.mjs list
//   node scripts/backup.mjs restore <name|latest> <target database URL>     into an EMPTY database
//
// Settings: DATABASE_URL, BACKUP_S3_*, BACKUP_KEY (32 bytes, base64), BACKUP_KEEP_DAYS, BACKUP_PING_URL.
// File format: "PDB1", 12 bytes IV, AES-256-GCM data, 16 bytes tag. Needs pg_dump and pg_restore on the PATH.
import "dotenv/config";
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const MAGIC = Buffer.from("PDB1");
const PREFIX = "database/";
const HOUR = 3600_000;
const e = process.env;
const need = (name) => e[name] || fail(`Set ${name}`);
function fail(message) {
  throw new Error(message);
}
const log = (msg, extra) => console.log(JSON.stringify({ time: new Date().toISOString(), msg, ...extra }));
const key = () => {
  const k = Buffer.from(need("BACKUP_KEY"), "base64");
  return k.length === 32 ? k : fail("BACKUP_KEY must be 32 bytes in base64: openssl rand -base64 32");
};
const Bucket = () => need("BACKUP_S3_BUCKET");
let client;
const s3 = () =>
  (client ??= new S3Client({
    region: e.BACKUP_S3_REGION || "ap-south-1",
    endpoint: e.BACKUP_S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(e.BACKUP_S3_ENDPOINT),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: need("BACKUP_S3_ACCESS_KEY_ID"),
      secretAccessKey: need("BACKUP_S3_SECRET_ACCESS_KEY"),
    },
  }));

/** Connection details go through the environment: command lines are visible to every process. */
function pg(url) {
  const u = new URL(url);
  return {
    ...e,
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(u.searchParams.get("sslmode") && { PGSSLMODE: u.searchParams.get("sslmode") }),
  };
}
function run(command, args, env, stdout = "ignore") {
  const child = spawn(command, args, { env, stdio: ["ignore", stdout, "pipe"] });
  let errors = "";
  child.stderr.on("data", (d) => (errors = (errors + d).slice(-2000)));
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code ? reject(new Error(`${command} failed (${code}): ${errors}`)) : resolve(),
    );
  });
  return { child, done };
}
async function inTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), "backup-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function list() {
  const all = [];
  let ContinuationToken;
  do {
    const r = await s3().send(
      new ListObjectsV2Command({ Bucket: Bucket(), Prefix: PREFIX, ContinuationToken }),
    );
    all.push(
      ...(r.Contents ?? []).map((o) => ({
        name: o.Key.slice(PREFIX.length),
        at: o.LastModified,
        size: o.Size,
      })),
    );
    ContinuationToken = r.NextContinuationToken;
  } while (ContinuationToken);
  return all.sort((a, b) => a.name.localeCompare(b.name)); // names start with the time
}

async function backup() {
  const started = Date.now();
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}.dump.enc`;
  const size = await inTemp(async (dir) => {
    const file = join(dir, name);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(), iv);
    const out = createWriteStream(file, { mode: 0o600 });
    out.write(Buffer.concat([MAGIC, iv]));
    // Without the short-lived rows: sign-ins and one-time links must not come back to life with a restore
    const skip = ["sessions", "auth_tokens", "rate_limit_buckets"].map(
      (t) => `--exclude-table-data=public.${t}`,
    );
    const dump = run(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-acl", ...skip],
      pg(need("DATABASE_URL")),
      "pipe",
    );
    await Promise.all([pipeline(dump.child.stdout, cipher, out, { end: false }), dump.done]);
    await new Promise((resolve, reject) =>
      out.end(cipher.getAuthTag(), (err) => (err ? reject(err) : resolve())),
    );
    const { size: ContentLength } = await stat(file);
    if (ContentLength < 5000) fail("The dump is suspiciously small");
    await s3().send(
      new PutObjectCommand({
        Bucket: Bucket(),
        Key: PREFIX + name,
        Body: createReadStream(file),
        ContentLength,
      }),
    );
    return ContentLength;
  });
  // Remove old ones only after a good new one, and never the last three
  const keepAfter = Date.now() - (Number(e.BACKUP_KEEP_DAYS) || 35) * 24 * HOUR;
  const old = (await list()).slice(0, -3).filter((b) => b.at.getTime() < keepAfter);
  for (let i = 0; i < old.length; i += 1000)
    await s3().send(
      new DeleteObjectsCommand({
        Bucket: Bucket(),
        Delete: { Objects: old.slice(i, i + 1000).map((b) => ({ Key: PREFIX + b.name })) },
      }),
    );
  if (e.BACKUP_PING_URL) await fetch(e.BACKUP_PING_URL).catch(() => {});
  log("backup made", { name, size, removed: old.length, ms: Date.now() - started });
}

async function restore(which, target) {
  if (!which || !target) fail("Usage: restore <name|latest> <target database URL>");
  const all = await list();
  const found = which === "latest" ? all.at(-1) : all.find((b) => b.name === which);
  if (!found) fail("No such backup");
  await inTemp(async (dir) => {
    const sealed = join(dir, "sealed");
    const plain = join(dir, "plain");
    const { Body } = await s3().send(new GetObjectCommand({ Bucket: Bucket(), Key: PREFIX + found.name }));
    await pipeline(Body, createWriteStream(sealed, { mode: 0o600 }));
    const { size } = await stat(sealed);
    const fh = await open(sealed);
    const head = Buffer.alloc(16);
    const tag = Buffer.alloc(16);
    await fh.read(head, 0, 16, 0);
    await fh.read(tag, 0, 16, size - 16);
    await fh.close();
    if (!head.subarray(0, 4).equals(MAGIC)) fail("This is not a backup file");
    const decipher = createDecipheriv("aes-256-gcm", key(), head.subarray(4)).setAuthTag(tag);
    // Decrypt all of it first: a damaged or foreign file fails here, before the database is touched
    await pipeline(
      createReadStream(sealed, { start: 16, end: size - 17 }),
      decipher,
      createWriteStream(plain, { mode: 0o600 }),
    ).catch(() => fail("The backup is damaged, or BACKUP_KEY is not the key it was made with"));
    const env = pg(target);
    await run(
      "pg_restore",
      ["--no-owner", "--no-acl", "--exit-on-error", "--single-transaction", "-d", env.PGDATABASE, plain],
      env,
    ).done;
  });
  log("backup restored", { name: found.name, database: new URL(target).pathname.slice(1) });
}

async function daily() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = (await list().catch(() => [])).at(-1)?.at.getTime() ?? 0;
  for (;;) {
    // 21:30 UTC is 3 in the morning in India
    const night = new Date().getUTCHours() === 21 && new Date().getUTCMinutes() >= 30;
    if (Date.now() - last > (night ? 20 : 26) * HOUR)
      try {
        await backup();
        last = Date.now();
      } catch (err) {
        log("backup FAILED", { level: "error", err: err.message });
        const text = `Database backup failed: ${err.message.slice(0, 300)}`;
        if (e.ALERT_WEBHOOK_URL)
          await fetch(e.ALERT_WEBHOOK_URL, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text }),
          }).catch(() => {});
        await wait(HOUR);
      }
    await wait(5 * 60_000);
  }
}

const [command, ...args] = process.argv.slice(2);
const commands = { run: backup, daily, restore, list: async () => console.table(await list()) };
try {
  await (commands[command] ?? (() => fail("Use: run | daily | list | restore <name|latest> <database URL>")))(
    ...args,
  );
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
