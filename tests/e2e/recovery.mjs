// The worst day: the database is gone. Restore last night's backup into an empty one and carry on.
import { randomBytes } from "node:crypto";
import pg from "pg";

const TABLES = ["users", "workspaces", "client_records", "tasks", "documents", "messages", "audit_logs"];

export default async function recovery({ rig, proMail, PASSWORD, person, logIn, go, step, see }) {
  const source = rig.env.DATABASE_URL;
  const target = new URL(source);
  target.pathname += "_restored";
  const name = target.pathname.slice(1);
  const settings = {
    BACKUP_S3_ENDPOINT: rig.env.S3_ENDPOINT,
    BACKUP_S3_BUCKET: "backups",
    BACKUP_S3_ACCESS_KEY_ID: "e2e",
    BACKUP_S3_SECRET_ACCESS_KEY: "e2e",
    BACKUP_KEY: randomBytes(32).toString("base64"),
    BACKUP_KEEP_DAYS: "35",
  };
  const backup = (args, extra) => rig.nodeAsync(["scripts/backup.mjs", ...args], { ...settings, ...extra });
  const sql = async (url, text) => {
    const c = new pg.Client({ connectionString: String(url) });
    await c.connect();
    try {
      return (await c.query(text)).rows;
    } finally {
      await c.end();
    }
  };
  const count = async (url) => {
    const [row] = await sql(
      url,
      `select ${TABLES.map((t) => `(select count(*)::int from ${t}) as ${t}`).join(", ")}`,
    );
    return row;
  };
  const fresh = async () => {
    await sql(source, `drop database if exists "${name}" with (force)`);
    await sql(source, `create database "${name}"`);
  };
  const refused = async (what, fn) => {
    const ok = await fn().then(
      () => true,
      () => false,
    );
    const [{ n }] = await sql(
      target,
      "select count(*)::int as n from information_schema.tables where table_schema = 'public'",
    );
    if (ok || n) throw new Error(`${what}: accepted=${ok}, tables in the target: ${n}`);
  };
  const stored = () => [...rig.objects].filter(([k]) => k.startsWith("/backups/"));

  await step("a backup is encrypted; old ones go, the newest three always stay", async () => {
    const old = Object.assign(Buffer.from("old"), { made: new Date("2026-01-01") });
    for (const n of [1, 2, 3, 4, 5]) rig.objects.set(`/backups/database/2026-01-0${n}.dump.enc`, old);
    await backup(["run"]);
    const kept = stored();
    if (kept.length !== 3) throw new Error(`${kept.length} backups left`);
    const text = kept.at(-1)[1].toString("latin1");
    if (!text.startsWith("PDB1") || text.includes(proMail) || text.includes("CREATE TABLE"))
      throw new Error("not encrypted");
  });

  await step("a wrong key and a damaged file are refused before the database is touched", async () => {
    await fresh();
    await refused("wrong key", () =>
      backup(["restore", "latest", String(target)], { BACKUP_KEY: randomBytes(32).toString("base64") }),
    );
    const [key, good] = stored().at(-1);
    const bad = Buffer.from(good);
    bad[Math.floor(bad.length / 2)] ^= 1;
    rig.objects.set(key, bad);
    await refused("damaged file", () => backup(["restore", "latest", String(target)]));
    rig.objects.set(key, good);
  });

  await step("the platform runs on the restored database with everything in it", async () => {
    await rig.down();
    const before = await count(source);
    await rig.up();
    await backup(["restore", "latest", String(target)]);
    const after = await count(target);
    // The audit log may have grown between the backup and the count
    for (const t of TABLES)
      if (t === "audit_logs" ? after[t] > before[t] || !after[t] : after[t] !== before[t])
        throw new Error(`${t}: ${before[t]} before, ${after[t]} after`);
    const [{ n }] = await sql(target, "select count(*)::int as n from sessions");
    if (n) throw new Error("old sign-ins came back");
    await rig.down();
    rig.env.DATABASE_URL = String(target);
    await rig.up();
    const page = await person("after-restore");
    await logIn(page, proMail, PASSWORD);
    await go(page, "/pro/clients");
    await see(page, "Ravi Patel");
  });

  await step("the launch check finds what is missing here, and nothing else", async () => {
    const out = await rig
      .nodeAsync(["scripts/launch-check.mjs", "--mail", "ops@example.com"], settings)
      .catch((err) => err.message);
    const failures = [...out.matchAll(/^FAIL +(.+)$/gm)].map((m) => m[1]);
    const expected = [
      "APP_URL is an https address",
      "The privacy page has its real text",
      "The terms page has its real text",
    ];
    if (failures.join() !== expected.join()) throw new Error(out);
    if (!rig.mails.some((m) => m.to === "ops@example.com")) throw new Error("no test email");
  });
}
