/**
 * The service worker the browser registers. Browsers look for a new version by comparing this file, so it
 * carries the build's version; the code itself is public/sw-core.js.
 */
export function GET() {
  const version = process.env.NODE_ENV === "development" ? "dev" : process.env.BUILD_VERSION;
  return new Response(`self.VERSION = "${version}";\nimportScripts("/sw-core.js?v=${version}");\n`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
