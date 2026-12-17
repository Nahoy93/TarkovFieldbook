/**
 * What the tests ask of Windows itself, through its PowerShell: to close or minimize a window, to
 * list the recycle bin, to press a key. The script travels encoded, so no quote in it can be
 * misread on the way.
 */
import { spawnSync } from 'node:child_process';

/** Runs a PowerShell script and returns what it wrote. Throws with its error text when it fails. */
export function powershell(script, patience = 60_000) {
  // Quiet progress: or its record would be written on the error output of a script that worked.
  const encoded = Buffer.from(`$ProgressPreference = 'SilentlyContinue'\n${script}`, 'utf16le').toString('base64');
  const done = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    timeout: patience,
    windowsHide: true,
  });
  if (done.error) throw done.error;
  if (done.status !== 0) throw new Error(`PowerShell ended with ${done.status}: ${(done.stderr || done.stdout).trim().slice(0, 2000)}`);
  return done.stdout;
}

/** The functions of Windows that the tests call directly, as `$u::name(…)` in a script. */
export const USER32 = `$u = Add-Type -PassThru -Name U -Namespace Tfb -MemberDefinition '
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr window, int how);
'`;
