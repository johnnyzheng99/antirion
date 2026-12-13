// Shared dev gateway config (ports 20480/20481, embedded store). Used by gateway, dev:all and e2e.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, '../..');

/** Loads repo-root `.env` and defaults for cookie sessions from `pnpm dev`. */
export function loadDevEnv() {
  const envFile = join(repoRoot, '.env');
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('#')) continue;
      const i = trimmed.indexOf('=');
      if (i <= 0) continue;
      const key = trimmed.slice(0, i).trim();
      const value = trimmed.slice(i + 1).trim();
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
  if (!process.env.ANTIRION_PUBLIC_ORIGIN) {
    process.env.ANTIRION_PUBLIC_ORIGIN = 'http://localhost:3001';
  }
}

/**
 * Writes the test-mode gateway config and returns paths to run it.
 * @param {{ fresh?: boolean }} opts `fresh: false` keeps the dev store (`gateway.mjs` / `dev:all`).
 */
export function prepareGatewayConfig(opts = {}) {
  const fresh = opts.fresh !== false && process.env.ANTIRION_E2E_FRESH !== '0';
  const bin = resolve(process.env.ANTIRION_BIN ?? join(repoRoot, 'target/debug/antirion'));
  const dir = resolve(
    process.env.ANTIRION_E2E_DIR ?? join(homedir(), '.cache', 'antirion-console', 'e2e-gateway'),
  );
  const data = Number(process.env.ANTIRION_E2E_DATA_PORT ?? 20480);
  const admin = Number(process.env.ANTIRION_E2E_ADMIN_PORT ?? 20481);
  const publicOrigin = process.env.ANTIRION_PUBLIC_ORIGIN?.trim();

  if (fresh) rmSync(join(dir, 'data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'data'), { recursive: true });
  const configPath = join(dir, 'gateway.yaml');
  writeFileSync(
    configPath,
    [
      'version: 1',
      'server:',
      `  listen: "127.0.0.1:${data}"`,
      'admin:',
      `  listen: "127.0.0.1:${admin}"`,
      'store:',
      '  backend: embedded',
      '  embedded:',
      `    path: "${join(dir, 'data')}"`,
      'auth:',
      '  admin:',
      '    bootstrap_token: "${env:ANTIRION_BOOTSTRAP_TOKEN}"',
      ...(publicOrigin ? [`    public_origin: "${publicOrigin}"`] : []),
      '    local:',
      '      enabled: true',
      '',
    ].join('\n'),
  );

  const gatewayEnv = {
    ...process.env,
    ANTIRION_BOOTSTRAP_TOKEN:
      process.env.ANTIRION_BOOTSTRAP_TOKEN ?? 'dev-bootstrap-token-0123456789abcdef0123',
  };

  return { bin, configPath, dataPort: data, adminPort: admin, gatewayEnv };
}