// eslint.config.js
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";

export default defineConfig([
  // ── Global ignores ───────────────────────────────────────────────────────────
  {
    ignores: ["dist/**", "node_modules/**", "coverage/**"],
  },

  // ── JavaScript baseline ───────────────────────────────────────────────────────
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts}"],
    plugins: { js },
    extends: ["js/recommended"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node,
    },
    rules: {
      "no-console": "warn", // flag console.log left in production code
      "no-unused-vars": "off", // turned off — TS version below handles this
    },
  },

  // ── Seed scripts ──────────────────────────────────────────────────────────────
  {
    files: ["prisma/seed.ts"],
    rules: {
      "no-console": "off",
    },
  },

  // ── TypeScript ────────────────────────────────────────────────────────────────
  {
    files: ["**/*.{ts,mts,cts}"],
    extends: [tseslint.configs.recommended],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_", // allow _req, _next — common in Express handlers
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn", // discourage any, don't block CI
      "@typescript-eslint/consistent-type-imports": [
        // enforces: import type { Foo }
        "error",
        { prefer: "type-imports" },
      ],
    },
  },

  // ── Prettier (must be last) ───────────────────────────────────────────────────
  prettier,
]);
