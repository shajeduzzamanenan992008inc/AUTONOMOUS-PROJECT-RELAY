# CI Failure Root Cause Report

## Failure

Both Windows and Ubuntu runners failed with `Cannot find module '@relay/contracts' or its corresponding type declarations`.

## Root cause

The workspace package manifests exported `types` and `exports["."].types` exclusively to `dist/index.d.ts`,
but `pnpm run typecheck` ran before the contracts build and clean GitHub runners have no generated dist directory.

The missing contracts type declarations then cascaded into:

- acceptance arrays containing undefined values
- implicit-any errors in task-engine callbacks

## Repair

Every first-party workspace package now exposes source TypeScript entrypoints through the `types` condition:

- `types`: `src/index.ts` or `src/cli.ts`
- `exports["."].types`: corresponding source TypeScript entrypoint
- runtime `import`: existing `dist/*.js`

This allows typecheck to resolve source types in a clean checkout while retaining compiled runtime outputs.

An exhaustive default was added to acceptance evaluation so unsupported kinds fail closed and cannot
produce an undefined acceptance item.
