import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { POWER_CUT_CONFIRMERS, POWER_CUT_FILES, POWER_CUT_LANGUAGES, POWER_CUT_SOURCE_AGE_DAYS, openPowerCut } from '../guide/power-cut.mjs';
import { CONFIRMATION, pagesToOpen, powerCutChanges, powerCutLines, signPowerCut, signedPowerCut } from '../guide/power-cut-sign.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const COMMAND = join(GUIDE, 'power-cut-sign.mjs');
const committed = readFileSync(join(GUIDE, POWER_CUT_FILES.source), 'utf8');
const today = '2026-12-28';
const dayFrom = (date, days) => new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
const write = (value) => `${JSON.stringify(value, null, 2)}\n`;

// Two pages wait for a person here, whatever waits in the committed edition:
// one opened too long ago, and one that only a program has read.
const edition = JSON.parse(committed);
edition.sources.forEach((source, i) => {
  source.observed_at = i === 0 ? dayFrom(today, -POWER_CUT_SOURCE_AGE_DAYS - 1) : today;
  source.read = i === 1 ? 'reading-tool' : 'person';
});
const [first, second] = edition.sources;
const waiting = write(edition);
// The last signed edition differs in one line that a clinician has to confirm.
const before = structuredClone(edition);
before.reviewed_at = '2026-11-28';
before.sections[1].steps[1].text = Object.fromEntries(POWER_CUT_LANGUAGES.map((code) => [code, `${code}: the line as it was`]));

const reader = async (answers, { from = waiting, last = before, receiptFrom } = {}) => {
  const said = [];
  const saved = [];
  const queue = [...answers];
  const outcome = await signPowerCut({
    text: from,
    before: last,
    receiptFrom,
    today,
    ask: async (question) => {
      said.push(question);
      if (!queue.length) throw new Error(`no answer left for: ${question}`);
      return queue.shift();
    },
    say: (line) => said.push(line),
    save: (value) => saved.push(value),
  }).then(
    (name) => ({ name }),
    (error) => ({ error: error.message })
  );
  return { ...outcome, said: said.join('\n'), saved, unused: queue.length };
};
// One part to read, a clinician, three languages, two pages, a name, the sentence.
const everyYes = ['', 'yes', 'yes', 'YES', ' yes ', 'yes', 'yes', ' 陳大文 ', CONFIRMATION];

test('a person who reads, has the lines confirmed, opens the pages and types the sentence can sign', async () => {
  const result = await reader(everyYes);
  assert.equal(result.error, undefined);
  assert.equal(result.unused, 0);
  assert.equal(result.name, '陳大文');
  assert.equal(result.saved.length, 1);
  const line = edition.sections[1].steps[1];
  for (const code of POWER_CUT_LANGUAGES) assert.ok(result.said.includes(`${code}: the line as it was`) && result.said.includes(line.text[code]), code);
  assert.match(result.said, /to be confirmed by: a clinician/u);
  assert.doesNotMatch(result.said, /an electrician/u, 'nobody is asked about lines that did not change');
  for (const { url } of [first, second]) assert.ok(result.said.includes(url));
  assert.match(result.said, /last opened 2026-12-28, but not by a person/u);
  assert.match(result.said, /which anyone can read/u, 'the reader is told where the name goes');
  assert.match(result.said, /Reviewed by 陳大文$/u);

  const [{ text, receipt }] = result.saved;
  const files = { [POWER_CUT_FILES.source]: text, [POWER_CUT_FILES.receipt]: receipt };
  const shelf = openPowerCut({ read: (name) => Buffer.from(files[name]), today });
  assert.equal(shelf.open, true, shelf.reason);
  assert.equal(JSON.parse(receipt).reviewed_by, '陳大文');
  assert.equal(shelf.edition.next_review_due, dayFrom(today, 31));
  for (const id of [first.id, second.id]) {
    const { read, observed_at: seen } = shelf.edition.sources.find((source) => source.id === id);
    assert.deepEqual([read, seen], ['person', today]);
  }
});

test('the reader hears who wrote the last receipt', async () => {
  const receiptFrom = 'commit 0123abc, 2026-12-20, by Some Program, "tidy".';
  const warned = await reader(['no'], { receiptFrom });
  assert.ok(warned.said.includes(receiptFrom));
  assert.match(warned.said, /If that was not a person who had read it, stop/u);
  // An edition that a program calls signed asks for no confirmers: then this line is all there is.
  const same = await reader(['no'], { receiptFrom, last: { ...edition, reviewed_at: '2026-12-20' } });
  assert.match(same.said, /No words changed since then/u);
  assert.ok(same.said.includes(receiptFrom));
  // With no earlier edition everything is shown as new, and there is nothing to doubt.
  assert.ok(!(await reader(['no'], { receiptFrom, last: null })).said.includes(receiptFrom));
});

test('nothing is written when any answer is missing or different', async () => {
  const change = (at, answer) => everyYes.map((yes, i) => (i === at ? answer : yes));
  for (const [answers, reason] of [
    [change(0, 'no'), /power-cut-sign: stopped; nothing was written/u],
    [change(1, 'no'), /stopped at clinician; nothing was written/u],
    [change(1, 'I think so'), /stopped at clinician; nothing was written/u],
    [change(2, ''), /stopped at 中文; nothing was written/u],
    [change(3, 'n'), /stopped at 廣東話; nothing was written/u],
    [change(4, 'no'), /stopped at Español; nothing was written/u],
    [change(5, 'no'), new RegExp(`stopped at ${first.id}; nothing was written`, 'u')],
    [change(6, 'y'), new RegExp(`stopped at ${second.id}; nothing was written`, 'u')],
    [change(7, '   '), /a name of 1 to 80 characters is needed/u],
    [change(7, 'A\nB'), /a name of 1 to 80 characters is needed/u],
    [change(8, 'yes'), /did not match; nothing was written/u],
    [change(8, CONFIRMATION.toUpperCase()), /did not match; nothing was written/u],
    [everyYes.slice(0, -1), /no answer left/u],
  ]) {
    const result = await reader(answers);
    assert.match(result.error ?? '', reason);
    assert.deepEqual(result.saved, []);
  }
});

test('the first signing shows every line in every language and asks for every reader', async () => {
  const result = await reader(Array(40).fill('').concat('stop'), { last: null });
  const parts = [...result.said.matchAll(/^== (.+) \((\d+) of (\d+)\)$/gmu)];
  assert.equal(parts[0][1], 'The boxes at the top');
  assert.equal(Number(parts.at(-1)[3]), parts.length);
  for (const { words } of powerCutLines(edition))
    for (const said of typeof words === 'string' ? [words] : Object.values(words)) assert.ok(result.said.includes(said), said);
  // The clinician comes first, and an empty answer is not a yes.
  assert.match(result.error, /stopped at clinician/u);
  const asked = [];
  await signPowerCut({ text: waiting, before: null, today, say: () => {}, save: () => assert.fail('nothing may be saved'), ask: async (question) => {
    asked.push(question);
    if (/Your name/u.test(question)) throw new Error('far enough');
    return /Enter for the next part/u.test(question) ? '' : 'yes';
  } }).catch(({ message }) => assert.equal(message, 'far enough'));
  const people = asked.filter((question) => /^\n?Has /u.test(question));
  assert.equal(people.length, POWER_CUT_CONFIRMERS.length + 3);
});

test('an unsafe edition cannot be signed, and nobody is asked to read it', async () => {
  const unsafe = structuredClone(edition);
  unsafe.boxes[0].now.en = 'Open a window and lie down.';
  const result = await reader(everyYes, { from: write(unsafe) });
  assert.match(result.error, /cannot be signed: boxes\.ill\.now\.en must say/u);
  assert.equal(result.unused, everyYes.length);
  assert.deepEqual(result.saved, []);
});

test('signing changes only the dates and the pages that were opened', () => {
  const { text } = signedPowerCut(waiting, { today, by: 'A reader', opened: [first.id, second.id] });
  const undo = (value) => value.replace(/("(?:reviewed_at|next_review_due|observed_at|read)":\s*)(?:"[^"]*"|null)/gu, '$1…');
  assert.equal(undo(text), undo(waiting));
  assert.throws(() => signedPowerCut(waiting, { today, by: 'A reader', opened: [second.id] }), new RegExp(`cannot be signed: ${first.id} was not opened within`, 'u'));
  assert.throws(() => signedPowerCut(waiting, { today, by: 'A reader', opened: ['no-such-page'] }), /no source page is called no-such-page/u);
});

test('the list of changes misses no kind of change', () => {
  assert.deepEqual(powerCutChanges(edition, edition), []);
  const ids = powerCutLines(edition).map(({ part, id }) => `${part}/${id}`);
  assert.equal(new Set(ids).size, ids.length, 'every line has a name of its own');
  const changed = structuredClone(edition);
  changed.boxes[2].more[0].text.es = 'Otra frase.';
  changed.never_indoors.text.yue = '另一句。';
  changed.boundary.zh = '另一句话。';
  changed.sections[2].title.en = 'New heading';
  changed.sections[3].steps[1].source_ids = [first.id];
  changed.sections[4].steps[0].confirm_by = ['electrician'];
  changed.say[3].text.en = 'New words to say.';
  changed.places[0].numbers[0].display = '998';
  changed.places[1].name.en = 'New place name';
  changed.places_first.en.reverse();
  changed.words.numbers.en = 'New small word';
  changed.rights = 'New rights.';
  changed.sources[5].url = 'https://example.org/moved';
  changed.sources[1].publisher_local.yue = '另一個部門';
  const shown = powerCutChanges(edition, changed);
  for (const expected of ['machine, say', 'never indoors', 'does not know', 'heading', 'drink', 'save-phone', 'cable', 'great-britain, danger 998', 'northern-ireland, name', 'shown first in English', 'numbers', 'rights', changed.sources[5].id, changed.sources[1].id])
    assert.ok(shown.some(({ id }) => id === expected), expected);
  assert.ok(shown.some(({ words, was }) => words === null && was.id === 'great-britain, danger 999'), 'a number that was taken out is shown too');
});

test('taking a confirmer off a line is shown, and still asks the one who was taken off', async () => {
  const last = structuredClone(edition);
  last.reviewed_at = '2026-11-28';
  const now = structuredClone(edition);
  const step = now.sections.flatMap(({ steps }) => steps).find(({ confirm_by: who }) => who.join() === 'electrician');
  step.confirm_by = [];
  const [line, ...others] = powerCutChanges(last, now);
  assert.deepEqual([line.id, line.confirm, line.lost, others], [step.id, [], ['electrician'], []]);
  const result = await reader(['', 'no'], { from: write(now), last });
  assert.match(result.said, /no longer names: an electrician/u);
  assert.match(result.said, /1 lines need an electrician/u);
  assert.match(result.error, /stopped at electrician; nothing was written/u);
  // A line that is taken out whole asks them as well.
  now.sections[5].steps.pop();
  const gone = powerCutChanges(last, now).filter(({ words }) => words === null);
  assert.deepEqual(gone.map(({ id, confirm }) => [id, confirm]), [['stairlift', last.sections[5].steps.at(-1).confirm_by]]);
});

test('how and when a page was opened is shown when it changed', async () => {
  const last = structuredClone(edition);
  last.reviewed_at = '2026-11-28';
  const now = structuredClone(edition);
  Object.assign(now.sources[4], { read: 'page', observed_at: dayFrom(today, -3) });
  const [line, ...others] = powerCutChanges(last, now);
  assert.deepEqual([line.part, line.id, others], ['Source pages', now.sources[4].id, []]);
  assert.ok(line.was.words.endsWith(`last opened ${today}, by: person`), line.was.words);
  assert.ok(line.words.endsWith(`last opened ${dayFrom(today, -3)}, by: page`), line.words);
  const result = await reader(['stop'], { from: write(now), last });
  assert.ok(result.said.includes(line.was.words) && result.said.includes(line.words));
});

test('numbers that change places are shown, because the first one stands at the top of the page', () => {
  const swapped = structuredClone(edition);
  const [{ id, numbers }] = swapped.places;
  assert.deepEqual(numbers.slice(0, 2).map(({ use }) => use), ['danger', 'danger']);
  numbers.unshift(numbers.splice(1, 1)[0]);
  const [line, ...others] = powerCutChanges(edition, swapped);
  assert.deepEqual([line.id, others], [`${id}, in this order`, []]);
  assert.match(line.was.words, /^danger 999, danger 112, /u);
  assert.match(line.words, /^danger 112, danger 999, /u);
});

test('pages wait when they were opened too long ago, or when no person has opened a page behind the boxes', () => {
  const page = (date, read, behind = []) => ({ boxes: [{ source_ids: behind }], never_indoors: { source_ids: [] }, sources: [{ id: 'x', url: 'https://example.org/', observed_at: date, read }] });
  const at = (date, read = 'page', behind = [], signed = page(date, read)) => pagesToOpen(page(date, read, behind), today, signed).length;
  assert.equal(at(dayFrom(today, -POWER_CUT_SOURCE_AGE_DAYS)), 0);
  assert.equal(at(dayFrom(today, -POWER_CUT_SOURCE_AGE_DAYS - 1)), 1);
  assert.equal(at(today, 'reading-tool'), 1);
  assert.equal(at(today, 'person'), 0);
  assert.equal(at(today, 'page', ['x']), 1);
  assert.equal(at(today, 'person', ['x']), 0);
  // "A person opened it" counts only when the last signed edition says the same.
  assert.equal(at(today, 'person', [], null), 1);
  assert.equal(at(today, 'person', [], page(today, 'page')), 1);
  assert.equal(at(today, 'person', [], page(dayFrom(today, -31), 'person')), 1);
});

test('a page is not taken as opened by a person because the file says so', async () => {
  const typed = structuredClone(edition);
  typed.sources[1].read = 'person'; // what only signing writes
  // One more part to read, which shows the word that was typed in.
  const result = await reader(['', ...everyYes], { from: write(typed) });
  assert.equal(result.error, undefined);
  assert.equal(result.unused, 0, 'then the same questions as before');
  assert.match(result.said, /== Source pages /u);
  assert.ok(result.said.includes(`${second.url}\nlast opened ${today}, but no signed edition says by whom`));
});

test('without a person at a terminal the command refuses and writes nothing', () => {
  const files = Object.values(POWER_CUT_FILES).map((name) => join(GUIDE, name));
  const read = () => files.map((file) => readFileSync(file, 'utf8'));
  const untouched = read();
  for (const [args, reason] of [
    [[], /power-cut-sign: a person has to run this at a terminal; nothing was written/u],
    [['--yes'], /power-cut-sign: this command takes no options/u],
  ]) {
    const run = spawnSync(process.execPath, [COMMAND, ...args], { encoding: 'utf8', input: `${'\n'.repeat(20)}${'yes\n'.repeat(80)}A script\n${CONFIRMATION}\n` });
    assert.equal(run.status, 1);
    assert.match(run.stderr, reason);
    assert.equal(run.stdout, '');
  }
  assert.deepEqual(read(), untouched);
});

test('the command answers when it is reached through a link', (t) => {
  const elsewhere = mkdtempSync(join(tmpdir(), 'mindicraft-sign-'));
  t.after(() => rmSync(elsewhere, { recursive: true }));
  symlinkSync(GUIDE, join(elsewhere, 'guide'));
  const run = spawnSync(process.execPath, [join(elsewhere, 'guide', 'power-cut-sign.mjs')], { encoding: 'utf8', input: '' });
  assert.deepEqual([run.status, /a person has to run this at a terminal/u.test(run.stderr)], [1, true], 'it does not end in silence');
});
