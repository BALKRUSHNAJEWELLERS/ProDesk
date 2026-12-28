import { createECDH, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

// Uses the real web-push library; only the network call is replaced. The other suites stub the library itself,
// which cannot show that we call it correctly.
let sendPush;
beforeAll(async () => {
  const keys = generateVAPIDKeys();
  vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
  vi.resetModules();
  ({ sendPush } = await import("@/server/push"));
});
afterEach(() => vi.restoreAllMocks());

const browser = createECDH("prime256v1");
const sub = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: browser.generateKeys("base64url"),
  auth: randomBytes(16).toString("base64url"),
};

function answer(statusCode) {
  const seen = {};
  vi.spyOn(https, "request").mockImplementation((options, done) => {
    const req = new EventEmitter();
    seen.options = options;
    req.write = (body) => (seen.body = body);
    req.end = () => {
      const res = Object.assign(new EventEmitter(), { statusCode, headers: {} });
      done(res);
      res.emit("end");
    };
    return req;
  });
  return seen;
}

it("sends an encrypted, signed message to the push service", async () => {
  const seen = answer(201);
  expect(await sendPush(sub, { title: "Appointment confirmed" }, { ttlSeconds: 60 })).toBe(true);
  expect(seen.options).toMatchObject({
    hostname: "fcm.googleapis.com",
    path: "/fcm/send/abc",
    method: "POST",
  });
  expect(seen.options.headers).toMatchObject({ TTL: 60, "Content-Encoding": "aes128gcm" });
  expect(seen.options.headers.Authorization).toMatch(/^vapid t=.+, ?k=.+/);
  expect(seen.body.toString("latin1")).not.toContain("Appointment");
});

it("reports a dead subscription, and throws on other failures so they are retried", async () => {
  answer(410);
  expect(await sendPush(sub, { title: "x" }, { ttlSeconds: 60 })).toBe(false);
  vi.restoreAllMocks();
  answer(500);
  await expect(sendPush(sub, { title: "x" }, { ttlSeconds: 60 })).rejects.toThrow(
    "push service answered 500",
  );
});
