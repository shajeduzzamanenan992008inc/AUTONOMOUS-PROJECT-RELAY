# Security Policy

## Supported Versions

| Version | Supported | Security Updates |
|---------|-----------|-----------------|
| 0.1.0   | ✅ yes     | ✅ regular updates |

## Reporting Vulnerabilities

Please report security vulnerabilities via GitHub Security Advisories or by emailing security@autonomous-relay.dev.

All security reports will be acknowledged within 48 hours and will be investigated triaged.

## Security Best Practices

### 1. Dependencies

- Keep dependencies up to date using `pnpm update`
- Review dependency changes with `pnpm ls --depth=0`
- Use `pnpm audit` to identify known vulnerabilities

### 2. TypeScript Safety

- All TypeScript compilation must pass with exit code 0
- No `allowJs` or `skipLibCheck` without review
- All new code must include type annotations

### 3. Internal Packages

- All `@relay/*` packages use `workspace:*` dependency resolution
- Never publish internal packages to npm registry
- Use `pnpm install --frozen-lockfile` for reproducible builds

### 4. Testing

- All new code must have corresponding tests
- Tests must pass (`npm run test` exit code 0)
- 100% test coverage for new functionality

### 5. Formatting

- Run `npm run format:check` before committing
- All core files must pass prettier checks

## Windows-Specific Notes

- This project is primarily developed on Windows 10/11
- Pay attention to NTFS junction behavior
- Drive letter casing can affect path resolution
- Windows process termination semantics differ from Unix

## Dependencies

Critical dependencies requiring security attention:

- `zod@4.6.7` - JSON schema validation
- `vitest@5.1.2` - Testing framework
- `@types/node@22.20.8` - TypeScript Node.js types