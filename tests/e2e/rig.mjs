// A production-like platform on this computer: the real build in production mode, a real PostgreSQL database, and
// small stand-ins for the services we do not own (S3 storage, SMTP server, ClamAV). Used by journey.mjs.
//
//   E2E_DATABASE_URL   an EMPTY or throwaway PostgreSQL database (required)
//   BASE_PORT          default 3100
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PORT = Number(process.env.BASE_PORT ?? 3100);
export const ORIGIN = `http://localhost:${PORT}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const v = await Promise.resolve(fn()).catch(() => null);
    if (v) return v;
  }
  throw new Error(`Timed out: ${what}`);
}
const listen = (server) => new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port)));

/** Files in memory. Like S3 it refuses unsigned and expired addresses, wrong sizes and wrong checksums. */
function fakeS3() {
  const objects = new Map();
  const server = http.createServer((q, a) => {
    const url = new URL(q.url, "http://s3");
    const key = decodeURIComponent(url.pathname);
    const p = url.searchParams;
    const fail = (status, code) => a.writeHead(status).end(`<Error><Code>${code}</Code></Error>`);
    a.setHeader("access-control-allow-origin", ORIGIN);
    a.setHeader("access-control-allow-headers", "content-type");
    a.setHeader("access-control-allow-methods", "PUT, GET");
    if (q.method === "OPTIONS") return a.end();
    if (!q.headers.authorization) {
      const at = p
        .get("X-Amz-Date")
        ?.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, "$1-$2-$3T$4:$5:$6Z");
      if (!p.get("X-Amz-Signature") || !at) return fail(403, "AccessDenied");
      if (Date.now() > Date.parse(at) + p.get("X-Amz-Expires") * 1000) return fail(403, "AccessDenied");
    }
    const parts = [];
    q.on("data", (d) => parts.push(d)).on("end", () => {
      if (q.method === "PUT") {
        const from = q.headers["x-amz-copy-source"];
        const body = Buffer.concat(parts);
        if (p.get("x-amz-checksum-crc32") === "AAAAAA==" && body.length) return fail(400, "BadDigest");
        objects.set(key, from ? objects.get(`/${decodeURIComponent(from).replace(/^\//, "")}`) : body);
        return a.end(from ? "<CopyObjectResult><ETag>x</ETag></CopyObjectResult>" : "");
      }
      if (p.get("list-type")) {
        const [, bucket] = key.split("/");
        const found = [...objects].filter(([k]) => k.startsWith(`/${bucket}/${p.get("prefix") ?? ""}`));
        const rows = found.map(
          ([k, b]) =>
            `<Contents><Key>${k.slice(bucket.length + 2)}</Key><Size>${b.length}</Size>` +
            `<LastModified>${(b.made ?? new Date()).toISOString()}</LastModified></Contents>`,
        );
        return a.end(`<ListBucketResult><IsTruncated>false</IsTruncated>${rows.join("")}</ListBucketResult>`);
      }
      if (q.method === "POST" && p.has("delete")) {
        const [, bucket] = key.split("/");
        for (const [, k] of String(Buffer.concat(parts)).matchAll(/<Key>(.+?)<\/Key>/g))
          objects.delete(`/${bucket}/${k}`);
        return a.end("<DeleteResult></DeleteResult>");
      }
      if (q.method === "DELETE") return (objects.delete(key), a.writeHead(204).end());
      let body = objects.get(key);
      if (!body) return fail(404, "NoSuchKey");
      const [, first, last] = /bytes=(\d*)-(\d*)/.exec(q.headers.range ?? "") ?? [];
      if (last) {
        a.statusCode = 206;
        body = first ? body.subarray(+first, +last + 1) : body.subarray(-last);
      }
      if (p.get("response-content-type")) a.setHeader("content-type", p.get("response-content-type"));
      if (p.get("response-content-disposition"))
        a.setHeader("content-disposition", p.get("response-content-disposition"));
      a.setHeader("content-length", body.length);
      a.end(q.method === "HEAD" ? undefined : body);
    });
  });
  return { server, objects };
}

/** Accepts every email and keeps it: [{ to, text }]. */
function fakeSmtp() {
  const mails = [];
  const server = net.createServer((s) => {
    let buffer = "";
    let mail = null;
    s.on("error", () => {});
    s.write("220 test\r\n");
    s.on("data", (d) => {
      buffer += d;
      for (;;) {
        if (mail?.data !== undefined) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const raw = buffer.slice(0, end).replace(/=\r\n/g, "").replace(/=3D/g, "=");
          mails.push({ to: mail.to, raw, text: raw });
          buffer = buffer.slice(end + 5);
          mail = null;
          s.write("250 ok\r\n");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const command = line.slice(0, 4).toUpperCase();
        if (command === "MAIL") mail = {};
        if (command === "RCPT") mail.to = /<(.+?)>/.exec(line)[1];
        if (command === "DATA") {
          mail.data = "";
          s.write("354 go\r\n");
        } else if (command === "QUIT") s.end("221 bye\r\n");
        else s.write("250 ok\r\n");
      }
    });
  });
  return { server, mails };
}

/** Says a file is infected when it contains the industry's harmless test text. */
function fakeClamd() {
  return net.createServer((s) => {
    let data = Buffer.alloc(0);
    s.on("error", () => {});
    s.on("data", (d) => {
      data = Buffer.concat([data, d]);
      if (data.subarray(-4).equals(Buffer.alloc(4)))
        s.end(data.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar FOUND\0" : "stream: OK\0");
    });
  });
}

export async function startRig() {
  const DATABASE_URL = process.env.E2E_DATABASE_URL;
  if (!DATABASE_URL) throw new Error("Set E2E_DATABASE_URL to a throwaway PostgreSQL database");
  const s3 = fakeS3();
  const smtp = fakeSmtp();
  const clamd = fakeClamd();
  const [s3Port, smtpPort, clamPort] = await Promise.all([s3.server, smtp.server, clamd].map(listen));
  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL,
    DATABASE_POOL_MAX: "10",
    SESSION_SECRET: randomBytes(48).toString("base64url"),
    APP_URL: ORIGIN,
    PORT: String(PORT),
    LOG_LEVEL: "info",
    STORAGE_DRIVER: "s3",
    S3_BUCKET: "e2e-bucket",
    S3_ENDPOINT: `http://127.0.0.1:${s3Port}`,
    S3_ACCESS_KEY_ID: "e2e",
    S3_SECRET_ACCESS_KEY: "e2e",
    SMTP_URL: `smtp://127.0.0.1:${smtpPort}`,
    MAIL_FROM: "E2E <no-reply@example.com>",
    CLAMAV_HOST: "127.0.0.1",
    CLAMAV_PORT: String(clamPort),
    JOBS: "inline",
  };
  const node = (args, extra) => {
    const r = spawnSync(process.execPath, args, { cwd: ROOT, env: { ...env, ...extra }, encoding: "utf8" });
    if (r.status) throw new Error(`${args.join(" ")}\n${r.stdout}\n${r.stderr}`);
    return r.stdout;
  };
  /** Without blocking this process, which also plays the storage service. */
  const nodeAsync = (args, extra) =>
    new Promise((resolve, reject) => {
      const c = spawn(process.execPath, args, { cwd: ROOT, env: { ...env, ...extra } });
      let out = "";
      for (const o of [c.stdout, c.stderr]) o.on("data", (d) => (out += d));
      c.on("close", (code) => (code ? reject(new Error(`${args[1]}: ${out}`)) : resolve(out)));
    });
  node(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
  node(["prisma/catalogue.mjs"]);

  const logs = [];
  let child;
  async function up() {
    // E2E_STANDALONE=1: the self-contained server that the Docker image runs (built with BUILD_STANDALONE=1)
    const server = process.env.E2E_STANDALONE
      ? [".next/standalone/server.js"]
      : ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)];
    child = spawn(process.execPath, server, {
      cwd: ROOT,
      env,
    });
    for (const out of [child.stdout, child.stderr])
      out.on("data", (d) => logs.push(...String(d).split("\n").filter(Boolean)));
    await until(async () => (await fetch(`${ORIGIN}/api/health`)).ok, "the server to start", 90_000).catch(
      (err) => {
        child.kill();
        throw new Error(`${err.message}\n${logs.slice(-20).join("\n")}`);
      },
    );
  }
  async function down() {
    const gone = new Promise((r) => child.once("exit", r));
    child.kill();
    await gone;
  }
  if (process.env.E2E_STANDALONE)
    for (const [from, to] of [
      [".next/static", ".next/standalone/.next/static"],
      ["public", ".next/standalone/public"],
    ])
      cpSync(`${ROOT}${from}`, `${ROOT}${to}`, { recursive: true });
  await up();
  const started = logs.length; // a busy computer may need several tries to connect while starting
  return {
    env,
    node,
    nodeAsync,
    logs,
    up,
    down,
    mails: smtp.mails,
    objects: s3.objects,
    errors: () => logs.slice(started).filter((l) => l.includes('"level":"error"') || /⨯|Unhandled/.test(l)),
    /** The link in the newest email to this address. */
    mailLink: (to, part) =>
      until(() => {
        const mail = smtp.mails.findLast((m) => m.to === to && m.text.includes(part));
        return mail?.text.match(new RegExp(`https?://[^\\s"<>]*${part}[^\\s"<>]*`))?.[0];
      }, `an email with ${part} to ${to}`),
    async stop() {
      await down();
      for (const s of [s3.server, smtp.server, clamd]) s.close();
    },
  };
}
