/**
 * Says things on a GitHub run where they can be read without opening the log: as annotations on
 * the run (and so through GitHub's API). Outside a run they are plain lines.
 */
const ON_GITHUB = process.env.GITHUB_ACTIONS === 'true';

/** A message as a workflow command takes it: one line, with its line ends and percent signs escaped. */
const data = (text) => String(text).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
/** … and a title, which also may hold no colon or comma. */
const property = (text) => data(text).replaceAll(':', '%3A').replaceAll(',', '%2C');
/** Without the colours a terminal would show. */
// eslint-disable-next-line no-control-regex
export const plain = (text) => String(text).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');

/** The last part of a long text: what a failing command wrote is told by its end. */
export const end = (text, longest = 6000) => (text.length > longest ? `…${text.slice(-longest)}` : text);

function say(kind, title, text) {
  const message = plain(text).trim();
  if (ON_GITHUB) process.stdout.write(`::${kind} title=${property(title)}::${data(message)}\n`);
  else process.stdout.write(`${kind.toUpperCase()}: ${title}${message ? `\n${message}` : ''}\n`);
}

export const error = (title, text = '') => say('error', title, text);
export const warning = (title, text = '') => say('warning', title, text);
export const notice = (title, text = '') => say('notice', title, text);

/** Sets an output of the step this runs in, for later steps and jobs. */
export async function output(name, value) {
  const { appendFileSync } = await import('node:fs');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  else process.stdout.write(`output ${name}=${value}\n`);
}

/** Sets an environment variable for the steps after this one. */
export async function env(name, value) {
  const { appendFileSync } = await import('node:fs');
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `${name}=${value}\n`);
  else process.stdout.write(`env ${name}=${value}\n`);
}
