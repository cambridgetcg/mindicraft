import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { WILDFIRE_SOURCE_AGE_DAYS, prepareWildfireHelp } from '../guide/wildfire.mjs';
import { assertWildfireReview } from '../guide/wildfire-review.mjs';
import {
  CONFIRMATION,
  pagesToOpen,
  signWildfire,
  signedWildfire,
  wildfireChanges,
} from '../guide/wildfire-sign.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const COMMAND = join(GUIDE, 'wildfire-sign.mjs');
const text = readFileSync(join(GUIDE, 'wildfire.json'), 'utf8');
const edition = JSON.parse(text);
const today = edition.reviewed_at;
const dayFrom = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
// Two pages wait for a person here, whatever waits in the committed edition.
const [first, second] = edition.sources;
const seen = dayFrom(today, -WILDFIRE_SOURCE_AGE_DAYS - 1);
const waitingText = `${JSON.stringify(
  {
    ...edition,
    sources: edition.sources.map((source) => ({
      ...source,
      observed_at: source.id === first.id || source.id === second.id ? seen : today,
    })),
  },
  null,
  2
)}\n`;
const before = structuredClone(edition);
before.paths[0].steps[0].text = 'The sentence as it was.';

// A reader who answers from a list, and a disk that remembers what was saved.
const reader = async (answers, { from = waitingText, last = before } = {}) => {
  const said = [];
  const saved = [];
  const queue = [...answers];
  const outcome = await signWildfire({
    text: from,
    before: last,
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

test('a person who reads, opens every page, and types the sentence can sign', async () => {
  const result = await reader(['', 'yes', 'YES ', ' 陳大文 ', CONFIRMATION]);
  assert.equal(result.error, undefined);
  assert.equal(result.unused, 0);
  assert.equal(result.saved.length, 1);
  assert.match(result.said, /before: The sentence as it was\./u);
  assert.ok(result.said.includes(edition.paths[0].steps[0].text));
  assert.ok(result.said.includes(first.url) && result.said.includes(second.url));
  assert.match(result.said, /Reviewed by 陳大文$/u);

  const [{ text: signed, receipt }] = result.saved;
  assert.doesNotMatch(receipt, /陳大文/u, 'the name goes in the commit message, not the receipt');
  assert.doesNotThrow(() =>
    assertWildfireReview(JSON.parse(receipt), { 'wildfire.json': signed }, { today })
  );
  const prepared = prepareWildfireHelp(JSON.parse(signed), {
    sourceBytes: Buffer.from(signed),
    today,
  });
  assert.ok(prepared.source.sources.every(({ observed_at: date }) => date === today));
  assert.equal(prepared.source.next_review_due, dayFrom(today, 31));
});

test('nothing is written when any answer is missing or different', async () => {
  for (const [answers, reason] of [
    [['no'], /stopped; nothing was written/u],
    [['', 'no'], new RegExp(`stopped at ${first.id}; nothing was written`, 'u')],
    [['', 'yes', ''], new RegExp(`stopped at ${second.id}; nothing was written`, 'u')],
    [['', 'yes', 'yes', '   '], /a name of 1 to 80 characters is needed/u],
    [['', 'yes', 'yes', 'A\nB'], /a name of 1 to 80 characters is needed/u],
    [['', 'yes', 'yes', 'A reader', 'yes'], /did not match; nothing was written/u],
    [['', 'yes', 'yes', 'A reader', CONFIRMATION.toLowerCase()], /did not match/u],
    [['', 'yes', 'yes', 'A reader'], /no answer left/u],
  ]) {
    const result = await reader(answers);
    assert.match(result.error ?? '', reason, answers.join(' / '));
    assert.deepEqual(result.saved, []);
  }
});

test('an unsafe edition cannot be signed, even by a person', async () => {
  const unsafe = JSON.parse(waitingText);
  unsafe.paths[0].steps[0].text = 'Stay and protect property.';
  const result = await reader(['', 'yes', 'yes', 'A reader', CONFIRMATION], {
    from: JSON.stringify(unsafe, null, 2),
  });
  assert.match(result.error, /immediate evacuation over property/u);
  assert.deepEqual(result.saved, []);
});

test('signing changes only the dates it was told about', () => {
  const { text: signed } = signedWildfire(waitingText, { today, opened: [first.id, second.id] });
  const undo = (value) => value.replace(/"(\d{4}-\d{2}-\d{2})"/gu, '"date"');
  assert.equal(undo(signed), undo(waitingText));
  assert.throws(
    () => signedWildfire(waitingText, { today, opened: [first.id] }),
    new RegExp(`\\(${second.id}\\) was not observed within`, 'u'),
    'a page that was not opened still stops the edition'
  );
  assert.throws(
    () => signedWildfire(waitingText, { today, opened: ['no-such-page'] }),
    /no source page is called no-such-page/u
  );
});

test('the list of changes misses no kind of change', () => {
  assert.deepEqual(wildfireChanges(edition, edition), []);
  const changed = structuredClone(edition);
  changed.paths[1].steps[0].text = 'New step words.';
  changed.paths[1].steps[1].source_ids = [first.id];
  changed.paths[2].say = 'New words to say.';
  changed.paths[3].steps.splice(1, 1);
  changed.support_needs[0].ask = 'New request.';
  changed.regions[1].scope = 'New introduction.';
  changed.regions[1].emergency.display = '000';
  changed.regions[1].emergency.call = 'tel:000';
  changed.regions[2].links[0].purpose = 'New purpose.';
  changed.boundary.live_status = 'New status.';
  changed.sources[5].url = 'https://example.org/moved';
  const shown = JSON.stringify(wildfireChanges(edition, changed));
  for (const expected of [
    'New step words.',
    'same words, other sources',
    'New words to say.',
    '(taken out)',
    'New request.',
    'New introduction.',
    'emergency number',
    'tel:000',
    'New purpose.',
    'New status.',
    'https://example.org/moved',
  ]) {
    assert.ok(shown.includes(expected), expected);
  }
  const everything = JSON.stringify(wildfireChanges(null, edition));
  for (const path of edition.paths) {
    for (const step of path.steps) assert.ok(everything.includes(step.id), step.id);
  }
});

test('pages wait only when they were opened too long ago', () => {
  const at = (date) => ({ sources: [{ id: 'x', observed_at: date }] });
  assert.equal(pagesToOpen(at(dayFrom(today, -WILDFIRE_SOURCE_AGE_DAYS)), today).length, 0);
  assert.equal(pagesToOpen(at(seen), today).length, 1);
});

test('without a person at a terminal the command refuses and writes nothing', () => {
  const files = ['wildfire.json', 'wildfire-review.json'].map((name) => join(GUIDE, name));
  const read = () => files.map((file) => readFileSync(file, 'utf8'));
  const untouched = read();
  for (const [args, reason] of [
    [[], /a person has to run this at a terminal; nothing was written/u],
    [['--yes'], /takes no options/u],
  ]) {
    const run = spawnSync(process.execPath, [COMMAND, ...args], {
      encoding: 'utf8',
      input: `${'\n'.repeat(20)}${'yes\n'.repeat(80)}A script\n${CONFIRMATION}\n`,
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, reason);
    assert.equal(run.stdout, '');
  }
  assert.deepEqual(read(), untouched);
});
