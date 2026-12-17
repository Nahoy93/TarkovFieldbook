/**
 * Decides what a run of the workflow is to do, and tells the jobs after it (as step outputs):
 *
 *   windows   whether the Windows jobs run. A change to the site alone is tested in the program
 *             on Linux only; the installer is built and tested when the program itself changed,
 *             when the run was started by hand, and when a release is due.
 *   publish   "signed", "unsigned" or "no": whether this run ends in a release.
 *   version, tag
 *
 * A release is made from main alone. By itself only when the update key is set up and this
 * version has no release yet: so raising the version in desktop/Cargo.toml is what releases it.
 * Without the key a release is made only when someone starts the run by hand and asks for one that
 * does not update itself.
 *
 *   node ci/scope.mjs      (in a run: it reads the run's own environment)
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keySetUp, tagOf, version } from './release.mjs';
import { error, notice, output } from './say.mjs';

/** Whether a changed file is the program's own, or what builds and tests it. */
const programs = (path) => path.startsWith('desktop/') || path === '.github/workflows/desktop.yml';

/**
 * `changed`: the paths that changed, or null when that cannot be told. `released`: this version
 * has a release already. `unsigned`: the run was started by hand to make a release that does not
 * update itself. Returns `problem` instead when what was asked cannot be done.
 */
export function decide({ event, onMain, changed, keySetUp: key, released, unsigned, version: v }) {
  let publish = 'no';
  let why = onMain ? '' : 'a release is made from main only';
  if (unsigned) {
    if (event !== 'workflow_dispatch' || !onMain) return { problem: 'A release is made from main only: start the run on main.' };
    if (key) return { problem: 'The update key is set up, so releases are signed and installed programs update themselves. Start the run without "a release that does not update itself".' };
    if (released) return { problem: `Version ${v} is released already. Raise the version in desktop/Cargo.toml first.` };
    publish = 'unsigned';
  } else if (onMain) {
    if (!key) why = 'the update key is not set up (see desktop/README.md)';
    else if (released) why = `version ${v} is released already`;
    else publish = 'signed';
  }
  const windows = publish !== 'no' || event === 'workflow_dispatch' || changed === null || changed.some(programs);
  return { windows, publish, why };
}

async function github(path) {
  const response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'x-github-api-version': '2022-11-28' },
  });
  return { status: response.status, body: response.ok ? await response.json() : null };
}

/** The paths that differ between two commits (from where they part), or null when GitHub cannot say. */
async function changedBetween(base, head) {
  if (!base || /^0+$/.test(base)) return null;
  const compared = await github(`/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`).catch(() => null);
  const files = compared?.body?.files;
  // GitHub lists 300 files at most: a longer list may be cut short.
  return Array.isArray(files) && files.length < 300 ? files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean)) : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_SHA: sha, BEFORE: before, MAIN: main = 'main' } = process.env;
    const onMain = ref === `refs/heads/${main}`;
    const v = version();
    const tag = tagOf(v);
    // On main: what this push changed. On a branch: everything the branch changed, so its last commit answers for all of it.
    const changed = event === 'push' ? await changedBetween(onMain ? before : main, sha) : null;
    const asked = await github(`/git/ref/tags/${tag}`);
    if (asked.status !== 200 && asked.status !== 404) throw new Error(`GitHub did not say whether ${tag} exists (it answered ${asked.status}).`);
    const decided = decide({ event, onMain, changed, keySetUp: keySetUp(), released: asked.status === 200, unsigned: process.env.UNSIGNED === 'true', version: v });
    if (decided.problem) throw new Error(decided.problem);
    await output('windows', String(decided.windows));
    await output('publish', decided.publish);
    await output('version', v);
    await output('tag', tag);
    const release = decided.publish === 'no' ? `no release (${decided.why})` : decided.publish === 'signed' ? `this run releases ${tag}, signed` : `this run releases ${tag}, as a program that does not update itself`;
    notice(`Version ${v}`, `${decided.windows ? 'The installer is built and tested on Windows' : 'Only the site changed: tested in the program on Linux'}; ${release}.`);
  } catch (problem) {
    error('What this run is to do', problem.message);
    process.exit(1);
  }
}
