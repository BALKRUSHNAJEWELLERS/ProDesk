import { OfflineHome } from "@/components/pwa/OfflineHome";

export const metadata = { title: "Offline", robots: { index: false } };

/**
 * Shown by the service worker when a page cannot be reached. The page itself is the same for everybody and
 * holds no personal information; what a person kept on this device is added in the browser.
 */
export default function Page() {
  return <OfflineHome />;
}
