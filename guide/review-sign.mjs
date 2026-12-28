// What every signing command shares: wildfire-sign.mjs and power-cut-sign.mjs.
//
// A person at a terminal reads what changed, opens the source pages that are
// due, gives a name and types a sentence. Nothing is written before that.
// There are no options, and answers from a pipe are refused, so that nobody
// signs by accident or in passing. It is not a lock: a program that opens a
// terminal of its own could type the same answers, and the receipt is a plain
// file. Whoever merges a signature asks the person whose name it carries.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

export const CONFIRMATION = 'I have read this edition and it is safe to publish';
const DAY = 86_400_000;

export const digest = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
export const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10);

/** The steps of one command. Every refusal starts with its name. */
export function signingSteps(command) {
  const stop = (message) => {
    throw new Error(`${command}: ${message}`);
  };

  /** The same text with only its dates changed; `seen` is what a page that was opened today now says. */
  const withDates = (text, { file, today, due, opened, seen }) => {
    const edition = JSON.parse(text);
    const expected = { ...structuredClone(edition), reviewed_at: today, next_review_due: due };
    // An edition that was never signed has null where the dates will stand.
    const set = (part, field, value) => part.replace(new RegExp(`("${field}":\\s*)(?:"[^"]*"|null)`, 'u'), `$1"${value}"`);
    let signed = set(set(text, 'reviewed_at', today), 'next_review_due', due);
    for (const id of opened) {
      const source = expected.sources.find((entry) => entry.id === id);
      if (!source) stop(`no source page is called ${id}`);
      Object.assign(source, seen);
      const list = signed.indexOf('"sources":');
      const start = signed.indexOf(`"id": "${id}"`, list);
      if (list < 0 || start < 0) stop(`cannot find ${id} in ${file}`);
      signed = signed.slice(0, start) + Object.entries(seen).reduce((part, [field, value]) => set(part, field, value), signed.slice(start));
    }
    if (JSON.stringify(JSON.parse(signed)) !== JSON.stringify(expected)) stop('setting the dates would have changed something else');
    return signed;
  };

  /** Shows one part after another. Anything but Enter stops. */
  const readThrough = async (parts, { ask, say }) => {
    for (const [index, { title, lines }] of parts.entries()) {
      say(`\n== ${title} (${index + 1} of ${parts.length})\n\n${lines.join('\n\n')}`);
      const next = (await ask('\nEnter for the next part, or no to stop: ')).trim();
      if (next) stop('stopped; nothing was written');
    }
  };

  /** Only the word yes goes on. */
  const mustBeYes = async (question, at, { ask }) => {
    const answer = await ask(question);
    if (answer.trim().toLowerCase() !== 'yes') stop(`stopped at ${at}; nothing was written`);
  };

  const askName = async (question, { ask }) => {
    const name = (await ask(question)).trim();
    if (!name || name.length > 80 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)) stop('a name of 1 to 80 characters is needed');
    return name;
  };

  const askSentence = async ({ ask, say }) => {
    say(`\nTo sign, type this sentence exactly:\n${CONFIRMATION}`);
    if ((await ask('> ')).trim() !== CONFIRMATION) stop('the sentence did not match; nothing was written');
  };

  /** Runs `sign` for a person at a terminal, with the files of this shelf. */
  const atTerminal = async ({ source, receipt, sign }) => {
    if (process.argv.length > 2) stop('this command takes no options; a person answers its questions');
    if (!process.stdin.isTTY || !process.stdout.isTTY) stop('a person has to run this at a terminal; nothing was written');
    const guide = dirname(fileURLToPath(import.meta.url));
    const sourcePath = join(guide, source);
    const receiptPath = join(guide, receipt);
    const text = readFileSync(sourcePath, 'utf8');
    const pinned = JSON.parse(readFileSync(receiptPath, 'utf8')).sources[source];
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    const closed = new Promise((_, reject) => {
      terminal.once('close', () => reject(new Error(`${command}: stopped; nothing was written`)));
    });
    closed.catch(() => {});
    try {
      await sign({
        text,
        before: lastSignedEdition(guide, source, pinned),
        receiptFrom: receiptOrigin(guide, receipt),
        today: new Date().toISOString().slice(0, 10),
        ask: (question) => Promise.race([terminal.question(question), closed]),
        say: (line) => console.log(line),
        save: (signed) => {
          if (readFileSync(sourcePath, 'utf8') !== text) stop(`${source} changed while you were reading; nothing was written`);
          // Edition first: if the second write fails, the build still refuses it.
          writeFileSync(sourcePath, signed.text);
          writeFileSync(receiptPath, signed.receipt);
        },
      });
    } finally {
      terminal.close();
    }
  };

  return { stop, withDates, readThrough, mustBeYes, askName, askSentence, atTerminal };
}

const gitIn = (guide) => (...args) =>
  execFileSync('git', ['-C', guide, ...args], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });

/** Who wrote the receipt. A program can write one too, so the reader is told. */
function receiptOrigin(guide, file) {
  const git = gitIn(guide);
  try {
    if (git('status', '--porcelain', '--', file).length) return 'it was changed in this folder and is not committed.';
    return git('log', '-1', '--format=commit %h, %as, by %an, "%s".', '--', file).toString().replaceAll(/\p{C}/gu, '');
  } catch {
    return null;
  }
}

/** The newest edition in the history whose exact bytes the receipt names. */
function lastSignedEdition(guide, file, pinned) {
  const git = gitIn(guide);
  try {
    for (const commit of git('log', '--format=%H', '--', file).toString().split('\n')) {
      if (!commit) continue;
      const bytes = git('show', `${commit}:./${file}`);
      if (digest(bytes) === pinned) return JSON.parse(bytes);
    }
  } catch {
    // No history here, as in a downloaded copy. The caller then shows everything.
  }
  return null;
}

/** Runs a command only when its own file was started, and says why it stopped.
    The file may be reached through a link: Node then names the link, not the file. */
export function runCommand(url, main) {
  const file = (path) => {
    try {
      return realpathSync(path);
    } catch {
      return null; // not a file: node -e, for one, puts its first word here
    }
  };
  if (file(process.argv[1]) !== file(fileURLToPath(url))) return;
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
