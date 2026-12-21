// `pnpm dev:all`: Next dev (HMR) + gateway on 20481 with `cargo watch` rebuild/restart on Rust changes.
import { execSync, spawn } from 'node:child_process';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDevEnv, prepareGatewayConfig, repoRoot } from './dev-gateway.mjs';

const consoleDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function cargoWatchAvailable() {
  try {
    execSync('cargo watch --version', { cwd: repoRoot, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/** Resolves when something accepts TCP connections (gateway admin listener). */
function waitForPort(port, host = '127.0.0.1', timeoutMs = 120_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ port, host }, () => {
        socket.end();
        resolve();
      });
      socket.on('error', () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${host}:${port}`));
          return;
        }
        setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

loadDevEnv();
process.env.ANTIRION_E2E_FRESH = '0';

const { configPath, adminPort, gatewayEnv } = prepareGatewayConfig({ fresh: false });

const children = [];

function run(name, command, args, opts = {}) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: gatewayEnv,
    ...opts,
  });
  child.on('exit', (code, signal) => {
    if (signal) return;
    if (code !== 0 && code !== null) {
      console.error(`[dev:all] ${name} exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  for (const c of children) c.kill('SIGTERM');
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(0));
}

console.log('[dev:all] Building gateway (UI will start once the admin port is ready)…');
try {
  execSync('cargo build -p antirion', { cwd: repoRoot, stdio: 'inherit' });
} catch {
  shutdown(1);
}

const watch = cargoWatchAvailable();
if (!watch) {
  console.warn(
    '[dev:all] cargo-watch not installed; Rust changes need a manual rebuild + restart. Run: cargo install cargo-watch',
  );
}

if (watch) {
  const gw = spawn(
    'cargo',
    [
      'watch',
      '-q',
      '-w',
      'crates',
      '-w',
      'schema',
      '-w',
      'Cargo.toml',
      '-w',
      'Cargo.lock',
      '-x',
      `run -p antirion -- serve --test-mode --config ${configPath}`,
    ],
    { cwd: repoRoot, stdio: 'inherit', env: gatewayEnv },
  );
  gw.on('error', (err) => {
    console.error('[dev:all] gateway watch failed:', err.message);
    shutdown(1);
  });
  gw.on('exit', (code) => {
    if (code !== 0 && code !== null) shutdown(code);
  });
  children.push(gw);
} else {
  run('gateway', process.execPath, [join(consoleDir, 'tests/e2e/start-gateway.mjs')], {
    env: { ...gatewayEnv, ANTIRION_E2E_FRESH: '0' },
  });
}

console.log(`[dev:all] Waiting for admin :${adminPort}…`);
try {
  await waitForPort(adminPort);
} catch (err) {
  console.error('[dev:all]', err instanceof Error ? err.message : err);
  shutdown(1);
}

console.log(`[dev:all] UI  → http://localhost:3001/ui/`);
console.log(`[dev:all] API → http://127.0.0.1:${adminPort}/admin/v1 (proxied from :3001)`);
if (watch) console.log('[dev:all] Rust changes rebuild and restart the gateway (cargo-watch).');

run('ui', 'pnpm', ['dev'], {
  cwd: consoleDir,
  env: { ...process.env, ANTIRION_BOOTSTRAP_TOKEN: gatewayEnv.ANTIRION_BOOTSTRAP_TOKEN },
});