import { siteUrl } from "@/config/site";

// Public pages are crawlable; the signed-in apps, APIs and prototypes are not.
export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/client",
          "/pro",
          "/open",
          "/offline",
          "/login",
          "/register",
          "/desktop-preview",
          "/design-system",
        ],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
