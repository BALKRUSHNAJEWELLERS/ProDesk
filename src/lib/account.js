// Which kind of account is signed in here ("client", "pro", "admin"), so that public pages, which are the same
// for everybody, can link to the right dashboard. Only a hint for links: it grants nothing.
import { useSyncExternalStore } from "react";

const KEY = "account-kind";
export function setAccount(kind) {
  try {
    if (kind) localStorage.setItem(KEY, kind);
    else localStorage.removeItem(KEY);
  } catch {}
}
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const never = () => () => {};
export const useAccount = () => useSyncExternalStore(never, read, () => null);
