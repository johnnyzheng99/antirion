// Starts a test-mode gateway for the end-to-end suite (and `pnpm gateway`).
import { spawn } from 'node:child_process';

import { loadDevEnv, prepareGatewayConfig } from '../../scripts/dev-gateway.mjs';

loadDevEnv();

const { bin, configPath, gatewayEnv } = prepareGatewayConfig({
  fresh: process.env.ANTIRION_E2E_FRESH !== '0',
});

const child = spawn(bin, ['serve', '--test-mode', '--config', configPath], {
  stdio: 'inherit',
  env: gatewayEnv,
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));