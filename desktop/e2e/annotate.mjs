/**
 * A reporter for Node's test runner, used on a GitHub run beside the usual one: each test that
 * fails becomes an error annotation on the run, and the count of the tests a notice, so the
 * outcome can be read without opening the log.
 */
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

export default async function* annotate(source) {
  let passed = 0;
  let failed = 0;
  /** The suites a test is in, outermost first. */
  for await (const event of source) {
    const details = event.data?.details;
    if (event.type === 'test:pass' && details?.type !== 'suite') passed += 1;
    if (event.type !== 'test:fail') continue;
    const error = details?.error;
    // A suite fails with its tests, which are told one by one.
    if (error?.failureType === 'subtestsFailed') continue;
    if (details?.type !== 'suite') failed += 1;
    const where = file(event.data.file);
    yield `::error title=${property(`Failed: ${event.data.name}`)}${where ? `,file=${property(where)}` : ''}${event.data.line ? `,line=${event.data.line}` : ''}::${data(why(error))}\n`;
  }
  yield `::notice title=${property(`End-to-end tests on ${process.platform}`)}::${passed} passed, ${failed} failed\n`;
}
