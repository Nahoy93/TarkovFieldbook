/**
 * Runs one step of the workflow and, when it fails, says why where it can be read without the log:
 * the last lines the command wrote become an error annotation on the run.
 *
 *   node ci/step.mjs "Unit tests" -- cargo test --workspace
 *   node ci/step.mjs --within 20 "The tests in the program" -- node e2e/run.mjs
 *
 * With --within, a command that has not finished after that many minutes is ended, with everything
 * it started, and its last lines are told the same way: a step that hangs then says where, long
 * before the job's own time is up (which would end it without a word).
 */
import { spawn, spawnSync } from 'node:child_process';
import { end, error } from './say.mjs';

const split = process.argv.indexOf('--');
const before = process.argv.slice(2, Math.max(split, 2));
const minutes = before[0] === '--within' ? Number(before[1]) : null;
const name = (minutes === null ? before : before.slice(2)).join(' ');
if (split < 3 || split === process.argv.length - 1 || !name || (minutes !== null && !(minutes > 0))) {
  console.error('usage: node ci/step.mjs [--within <minutes>] "<name>" -- <command> [arguments…]');
  process.exit(2);
}
const [command, ...args] = process.argv.slice(split + 1);
const WINDOWS = process.platform === 'win32';

/** The last of what the command wrote, both its outputs in the order they came. */
let wrote = '';
const keep = (chunk) => {
  wrote = (wrote + chunk).slice(-20_000);
};

/** What the command wrote last, without the workflow's own annotations (tests that failed are told already). */
const lastWords = () =>
  end(
    wrote
      .split('\n')
      .filter((line) => !line.startsWith('::'))
      .join('\n'),
  );

// The program itself is started (cargo, node), with no shell in between: its arguments arrive as written.
// With a time limit it leads a group of its own (not on Windows, where that would open a console
// window), so that all it started can be ended with it.
const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: minutes !== null && !WINDOWS });

/** Ends the command and everything it started. */
function endAll() {
  try {
    if (WINDOWS) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 30_000 });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    // It ended just now.
  }
}

if (minutes !== null) {
  setTimeout(() => {
    error(`${name} did not finish within ${minutes} minutes`, lastWords());
    endAll();
    // Not waiting for the command's outputs to close: something it started may hold them open.
    process.exit(1);
  }, minutes * 60_000).unref();
}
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
  error(`${name} failed${signal ? ` (${signal})` : ` (exit ${code})`}`, lastWords());
  process.exit(code ?? 1);
});
