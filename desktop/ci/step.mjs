/**
 * Runs one step of the workflow and, when it fails, says why where it can be read without the log:
 * the last lines the command wrote become an error annotation on the run.
 *
 *   node ci/step.mjs "Unit tests" -- cargo test --workspace
 */
import { spawn } from 'node:child_process';
import { end, error } from './say.mjs';

const split = process.argv.indexOf('--');
if (split < 3 || split === process.argv.length - 1) {
  console.error('usage: node ci/step.mjs "<name>" -- <command> [arguments…]');
  process.exit(2);
}
const name = process.argv.slice(2, split).join(' ');
const [command, ...args] = process.argv.slice(split + 1);

/** The last of what the command wrote, both its outputs in the order they came. */
let wrote = '';
const keep = (chunk) => {
  wrote = (wrote + chunk).slice(-20_000);
};

// The program itself is started (cargo, node), with no shell in between: its arguments arrive as written.
const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  keep(chunk);
});
child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
  keep(chunk);
});
child.on('error', (why) => {
  error(`${name}: could not start`, String(why));
  process.exit(1);
});
child.on('close', (code, signal) => {
  if (code === 0) return;
  // The workflow's own annotations (tests that failed) are told already; the rest is the command's last words.
  const rest = wrote
    .split('\n')
    .filter((line) => !line.startsWith('::'))
    .join('\n');
  error(`${name} failed${signal ? ` (${signal})` : ` (exit ${code})`}`, end(rest));
  process.exit(code ?? 1);
});
