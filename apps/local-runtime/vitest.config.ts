import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Integration tests spawn real child processes (3+ spawns per test); on slower
    // machines with antivirus scanning, each spawn can take >1s.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
