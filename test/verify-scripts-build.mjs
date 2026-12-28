// The scripts on the finished pages, run once. The other verifiers look for
// pieces of text; a missing bracket or a misspelled name passes them all, and
// then a box appears that never answers. Here every script on every page has to
// parse and run in a stand-in page (stand-in-page.mjs), and each control has to
// do its work. verify-home-build runs this.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import worker, { MARGIN_TERMS } from '../guide/xenia-worker.js';
import { standInPage } from './stand-in-page.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const SITE = 'https://mindicraft.com';
const read = (path) => readFileSync(join(DIST, path), 'utf8');
const source = (name) => JSON.parse(readFileSync(join(GUIDE, name), 'utf8'));
const languages = source('langs.json').languages;
const searchWords = source('search-words.json').guides;
const files = readdirSync(DIST, { recursive: true }).map(String);
const pages = files.filter((path) => path.endsWith('.html'));
// Lets everything that waits on an answer come to its end.
const settled = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((done) => setImmediate(done));
};

// ---------- every script on every page ----------
let scripts = 0;
for (const path of pages) {
  const page = standInPage(read(path));
  for (const script of page.document.querySelectorAll('script')) {
    if (script.type === 'application/json') assert.doesNotThrow(() => JSON.parse(script.textContent), `${path}: ${script.id}`);
    scripts += 1;
  }
  assert.doesNotThrow(() => page.run(), `${path}: its scripts run`);
}
const modules = files.filter((path) => path.endsWith('.mjs'));
for (const path of modules) {
  const { status, stderr } = spawnSync(process.execPath, ['--check', join(DIST, path)], { encoding: 'utf8' });
  assert.equal(status, 0, `${path} does not parse: ${stderr}`);
}

for (const { code, strings } of languages) {
  // ---------- the search ----------
  const home = read(`${code}/index.html`);
  const { document, run, fire } = standInPage(home);
  run();
  const search = document.getElementById('q');
  const said = document.getElementById('found');
  const shown = () => document.querySelectorAll('.toc [data-search]:not([hidden])').map(({ dataset }) => dataset.guideCard);
  const every = shown().length;
  const type = (words) => {
    search.value = words;
    search.fire('input');
    return shown();
  };
  assert.equal(document.querySelector('.search').hidden, false, `${code}: the search box comes with its script`);
  const [word] = searchWords['dig-a-latrine'][code].split(/[\s,、]+/u);
  assert.ok(type(word).includes('dig-a-latrine') && shown().length < every, `${code}: ${word} finds the latrine`);
  assert.ok(document.body.classList.contains('is-searching') && said.textContent, `${code}: and says how many were found`);
  assert.equal(type('IV·3').length, 1, `${code}: a shelf mark finds one guide`);
  assert.deepEqual([type('qqqqxxxx').length, said.textContent], [0, strings.noResults]);
  assert.deepEqual([type('').length, said.textContent, document.body.classList.contains('is-searching')], [every, '', false], `${code}: an empty box shows the book again`);
  search.value = word;
  fire('pageshow');
  assert.ok(shown().length < every, `${code}: words the browser put back are searched for`);
  search.form.fire('submit');

  // ---------- night reading ----------
  for (const path of [`${code}/index.html`, `${code}/fire/bow-drill/index.html`]) {
    const storage = new Map();
    const open = (options = {}) => {
      const page = standInPage(read(path), { storage, ...options });
      page.run();
      const button = page.document.querySelector('[data-theme-toggle]');
      assert.equal(button.hidden, false, `${path}: the night switch comes with its script`);
      return { button, night: () => [page.document.documentElement.dataset.theme, button.getAttribute('aria-pressed')] };
    };
    const day = open();
    assert.deepEqual(day.night(), [undefined, 'false']);
    day.button.click();
    assert.deepEqual(day.night(), ['night', 'true'], path);
    const next = open();
    assert.deepEqual(next.night(), ['night', 'true'], `${path}: the next page keeps it`);
    next.button.click();
    assert.deepEqual(open({ dark: true }).night(), ['day', 'false'], `${path}: a choice comes before the system's`);
    const blocked = open({ storage: null, dark: true });
    assert.deepEqual(blocked.night(), [undefined, 'true']);
    blocked.button.click();
    assert.deepEqual(blocked.night(), ['day', 'false'], `${path}: it works where nothing can be kept`);
  }

  // ---------- the season's own check ----------
  const last = home.match(/<section class="season"[^>]* data-check-by="([^"]+)"/u)?.[1];
  if (last) {
    const on = (day) => {
      const page = standInPage(home, { day });
      page.run();
      const leaf = page.document.getElementById('season');
      return { page, state: [leaf.classList.contains('is-stale'), leaf.querySelector('.season-stale').hidden, page.document.querySelector('.season-pin').hidden] };
    };
    assert.deepEqual(on(`${last}T23:59:59Z`).state, [false, true, false], `${code}: in date through ${last}`);
    const { page, state } = on(new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString());
    assert.deepEqual(state, [true, false, true], `${code}: out of date the day after`);
    page.fire('beforeprint');
    assert.ok(page.document.querySelectorAll('#season details').every((place) => place.open), `${code}: every place prints whole`);
  }

  // ---------- the card's print button ----------
  let printed = 0;
  const guide = read(`${code}/fire/bow-drill/index.html`);
  const card = standInPage(guide, { print: () => { printed += 1; }, setTimeout: (work) => work() });
  card.run();
  const print = card.document.querySelector('.card-print');
  assert.equal(print.hidden, false);
  print.click();
  card.fire('beforeprint');
  assert.ok(printed === 1 && card.document.documentElement.classList.contains('print-card'), `${code}: prints the card alone`);
  card.fire('afterprint');
  card.fire('beforeprint');
  assert.ok(!card.document.documentElement.classList.contains('print-card'), `${code}: the browser's own print is the whole guide`);

  // ---------- the margin box, with the site's own worker behind it ----------
  const kept = new Map();
  const env = {
    MARGIN_RATE_KEY: 'only-for-this-check-32-bytes-long!',
    MARGINS: {
      get: async (key) => kept.get(key) ?? null,
      put: async (key, value) => void kept.set(key, value),
      list: async ({ prefix }) => ({ keys: [...kept.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
    },
    ASSETS: { fetch: async (request) => new Response(read(new URL(request.url).pathname)) },
  };
  let trouble = null;
  let sent = 0;
  const margin = standInPage(guide, {
    fetch: async (path, init) => {
      sent += 1;
      const answer = await worker.fetch(new Request(SITE + path, { ...init, headers: { ...init.headers, 'cf-connecting-ip': '203.0.113.9' } }), env, {});
      if (trouble) return trouble();
      return answer;
    },
  });
  margin.run();
  const part = (id) => margin.document.getElementById(id);
  const notes = () => [...kept.keys()].filter((key) => key.startsWith('margin:bow-drill:'));
  const send = async (note, { publish = true, retain = true } = {}) => {
    part('mnote').value = note;
    part('mpublish').checked = publish;
    part('mretain').checked = retain;
    part('msend').click();
    // The worker does real cryptography, which takes its own time on a busy machine.
    for (let i = 0; i < 500 && part('msend').disabled; i += 1) await new Promise((done) => setTimeout(done, 10));
    await settled();
    assert.equal(part('msend').disabled, false, `${code}: the button comes back`);
    return part('mmsg').textContent;
  };
  assert.equal(margin.document.querySelector('.marginbox').hidden, false, `${code}: the margin box comes with its script`);
  await send('  ');
  assert.equal(await send('a note', { retain: false }), strings.marginChoiceRequired);
  assert.equal(sent, 0, `${code}: nothing leaves the page before both choices`);
  assert.equal(await send('It works better with dry ivy.'), `${strings.marginThanks} ${strings.marginSaveRemoval}`);
  assert.equal(notes().length, 1);
  const entry = JSON.parse(kept.get(notes()[0]));
  assert.deepEqual([entry.note, entry.lang, entry.terms_version, entry.choices.fold], ['It works better with dry ivy.', code, MARGIN_TERMS.schema_version, false]);
  assert.match(part('mreceipt').value, new RegExp(`^curl --request DELETE --header 'Authorization: Bearer [^']+' '${SITE}/margin/bow-drill/${entry.id}'$`, 'u'), `${code}: the way to take it back`);
  assert.deepEqual([part('mreceipt').hidden, part('mnote').value, part('mpublish').checked], [false, '', false]);
  assert.match(await send('x'.repeat(2001)), /No note was stored/u, `${code}: a refusal is passed on`);
  assert.deepEqual([part('mreceipt').hidden, part('mlook').hidden], [true, true]);
  // The note lands and the answer is lost, or comes from something on the way.
  for (const lost of [() => { throw new TypeError('Failed to fetch'); }, () => new Response('<h1>Bad gateway</h1>', { status: 502 })]) {
    trouble = lost;
    const before = notes().length;
    assert.equal(await send('A note whose answer is lost.'), strings.marginFail, code);
    assert.equal(notes().length, before + 1);
    assert.equal(part('mlook').hidden, false, `${code}: and where to look before sending it twice`);
    assert.equal(part('mlook').querySelector('a').href, '/margin/bow-drill');
    assert.equal(part('mnote').value, 'A note whose answer is lost.', `${code}: the words are still there`);
  }
  // The store itself fails while it writes: the site's own words, and the way to look.
  trouble = null;
  const { put } = env.MARGINS;
  env.MARGINS.put = async (key, value) => {
    await put(key, value);
    if (key.startsWith('margin:')) throw new Error('lost after the write');
  };
  assert.match(await send('A note the store lost sight of.'), /before you send it again/u, code);
  assert.equal(part('mlook').hidden, false);
  env.MARGINS.put = put;
  await send('One more.');
  assert.deepEqual([part('mlook').hidden, part('mreceipt').hidden], [true, false], `${code}: a note that arrived needs no looking`);
}

// ---------- the search over the Castle's map ----------
const map = JSON.parse(read('api/castle/index.json'));
const castle = standInPage(read('castle/index.html'), { fetch: async (path) => new Response(read(path)) });
castle.run();
await settled();
const status = castle.document.getElementById('castle-status');
const cards = () => castle.document.querySelectorAll('.castle-card').length;
assert.deepEqual([castle.document.getElementById('castle-controls').hidden, cards()], [false, 40]);
assert.ok(status.textContent.startsWith(`${map.count} doorways.`));
castle.document.getElementById('castle-more').click();
assert.equal(cards(), 80);
castle.document.getElementById('castle-search').value = map.entries[0].title;
castle.document.getElementById('castle-search').fire('input');
assert.ok(cards() > 0 && cards() <= 40 && castle.document.querySelectorAll('.castle-card strong').some(({ textContent }) => textContent === map.entries[0].title), 'the Castle map finds an entry by its title');
const shut = standInPage(read('castle/index.html'));
shut.run();
await settled();
assert.match(shut.document.getElementById('castle-status').textContent, /could not be loaded/u);
assert.equal(shut.document.getElementById('castle-controls').hidden, true);

console.log(`verified the scripts: ${scripts} on ${pages.length} pages and ${modules.length} modules parse and run; search, night, season, print, margin and the Castle map each did their work in a stand-in page`);
