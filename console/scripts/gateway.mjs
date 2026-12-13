// Dev gateway on 20480/20481 for `pnpm dev` / `pnpm serve` (same ports as e2e).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

import { loadDevEnv } from './dev-gateway.mjs';

loadDevEnv();

const consoleDir = dirname(fileURLToPath(import.meta.url)) + '/..';
const child = spawn(process.execPath, [join(consoleDir, 'tests/e2e/start-gateway.mjs')], {
  stdio: 'inherit',
  env: { ...process.env, ANTIRION_E2E_FRESH: '0' },
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));