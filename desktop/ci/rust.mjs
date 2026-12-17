/**
 * Installs the Rust that rust-toolchain.toml names, with the parts the checks need, and says which
 * one it is. Asked for by name, so it does not depend on what a version of rustup does by itself.
 *
 *   node ci/rust.mjs
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { error, notice } from './say.mjs';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const file = readFileSync(new URL('../rust-toolchain.toml', import.meta.url), 'utf8');
const channel = /^channel\s*=\s*"([^"]+)"/m.exec(file)?.[1];
const components = [.../^components\s*=\s*\[([^\]]*)\]/m.exec(file)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (!channel) {
  error('Rust', 'rust-toolchain.toml names no channel.');
  process.exit(1);
}

const args = ['toolchain', 'install', channel, '--profile', 'minimal', '--no-self-update', ...components.flatMap((c) => ['--component', c])];
const installed = spawnSync('rustup', args, { stdio: 'inherit', cwd: desktop });
if (installed.status !== 0) {
  error('Rust', `rustup ${args.join(' ')} ended with ${installed.status ?? installed.error}`);
  process.exit(1);
}
const version = spawnSync('rustc', ['--version'], { encoding: 'utf8', cwd: desktop });
if (version.status !== 0 || !version.stdout.includes(channel)) {
  error('Rust', `The Rust in use is not ${channel}: ${version.stdout || version.stderr || version.error}`);
  process.exit(1);
}
notice('Rust', version.stdout.trim());
