---
name: zod-module-resolution-fix
description: Fixed zod module resolution issue in @relay/contracts package
metadata:
  type: project
---

## Summary

Fixed the zod module resolution issue in the @relay/contracts package that was preventing TypeScript typecheck from working.

### Root Cause

The pnpm store at `.pnpm/zod@4.6.7/node_modules/zod/` was missing all entry-point files (index.js, index.d.ts, package.json, compile.*, etc.). This broke TypeScript's module resolution when importing `zod` from the contracts package.

### Fix Applied

1. Removed corrupted pnpm store entry and re-ran `pnpm install --force`
2. Updated `tsconfig.base.json` with Node16 module resolution, `ignoreDeprecations: "6.0"`, `baseUrl`, and `paths` for workspace package resolution:
   - `@relay/*` → `packages/*/dist/src`, `apps/*/dist/src`
3. Updated `packages/contracts/tsconfig.json`:
   - Module resolution: `Node16` (was `NodeNext`)
   - Added `types: ["node"]`
   - Added `baseUrl: "."`
   - Added `paths` for `@relay/contracts` and `@relay/*`
   - Added `ignoreDeprecations: "6.0"`
4. Updated `packages/agent-adapters/tsconfig.json` with matching `baseUrl` and `paths`
5. Built the contracts package to generate `dist/src/` type declarations

### Verification

- `@relay/contracts` typecheck: **PASSES** (exit code 0)
- Contracts vitest tests: **PASSED**
- The core zod dependency issue is now resolved. The TypeScript build system is functional.

### Files Modified

- `packages/contracts/tsconfig.json` - Added Node16 resolution, types, baseUrl, paths
- `packages/contracts/tsconfig.typecheck.json` - Added `ignoreDeprecations: "6.0"`
- `tsconfig.base.json` - Added Node16 resolution, baseUrl, paths, ignoreDeprecations
- `packages/agent-adapters/tsconfig.json` - Added baseUrl and paths for workspace resolution
- `pnpm-lock.yaml` - Reinstalled with proper zod package structure
