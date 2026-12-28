/*
 * What this app keeps on the device: IndexedDB, readable only by our own pages, and encrypted on top of that.
 *
 *   keys       one encryption key per person. The browser will use it but never hand it out (not extractable).
 *   snapshots  the copy for reading offline (src/server/modules/offline.js decides what is in it)
 *   ops        changes waiting to be sent, in order
 *   files      the contents of files waiting to be uploaded
 *
 * Deleting a person's key makes anything of theirs left on the disk unreadable. This protects against someone
 * reading the browser's files; it does not protect an unlocked device on which the person is still signed in.
 */
const NAME = "offline-vault";
const STORES = ["keys", "snapshots", "ops", "files"];
let opening;

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open() {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      for (const s of STORES)
        r.result
          .createObjectStore(s, { keyPath: s === "keys" || s === "snapshots" ? "userId" : "id" })
          .createIndex("userId", "userId");
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

/** Run `work` in one transaction and wait until it is really on disk. */
async function transact(stores, mode, work) {
  const db = await open();
  const tx = db.transaction(stores, mode);
  const finished = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  const result = await work((name) => tx.objectStore(name));
  await finished;
  return result;
}
const read = (store, key) => transact([store], "readonly", (s) => done(s(store).get(key)));

/** Can this browser keep things safely? Encryption needs HTTPS; private windows may block storage. */
export const canStore = () =>
  typeof indexedDB !== "undefined" && Boolean(globalThis.crypto?.subtle && globalThis.crypto.randomUUID);

async function keyFor(userId) {
  const saved = await read("keys", userId);
  if (saved) return saved.key;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  return transact(["keys"], "readwrite", async (s) => {
    const winner = await done(s("keys").get(userId)); // another tab may have been faster
    if (winner) return winner.key;
    await done(s("keys").put({ userId, key }));
    return key;
  });
}
async function lock(userId, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFor(userId), bytes) };
}
const unlock = async (userId, { iv, data }) =>
  crypto.subtle.decrypt({ name: "AES-GCM", iv }, await keyFor(userId), data);
const lockJson = (userId, value) => lock(userId, new TextEncoder().encode(JSON.stringify(value)));
const unlockJson = async (userId, box) => JSON.parse(new TextDecoder().decode(await unlock(userId, box)));

// ---- The copy for reading offline ----
export const SNAPSHOT_LIFE_MS = 3 * 24 * 3600_000;

export async function saveSnapshot(userId, savedAt, data) {
  const box = await lockJson(userId, data);
  await transact(["snapshots"], "readwrite", (s) => done(s("snapshots").put({ userId, savedAt, ...box })));
}
/** { savedAt, data } or null. A copy older than three days is deleted instead of shown. */
export async function loadSnapshot(userId, now = Date.now()) {
  const row = await read("snapshots", userId);
  if (!row) return null;
  const age = now - Date.parse(row.savedAt);
  if (!(age < SNAPSHOT_LIFE_MS)) {
    await removeSnapshot(userId);
    return null;
  }
  try {
    return { savedAt: row.savedAt, data: await unlockJson(userId, row) };
  } catch {
    await removeSnapshot(userId); // unreadable: damaged, or its key is gone
    return null;
  }
}
export const removeSnapshot = (userId) =>
  transact(["snapshots"], "readwrite", (s) => done(s("snapshots").delete(userId)));

// ---- Changes waiting to be sent ----
/** op: { id, userId, at, state, attempts, error, content }. Only `content` says what it is, so it is encrypted. */
export async function saveOp({ content, ...op }, file) {
  const box = await lockJson(op.userId, content);
  const sealedFile = file && (await lock(op.userId, await file.arrayBuffer()));
  await transact(["ops", "files"], "readwrite", async (s) => {
    if (sealedFile) await done(s("files").put({ id: op.id, userId: op.userId, ...sealedFile }));
    await done(s("ops").put({ ...op, ...box }));
  });
}
/** Save changes to a waiting op, unless it was removed in the meantime. */
export async function updateOp({ content, ...op }) {
  const box = await lockJson(op.userId, content);
  await transact(["ops"], "readwrite", async (s) => {
    if (await done(s("ops").get(op.id))) await done(s("ops").put({ ...op, ...box }));
  });
}
const rowsOf = (store, userId) =>
  transact([store], "readonly", (s) => done(s(store).index("userId").getAll(userId)));

/** This person's waiting changes, oldest first. */
export async function listOps(userId) {
  const rows = (await rowsOf("ops", userId)).sort((a, b) => a.at - b.at);
  return Promise.all(
    rows.map(async ({ iv, data, ...op }) => ({ ...op, content: await unlockJson(userId, { iv, data }) })),
  );
}
export async function loadFile(userId, id) {
  const row = await read("files", id);
  return row ? unlock(userId, row) : null;
}
export const removeOp = (id) =>
  transact(["ops", "files"], "readwrite", (s) =>
    Promise.all([done(s("ops").delete(id)), done(s("files").delete(id))]),
  );

// ---- Cleaning up ----
/** Delete everything kept for one person, the key included. */
export const wipe = (userId) =>
  transact(STORES, "readwrite", async (s) => {
    for (const name of ["ops", "files"])
      for (const id of await done(s(name).index("userId").getAllKeys(userId))) s(name).delete(id);
    s("snapshots").delete(userId);
    await done(s("keys").delete(userId));
  });

const FORGOTTEN_MS = 14 * 24 * 3600_000;
/**
 * Someone signed in on this device. Nobody else's copy stays, but another person's unsent changes do (they
 * cannot be read or sent by anyone else), until they are two weeks old.
 */
export async function claimDevice(userId, now = Date.now()) {
  const people = (await transact(["keys"], "readonly", (s) => done(s("keys").getAllKeys()))).filter(
    (id) => id !== userId,
  );
  for (const id of people) {
    const waiting = await rowsOf("ops", id);
    if (waiting.some((o) => now - o.at < FORGOTTEN_MS)) await removeSnapshot(id);
    else await wipe(id);
  }
}
