/**
 * Presses keys as a keyboard does, for the tests of the Morse keys: the system then tells the
 * program, as it does with the game in front. On Linux through xdotool, on Windows through the
 * system's own call for it (keybd_event), in a PowerShell of the test's own. Only the tests press
 * keys: the program itself never sends any.
 *
 * What to press is a list of steps, done in one go so the times between them hold:
 *   ['key', 'ctrl+shift+1']   pressed and let go
 *   ['down', 'F8'], ['up', 'F8']
 *   ['sleep', 450]            milliseconds
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { powershell, USER32 } from './windows.mjs';

const WINDOWS = process.platform === 'win32';

/** Windows' codes of the keys the tests press. */
const VK = { ctrl: 0x11, shift: 0x10, F8: 0x77, F9: 0x78, 1: 0x31, 2: 0x32, 3: 0x33 };
/** A key no keyboard has (F15): pressed to see whether this computer takes a test's keys at all. */
const SPARE = 0x7e;

function code(key) {
  if (!(key in VK)) throw new Error(`The tests have no Windows code for the key ${key}`);
  return VK[key];
}

const down = (vk) => `$u::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)`;
const up = (vk) => `$u::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)`;

function windowsScript(steps) {
  const lines = [USER32];
  for (const [what, value] of steps) {
    if (what === 'sleep') lines.push(`Start-Sleep -Milliseconds ${Number(value)}`);
    else if (what === 'down') lines.push(down(code(value)));
    else if (what === 'up') lines.push(up(code(value)));
    else if (what === 'key') {
      const keys = String(value).split('+').map(code);
      lines.push(...keys.map(down), 'Start-Sleep -Milliseconds 30', ...keys.toReversed().map(up));
    } else throw new Error(`Not a step: ${what}`);
  }
  return lines.join('\n');
}

function xdotoolArgs(steps) {
  return steps.flatMap(([what, value]) => {
    if (what === 'sleep') return ['sleep', String(Number(value) / 1000)];
    if (what === 'down') return ['keydown', String(value)];
    if (what === 'up') return ['keyup', String(value)];
    if (what === 'key') return ['key', String(value)];
    throw new Error(`Not a step: ${what}`);
  });
}

/** Presses the keys of `steps`, and returns when the last one is done. */
export function press(steps) {
  // As long as the steps themselves wait, and a while more.
  const patience = 20_000 + steps.reduce((sum, [what, value]) => sum + (what === 'sleep' ? Number(value) : 0), 0);
  if (WINDOWS) powershell(windowsScript(steps), patience + 40_000);
  else execFileSync('xdotool', xdotoolArgs(steps), { stdio: 'ignore', timeout: patience });
}

let asked;
/**
 * Whether a test can press keys on this computer: false, or why not, as a test's `skip` takes it.
 * A Windows session without a desktop of its own (a service's) takes no keys from a program.
 */
export function cannotPress() {
  asked ??= (() => {
    if (WINDOWS) {
      try {
        const seen = powershell(
          [USER32, down(SPARE), 'Start-Sleep -Milliseconds 80', `$held = ($u::GetAsyncKeyState(${SPARE}) -band 0x8000) -ne 0`, up(SPARE), `if ($held) { 'held' } else { 'not held' }`].join('\n'),
        );
        return seen.includes('not held') ? 'this Windows session takes no keys from a test (a key pressed by the test was not seen as held)' : false;
      } catch (error) {
        return `the test could not press a key: ${error.message}`;
      }
    }
    if (process.platform !== 'linux') return 'pressing keys in a test is set up for Linux (xdotool) and Windows only';
    return spawnSync('xdotool', ['version'], { stdio: 'ignore', timeout: 10_000 }).status === 0 ? false : 'xdotool is not installed';
  })();
  return asked;
}
