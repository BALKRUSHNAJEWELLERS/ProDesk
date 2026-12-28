import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const globalForPrisma = globalThis;

/** Lazily-created Prisma singleton (survives dev hot reloads). */
export function db() {
  if (!globalForPrisma.__prisma) {
    const { DATABASE_URL: connectionString, DATABASE_POOL_MAX: max = 10 } = env();
    const adapter = new PrismaPg({
      connectionString,
      max,
      connectionTimeoutMillis: 10_000, // a database that is away gives an error, not a page that never loads
      statement_timeout: 30_000, // one runaway query must not hold a connection for ever
    });
    globalForPrisma.__prisma = new PrismaClient({ adapter });
  }
  return globalForPrisma.__prisma;
}
