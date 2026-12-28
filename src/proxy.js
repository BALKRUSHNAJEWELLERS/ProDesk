import { NextResponse } from "next/server";
import { hasNul } from "@/lib/redirect";
import { contentSecurityPolicy, storageOrigin } from "@/lib/csp";

// Set here and not in next.config.mjs, because the storage address is known when the server runs, not when it is built
const csp = contentSecurityPolicy({
  storage: storageOrigin(),
  dev: process.env.NODE_ENV === "development",
});
const withPolicy = (response) => {
  response.headers.set("Content-Security-Policy", csp);
  return response;
};
const PROTOTYPES = /^\/(design-system|desktop-preview|dev)(\/|$)/; // for development only
const SIGNED_IN = /^\/(client|pro|admin)(\/|$)/;

// Optimistic gate: send visitors with no session cookie to the login page before anything renders.
// This does NOT prove the session is valid. Pages and APIs re-validate it against the database
// (src/server/page-session.js, src/server/guards.js), which is the real authorisation.
export function proxy(request) {
  const { pathname, search } = request.nextUrl;
  if (hasNul(request.url)) return new NextResponse("Bad request", { status: 400 });
  if (PROTOTYPES.test(pathname) && process.env.NODE_ENV === "production")
    return withPolicy(NextResponse.rewrite(new URL("/page-not-found", request.url)));
  if (!SIGNED_IN.test(pathname) || request.cookies.has("session")) return withPolicy(NextResponse.next());
  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + search);
  return withPolicy(NextResponse.redirect(url));
}

// Every page, but not the API, build files or files with an extension (icons, sw.js)
export const config = { matcher: ["/((?!api/|_next/|.*\\.[a-z0-9]+$).*)"] };
