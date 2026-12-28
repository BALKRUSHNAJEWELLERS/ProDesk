import "server-only";
import { hash, verify } from "@node-rs/argon2";

// Argon2id (library default algorithm) with OWASP-recommended minimum parameters.
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (plain) => hash(plain, OPTS);

export async function verifyPassword(hashed, plain) {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}

// Verified against when the email is unknown, so response time does not reveal account existence.
let dummy;
export async function dummyVerify(plain) {
  dummy ??= await hashPassword("dummy-password-for-timing");
  await verifyPassword(dummy, plain);
}
