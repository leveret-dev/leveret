import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration tests shell out to git, ripgrep and containers; the 5s
    // default flakes on a slow host.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
