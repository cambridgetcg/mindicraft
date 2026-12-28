import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  WILDFIRE_SOURCE_AGE_DAYS,
  fillWildfireWords,
  prepareWildfireHelp,
} from '../guide/wildfire.mjs';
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
const before = JSON.parse(waitingText);
before.paths[0].steps[0].text = 'The sentence as it was.';

// A reader who answers from a list, and a disk that remembers what was saved.
const reader = async (answers, { from = waitingText, last = before, receiptFrom } = {}) => {
  const said = [];
  const saved = [];
  const queue = [...answers];
  const outcome = await signWildfire({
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
  assert.equal(result.said, '', 'it stops before a person reads an edition that cannot be published');

  unsafe.paths[0].steps = JSON.parse(waitingText).paths[0].steps;
  unsafe.paths[0].steps[1].text = 'Take any road.\u001b[2K';
  const hidden = await reader([], { from: JSON.stringify(unsafe, null, 2) });
  assert.match(hidden.error, /unsafe control text/u);
  assert.equal(hidden.said, '', 'no terminal code reaches the screen');
});

test('the reader hears who wrote the last receipt, and how many pages nobody asks about', async () => {
  const receiptFrom = 'commit 0123abc, 2026-08-03, by Some Program, "tidy".';
  const { said } = await reader(['no'], { receiptFrom });
  assert.ok(said.includes(receiptFrom));
  assert.match(said, /If that was not a person who had read it, stop/u);

  // Every date set to today by hand: nobody is asked, so the new dates are listed.
  const fresh = JSON.parse(waitingText);
  for (const source of fresh.sources) source.observed_at = today;
  const result = await reader(['', 'A reader', CONFIRMATION], {
    from: JSON.stringify(fresh, null, 2),
    last: JSON.parse(waitingText),
  });
  assert.equal(result.saved.length, 1);
  assert.match(result.said, /New dates for "last opened", as the file gives them/u);
  assert.ok(result.said.includes(`${first.id}: ${seen} -> ${today}`));
  assert.ok(result.said.includes(`${second.id}: ${seen} -> ${today}`));
  assert.match(result.said, /The other 63 have a later date in the file, and you are not asked/u);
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

test('no word, address, or order can change without being shown', () => {
  // Not shown on purpose: the two review dates, which signing sets, and the schema name,
  // of which the validator allows only one.
  const quiet = new Set(['schema_version', 'reviewed_at', 'next_review_due']);
  const places = [];
  const visit = (value, path) => {
    if (typeof value === 'string' && !quiet.has(path.at(-1))) places.push(path);
    if (Array.isArray(value) && value.length > 1 && path.at(-1) !== 'card_notes') places.push(path);
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) visit(child, [...path, key]);
    }
  };
  visit(edition, []);
  assert.ok(places.length > 500);
  for (const path of places) {
    const changed = structuredClone(edition);
    const parent = path.slice(0, -1).reduce((value, key) => value[key], changed);
    const key = path.at(-1);
    // Ids join records, so another valid one is used here.
    if (path.includes('card_links')) {
      const { links } = edition.regions.find(({ id }) => id === key);
      parent[key] = links.find((link) => link.source_id !== parent[key]).source_id;
    } else if (path.includes('card_notes')) parent[key] = 'canada';
    else if (Array.isArray(parent[key])) parent[key].reverse();
    else if (key === 'source_id' || path.at(-2) === 'source_ids') {
      parent[key] = edition.sources.at(parent[key] === edition.sources.at(-1).id ? 0 : -1).id;
    } else parent[key] = `${parent[key]} changed`;
    // A renamed step that "Go to step" still names stops the command instead.
    let shown = 1;
    try {
      shown = wildfireChanges(edition, changed).length;
    } catch (error) {
      assert.match(error.message, /^wildfire: leave-now has no [a-z-]+ step$/u, path.join('.'));
    }
    assert.notEqual(shown, 0, path.join('.'));
  }
});

test('the page a number comes from, a new order, and a new kind of source have names', () => {
  const shown = (mutate) => {
    const changed = structuredClone(edition);
    mutate(changed);
    return JSON.stringify(wildfireChanges(edition, changed));
  };
  const number = shown((value) => { value.regions[1].emergency.source_id = 'fema-hurt'; });
  assert.match(number, /page the number comes from/u);
  const links = shown((value) => { value.regions[1].links.reverse(); });
  assert.match(links, /order of the links/u);
  assert.ok(links.includes(`1. ${edition.regions[1].links[0].label}`));
  assert.ok(links.includes(`1. ${edition.regions[1].links.at(-1).label}`));
  assert.match(shown((value) => { value.support_needs.reverse(); }), /order of the requests/u);
  assert.match(shown((value) => { value.sources[0].kind = 'public-health-guidance'; }), /\(public-health-guidance, /u);
  const steps = shown((value) => {
    value.page_words.text_files.shelter = value.page_words.text_files.shelter.replace('take-shelter', 'caught-outside');
  });
  assert.match(steps, /before: Told to take shelter, or too late to leave\? Go to step 5\./u);
  assert.match(steps, /now: {4}Told to take shelter, or too late to leave\? Go to step 6\./u);
  // A date typed out reads the same today and is wrong after the next review.
  const typed = shown((value) => {
    value.page_words.labels.text_dates = fillWildfireWords(edition, value.page_words.labels.text_dates);
  });
  assert.match(typed, /text dates, as the file writes it.*\{reviewed_at\}/u);
});

test('words that the last signed file did not hold are listed once, in groups, with a reason', async () => {
  const last = JSON.parse(waitingText);
  delete last.page_words;
  const changes = wildfireChanges(last, JSON.parse(waitingText));
  assert.equal(changes.length, 8);
  assert.ok(changes.every(({ title }) => title.endsWith(', listed for the first time')));
  const shown = changes.flatMap(({ lines }) => lines).join('\n');
  assert.doesNotMatch(shown, /before:|nothing: this is new/u);
  for (const words of [
    'shelter answer: Take shelter now.',
    'cannot leave: Cannot get out.',
    'Go to step 5.',
    'Leave at once, or take shelter if local authorities tell you to.',
    'australia: State and territory warning services, with its note',
  ]) {
    assert.ok(shown.includes(words), words);
  }
  const { said } = await reader(['', '', '', '', '', '', '', 'no'], { last });
  assert.match(said, /Many were on the page before, but no signature covered them\./u);
  assert.match(said, /== The box at the top of the page, listed for the first time \(1 of 8\)/u);
});

test('pages wait only when they were opened too long ago', () => {
  const at = (date) => ({ sources: [{ id: 'x', observed_at: date }] });
  assert.equal(pagesToOpen(at(dayFrom(today, -WILDFIRE_SOURCE_AGE_DAYS)), today).length, 0);
  assert.equal(pagesToOpen(at(seen), today).length, 1);
});

test('without a terminal, as from a pipe, the command refuses and writes nothing', () => {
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
