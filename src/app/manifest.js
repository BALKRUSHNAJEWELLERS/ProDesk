import { site } from "@/config/site";

const shortcut = (name, to) => ({
  name,
  url: `/open?to=${to}`,
  icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
});

// Web app manifest: what makes the site installable. /open leads to the right dashboard.
export default function manifest() {
  return {
    name: site.name,
    short_name: site.name,
    description: site.description,
    id: "/",
    start_url: "/open",
    scope: "/",
    display: "standalone",
    categories: ["business", "finance", "productivity"],
    background_color: "#f3f7fe",
    theme_color: "#0b1f4b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      shortcut("Appointments", "appointments"),
      shortcut("Documents", "documents"),
      shortcut("Notifications", "notifications"),
    ],
  };
}
