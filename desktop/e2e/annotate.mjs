/**
 * A reporter for Node's test runner, used on a GitHub run beside the usual one: each test that
 * fails becomes an error annotation on the run, and the count of the tests a notice, so the
 * outcome can be read without opening the log. It also writes a line as each test begins: if the
 * run then hangs, its last lines (which ci/step.mjs tells) name the test it hangs in.
 */
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { end, plain } from '../ci/say.mjs';

const data = (text) => plain(text).trim().replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
const property = (text) => data(text).replaceAll(':', '%3A').replaceAll(',', '%2C');

/** Why a test failed: the assertion's own words, with what it compared. */
function why(error) {
  const cause = error?.cause ?? error;
  const text = typeof cause === 'string' ? cause : (cause?.message ?? String(cause));
  return end(String(text), 3500);
}

/** The test's file as the repository names it. */
function file(path) {
  if (!path) return '';
  const local = path.startsWith('file:') ? fileURLToPath(path) : path;
  return relative(process.env.GITHUB_WORKSPACE ?? process.cwd(), local).replaceAll('\\', '/');
}

const seconds = (ms) => `${Math.round(ms / 1000)} s`;

/**
 * How long the program took to start, each time a test started it (app.mjs writes the times down):
 * most of a run's time, and what differs most between one computer and the next.
 */
function starts() {
  const file = process.env.TFB_STARTS;
  if (!file || !existsSync(file)) return '';
  const times = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number).sort((a, b) => a - b);
  if (!times.length) return '';
  return ` The program was started ${times.length} times: ${seconds(times[Math.floor(times.length / 2)])} as a rule, ${seconds(times.at(-1))} at the longest.`;
}

export default async function* annotate(source) {
  let passed = 0;
  let failed = 0;
  const began = Date.now();
  /** Each test with the time it took. */
  const took = [];
  for await (const event of source) {
    const details = event.data?.details;
    // Right before a test (or a suite, with what it sets up first) runs.
    if (event.type === 'test:dequeue') yield `[${String(Math.round((Date.now() - began) / 1000)).padStart(4)} s] begins: ${plain(event.data?.name ?? '')}\n`;
    if ((event.type === 'test:pass' || event.type === 'test:fail') && details?.type !== 'suite') took.push([event.data.name, details?.duration_ms ?? 0]);
    if (event.type === 'test:pass' && details?.type !== 'suite') passed += 1;
    if (event.type !== 'test:fail') continue;
    const error = details?.error;
    // A suite fails with its tests, which are told one by one.
    if (error?.failureType === 'subtestsFailed') continue;
    if (details?.type !== 'suite') failed += 1;
    const where = file(event.data.file);
    yield `::error title=${property(`Failed: ${event.data.name}`)}${where ? `,file=${property(where)}` : ''}${event.data.line ? `,line=${event.data.line}` : ''}::${data(why(error))}\n`;
  }
  const slowest = took
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, ms]) => `“${name}” (${seconds(ms)})`)
    .join(', ');
  const told = `${passed} passed, ${failed} failed, in ${seconds(Date.now() - began)}.${slowest ? ` The slowest: ${slowest}.` : ''}${starts()}`;
  yield `::notice title=${property(`End-to-end tests on ${process.platform}`)}::${data(told)}\n`;
}
