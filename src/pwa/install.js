// Installing the app: the browser's own offer where there is one, otherwise what to tap.
import { useSyncExternalStore } from "react";
import { desktop } from "@/lib/desktop";
import { isInstalled } from "./offline";

const subscribe = (l) => {
  const installed = () => {
    window.installOffer = null;
    l();
  };
  window.addEventListener("installoffer", l);
  window.addEventListener("appinstalled", installed);
  window.addEventListener("installofferused", l);
  return () => {
    window.removeEventListener("installoffer", l);
    window.removeEventListener("appinstalled", installed);
    window.removeEventListener("installofferused", l);
  };
};
// iPads say they are Macs, but no Mac has a touch screen
const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/** null while unknown, "installed", "offer" (show our button), "apple" (explain the Share menu) or "none". */
export const useInstall = () =>
  useSyncExternalStore(
    subscribe,
    () => {
      if (desktop() || isInstalled()) return "installed";
      if (window.installOffer) return "offer";
      return isApplePhone() ? "apple" : "none";
    },
    () => null,
  );

/** Show the browser's install dialog. Must be called from a click; each offer works once. */
export async function install() {
  const offer = window.installOffer;
  if (!offer) return;
  window.installOffer = null;
  offer.prompt();
  await offer.userChoice.catch(() => {});
  window.dispatchEvent(new Event("installofferused"));
}
