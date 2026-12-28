// The Windows app (desktop/src/preload.cjs) adds `window.desktop`. In a browser these return null and false.
import { useSyncExternalStore } from "react";

/** { version, download(url), show() } in the Windows app, otherwise null. */
export const desktop = () => (typeof window === "undefined" ? null : (window.desktop ?? null));

const never = () => () => {};
export const useDesktop = () =>
  useSyncExternalStore(
    never,
    () => Boolean(window.desktop),
    () => false,
  );
