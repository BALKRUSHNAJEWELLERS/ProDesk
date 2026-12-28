// Offline support as the screens see it: is it on, is there a connection, what is waiting, and keeping both
// the saved copy and the queue up to date. One instance per tab; tabs tell each other about changes.
import { useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/api-client";
import { desktop } from "@/lib/desktop";
import { enqueue, flush } from "./queue";
import { canStore, claimDevice, listOps, loadSnapshot, removeSnapshot, saveSnapshot, wipe } from "./vault";

const storage = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {}
  },
};
const PERSON = "offline-person"; // { id, kind, workspaceId } of whoever last used the app here with offline on
const choiceKey = (userId) => `offline-copy:${userId}`;

export const isInstalled = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true);

/**
 * May information be kept on this device? On in the installed app, which is somebody's own phone or computer.
 * In a browser tab, which may be a shared computer, only after the person switched it on.
 */
export function offlineAllowed(userId) {
  if (!canStore() || desktop()) return false;
  const choice = storage.get(choiceKey(userId));
  return choice ? choice === "on" : isInstalled();
}

// ---- State shared with the screens ----
const EMPTY = {
  person: null,
  on: false,
  online: true,
  ops: [],
  sending: false,
  needsLogin: false,
  savedAt: null,
};
let state = EMPTY;
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useOfflineState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("offline");
/** Something on the device changed: refresh this tab and tell the others. */
async function changed() {
  await reload();
  channel?.postMessage("changed");
}
async function reload() {
  const { person } = state;
  if (!person) return;
  const ops = await listOps(person.id).catch(() => []);
  if (state.person?.id === person.id) set({ ops });
}

export function savedPerson() {
  try {
    return JSON.parse(storage.get(PERSON));
  } catch {
    return null;
  }
}

// ---- Reading offline ----
async function refreshCopy() {
  const { person } = state;
  if (!person || !state.on) return;
  try {
    const s = await api("/api/offline", {
      background: true,
      userId: person.id,
      workspaceId: person.workspaceId,
    });
    // Signed out or switched off while the answer was on its way: it must not bring the copy back
    const wanted = () => state.on && state.person?.id === person.id;
    if (!wanted()) return;
    await saveSnapshot(person.id, s.savedAt, s.data);
    if (!wanted()) return void (await removeSnapshot(person.id));

    set({ online: true, needsLogin: false, savedAt: s.savedAt });
  } catch (e) {
    if (e.status === 0) set({ online: false });
    // Signed out, suspended or removed from the practice: the right to read this is gone, so the copy goes too
    if (e.status === 401 || e.status === 403) {
      await removeSnapshot(person.id);
      set({ online: true, needsLogin: e.status === 401, savedAt: null });
    }
  }
}
export const readCopy = (userId) => loadSnapshot(userId).catch(() => null);

// ---- Sending ----
let running = null;
/** Send what is waiting, then renew the copy. Safe to call at any time and from several tabs. */
export function sync({ copy = true } = {}) {
  running ??= (async () => {
    const { person } = state;
    if (!person || !state.on) return 0;
    let sent = 0;
    const work = async (lock) => {
      if (lock === null) return; // another tab is sending
      if (!(await listOps(person.id)).some((o) => o.state === "waiting")) return;
      set({ sending: true });
      const result = await flush(person.id, { onProgress: changed });
      sent = result.sent;
      set({ online: result.stopped !== "offline", needsLogin: result.stopped === "login" });
    };
    try {
      if (navigator.locks) await navigator.locks.request("offline-sync", { ifAvailable: true }, work);
      else await work();
    } catch {
      // Storage trouble: what is waiting stays where it is, and the next run tries again
    } finally {
      set({ sending: false });
    }
    if (copy || sent) await refreshCopy();
    await changed();
    return sent;
  })().finally(() => {
    running = null;
  });
  return running;
}

/**
 * Send a change now or, without a connection, keep it on this device and send it later. Returns
 * { json } or { queued: true }. `queuedBody` adds fields that only make sense when time has passed. Without the
 * second argument the change is never kept.
 */
export async function sendOrQueue({ path, method, body, workspaceId }, later) {
  try {
    return { json: await api(path, { method, body, workspaceId }) };
  } catch (e) {
    if (e.status !== 0 || !state.on || !later) throw e;
    const request = { path, method, workspaceId, body: { ...body, ...later.queuedBody } };
    await add({ label: later.label, request });
    return { queued: true };
  }
}
/** Keep a file and what to do with it until there is a connection. */
export async function queueUpload(file, { label, upload, request }) {
  if (!state.on) throw new ApiError("Cannot reach the server. Check your connection and try again.");
  await add({ label, upload, request }, file);
}
async function add(content, file) {
  await enqueue(state.person.id, content, file);
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear unsent work when space is short
  set({ online: false });
  await changed();
}
export { changed as offlineChanged };

// ---- Starting and stopping ----
const EVERY_MS = 5 * 60_000;
const RETRY_MS = 15_000;

/**
 * Called by every signed-in page. Keeps the copy fresh and sends waiting changes: at once, when the connection
 * returns, when the app comes to the front, and at intervals. `onSent` runs after changes reached the server.
 */
export function startOffline(person, { onSent } = {}) {
  const on = person.kind !== "admin" && offlineAllowed(person.id);
  set({ ...EMPTY, person, on, online: navigator.onLine });
  storage.set(PERSON, on ? JSON.stringify(person) : null);
  if (canStore()) claimDevice(person.id).catch(() => {});
  if (!on) {
    // Switched off, or an administrator: no copy may stay. Changes that still wait are kept for their owner.
    if (canStore()) removeSnapshot(person.id).catch(() => {});
  }
  return keepInStep(onSent);
}
/** The offline page: the same, for the person whose copy is on this device. */
export function resumeOffline() {
  const person = savedPerson();
  const on = Boolean(person) && offlineAllowed(person.id);
  set({ ...EMPTY, person: on ? person : null, on, online: navigator.onLine });
  return keepInStep();
}

function keepInStep(onSent) {
  let last = 0;
  const run = async () => {
    last = Date.now();
    if (!state.on) return;
    if (await sync().catch(() => 0)) onSent?.();
  };
  const online = () => {
    set({ online: true });
    run();
  };
  const offline = () => set({ online: false });
  const shown = () => document.visibilityState === "visible" && Date.now() - last > 60_000 && run();
  const message = (e) => {
    if (e.data === "changed") reload();
    if (e.data === "stopped") set({ on: false, ops: [], savedAt: null });
  };
  const timer = setInterval(() => {
    const wanted = !state.online || state.ops.some((o) => o.state === "waiting") ? RETRY_MS : EVERY_MS;
    if (document.visibilityState === "visible" && Date.now() - last >= wanted) run();
  }, RETRY_MS);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  document.addEventListener("visibilitychange", shown);
  channel?.addEventListener("message", message);
  reload();
  if (navigator.onLine) run();
  return () => {
    clearInterval(timer);
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
    document.removeEventListener("visibilitychange", shown);
    channel?.removeEventListener("message", message);
  };
}

/** How many changes would be lost by signing out now. */
export const unsentCount = async (userId) =>
  canStore() ? (await listOps(userId).catch(() => [])).length : 0;

/** Delete everything kept on this device for this person: copy, waiting changes, files and key. */
export async function forgetDevice(userId) {
  set({ on: false, ops: [], savedAt: null });
  storage.set(PERSON, null);
  channel?.postMessage("stopped");
  if (canStore()) await wipe(userId);
}
/** The switch in Settings. Turning it off deletes what was kept. */
export async function chooseOffline(userId, on) {
  storage.set(choiceKey(userId), on ? "on" : "off");
  if (!on) return forgetDevice(userId);
  set({ on: offlineAllowed(userId) });
  storage.set(PERSON, state.on ? JSON.stringify(state.person) : null);
  await sync();
}
