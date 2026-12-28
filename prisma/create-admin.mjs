// Securely provision a Super Admin. There is deliberately NO public admin sign-up: the register API
// rejects the SUPER_ADMIN role, so the only way to create an administrator is this command, run by
// someone with access to the server and its database.
//
//   ADMIN_EMAIL=you@company.com ADMIN_NAME="Your Name" npm run admin:create
//   (optionally ADMIN_PASSWORD=...; otherwise a strong random password is generated and printed once)
//
// The password is never read from argv (it would land in shell history / process lists).
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.ADMIN_NAME?.trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || name.length < 2) {
  console.error("Set ADMIN_EMAIL and ADMIN_NAME (and optionally ADMIN_PASSWORD, min 12 chars).");
  process.exit(1);
}
let password = process.env.ADMIN_PASSWORD;
let generated = false;
if (!password) {
  password = randomBytes(18).toString("base64url");
  generated = true;
} else if (password.length < 12 || password.length > 128) {
  console.error("ADMIN_PASSWORD must be 12 to 128 characters.");
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  if (await db.user.findUnique({ where: { email } })) {
    console.error("An account with that email already exists. Nothing changed.");
    process.exit(1);
  }
  // Same Argon2id parameters as src/server/auth/password.js
  const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const user = await db.user.create({
    data: { email, name, passwordHash, role: "SUPER_ADMIN", status: "ACTIVE", emailVerifiedAt: new Date() },
  });
  await db.auditLog.create({
    data: {
      action: "admin.provision",
      actorId: null,
      resource: `user:${user.id}`,
      outcome: "allow",
      meta: { via: "cli" },
    },
  });
  console.log(`Super Admin created: ${email}`);
  if (generated) console.log(`Temporary password (shown once, change it after first login): ${password}`);
} finally {
  await db.$disconnect();
}
