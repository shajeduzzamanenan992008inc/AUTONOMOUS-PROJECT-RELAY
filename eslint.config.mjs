import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      ".github/**",
      "docs/**",
      "public/**",
      "package-lock.json",
      "bun.lock",
      // Vendored third-party Zod sources (840 files, tracked under packages/contracts/zod).
      // Not first-party code; formatting/linting them is out of scope (see D0 report).
      "packages/contracts/zod/**",
      // Generated TypeScript declaration artifacts committed next to contracts sources.
      "packages/contracts/src/*.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["server.js", "eslint.config.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: [
      "packages/contracts/src/**/*.ts",
      "apps/local-runtime/src/**/*.ts",
      "packages/agent-adapters/src/**/*.ts",
      "apps/mcp-server/src/**/*.ts",
      "packages/autonomy/src/**/*.ts",
      "apps/dashboard/src/**/*.ts",
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: [
      "packages/contracts/tests/**/*.ts",
      "apps/local-runtime/tests/**/*.ts",
      "packages/agent-adapters/tests/**/*.ts",
      "apps/mcp-server/tests/**/*.ts",
      "packages/autonomy/tests/**/*.ts",
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
