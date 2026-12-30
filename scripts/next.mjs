import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const [command = 'dev', port = '3000'] = process.argv.slice(2);
// Both apps consume the single, ignored environment file in the repository root.
const { loadEnvConfig } = require('@next/env');
loadEnvConfig(resolve('../..'), command === 'dev');
const args = [require.resolve('next/dist/bin/next'), command];
if (command !== 'build') args.push('-p', port);
const child = spawn(process.execPath, args, { stdio: 'inherit', env: process.env, windowsHide: true });
child.on('exit', code => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
