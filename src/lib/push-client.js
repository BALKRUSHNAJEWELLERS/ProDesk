// Browser side of notifications: OS permission, the push subscription, and alerts while the app is open.
import { api } from "./api-client";
import { desktop } from "./desktop";

const ALERTS_KEY = "alerts-for"; // id of the account that asked for alerts in this browser
let me = null; // who is signed in, learned from the server
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null; // storage can be blocked; alerts are simply off then
  }
};
const write = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
};

export const canAlert = () => typeof window !== "undefined" && "Notification" in window;
// The Windows app has no push service; it stays in the tray and raises the alerts itself
const canPush = () => !desktop() && "serviceWorker" in navigator && "PushManager" in window;
const registration = () => (canPush() ? navigator.serviceWorker.getRegistration("/") : undefined);
const subscription = async () => (await registration())?.pushManager.getSubscription();
// Browsers: off until this account asks for alerts. Windows app: on until switched off.
export const alertsOn = () =>
  canAlert() &&
  Notification.permission === "granted" &&
  me !== null &&
  (desktop() ? read(ALERTS_KEY) !== "off" : read(ALERTS_KEY) === me);

const bytes = (base64url) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscribe(publicKey) {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: bytes(publicKey),
  });
  const { endpoint, keys } = sub.toJSON();
  await api("/api/push", { method: "PUT", body: { endpoint, keys }, background: true });
  return sub;
}
const register = () =>
  canPush() && navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });

/**
 * What this browser does now: { support, permission, on, push }. Also puts it right: a push subscription left
 * behind by someone else is dropped, and one this person had before signing out is restored.
 */
export async function deviceStatus() {
  if (!canAlert()) return { support: false };
  let sub = await subscription();
  const s = await api("/api/push/status", {
    method: "POST",
    body: { endpoint: sub?.endpoint ?? null },
    background: true,
  });
  me = s.userId;
  if (sub && !s.mine) {
    await sub.unsubscribe();
    sub = null;
  }
  const on = alertsOn();
  if (on && !sub && s.configured && canPush() && (await registration()))
    sub = await subscribe(s.publicKey).catch(() => null);
  return { support: true, permission: Notification.permission, on, push: Boolean(sub) };
}

/** Ask permission and switch alerts on here. Must be called from a click. Push is added where available. */
export async function enableDevice() {
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    await register();
    if (me === null) await deviceStatus();
    write(ALERTS_KEY, me);
  }
  return deviceStatus();
}

/** Stop push to this browser. On signing out the choice is remembered, for when the same person returns. */
export async function disconnectDevice() {
  const sub = await subscription();
  if (!sub) return;
  await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}
export async function disableDevice() {
  write(ALERTS_KEY, desktop() ? "off" : null);
  await disconnectDevice();
  return deviceStatus();
}

/** Show an OS notification from the open page. Used only where push is not doing the same already. */
export async function alertDesktop(n, onClick) {
  if (!alertsOn() || (await subscription())) return;
  const options = {
    body: n.body ?? "",
    icon: "/icons/icon-192.png",
    tag: n.id,
    data: { id: n.id, url: n.link },
  };
  try {
    const shown = new Notification(n.title, options);
    shown.onclick = () => {
      desktop()?.show();
      window.focus();
      onClick(n);
      shown.close();
    };
  } catch {
    // Phones only allow notifications through a service worker
    (await registration())?.showNotification(n.title, options);
  }
}

/** Only one of several open tabs should alert. Returns true for the first caller per notification version. */
export function firstToSee(n) {
  const key = "alerted-until";
  const at = +new Date(n.createdAt);
  if (at <= Number(read(key) ?? 0)) return false;
  write(key, String(at));
  return true;
}
