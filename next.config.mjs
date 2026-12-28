/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // The Content-Security-Policy is set in src/proxy.js
];

// Changes with every build, so that installed apps notice a new version. Kept in the environment because the
// build loads this file several times. A host can set it, for example to the commit id.
process.env.BUILD_VERSION ??= Date.now().toString(36);

const nextConfig = {
  env: { BUILD_VERSION: process.env.BUILD_VERSION.replace(/[^\w.-]/g, "") },
  poweredByHeader: false,
  // Left as an ordinary package: it loads parts of itself at run time, which a bundler cannot follow
  serverExternalPackages: ["cloudinary"],
  // The container image holds only the files the server needs (Dockerfile). `next start` cannot run that output.
  ...(process.env.BUILD_STANDALONE && { output: "standalone" }),
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Development file storage: our own pages may show a PDF preview. Production previews come from S3.
      { source: "/api/storage/local", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
