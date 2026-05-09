import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true, // gives you describe/it/expect without importing them
    environment: "node", // not jsdom — this is a backend service
    setupFiles: ["src/tests/setup.ts"],

    // Run test files sequentially — integration tests share a DB,
    // parallel runs cause race conditions on truncate
    fileParallelism: false,

    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"], // text for terminal, lcov for CI/editor integration
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/generated/**",
        "src/tests/**",
        "src/server.ts",
      ],
    },
  },
});
