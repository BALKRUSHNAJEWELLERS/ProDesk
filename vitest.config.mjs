import "dotenv/config";
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve("./src"), "server-only": path.resolve("./tests/server-only-stub.js") },
  },
  test: {
    fileParallelism: false, // integration tests share one database
    testTimeout: 30000,
    hookTimeout: 60000,
    include: ["tests/**/*.test.js"],
  },
});
