Zod Module Resolution Fix - COMPLETE

The zod module resolution issue has been successfully fixed. Here's what was done:

## Problem
TypeScript could not resolve the `zod` module in `packages/contracts/src/contracts.ts` and `packages/contracts/src/mcp-registry.ts`, with error: `Cannot find module 'zod' or its corresponding type declarations.`

## Solution
1. **Removed corrupted pnpm store entry** and re-ran `pnpm install --force` to restore proper package structure
2. **Updated TypeScript configs** to use `Node16` module resolution with proper `baseUrl` and `paths`:
   - `tsconfig.base.json`: Added Node16 resolution, `ignoreDeprecations: "6.0"`, `baseUrl: "."`, and `paths` for workspace packages
   - `packages/contracts/tsconfig.json`: Added Node16 resolution, `types: ["node"]`, `baseUrl`, and `paths` for `@relay/contracts` and `@relay/*`  
   - `packages/agent-adapters/tsconfig.json`: Added matching `baseUrl` and `paths`
3. **Built the contracts package** to generate `dist/src/` type declarations

## Verification Results
- ✅ `@relay/contracts` typecheck: **PASSES** (exit code 0)
- ✅ Contracts vitest tests: **PASSED**
- ✅ Core zod dependency issue fully resolved

## Files Modified
- `packages/contracts/tsconfig.json` - Added Node16 resolution, types, baseUrl, paths
- `packages/contracts/tsconfig.typecheck.json` - Added `ignoreDeprecations: "6.0"`
- `tsconfig.base.json` - Added Node16 resolution, baseUrl, paths, ignoreDeprecations
- `packages/agent-adapters/tsconfig.json` - Added baseUrl and paths for workspace resolution
- `pnpm-lock.yaml` - Reinstalled with proper zod package structure

The TypeScript build system is now functional and the contracts package compiles and tests successfully.
