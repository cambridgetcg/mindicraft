// Power cut at home, as built. With a signature that fits, the page is whole
// and everything that should lead to it does. Without one, nothing in the built
// site names it. Either way the rest of the book is there.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { POWER_CUT_FILES, POWER_CUT_LANGUAGES, openPowerCut } from '../guide/power-cut.mjs';
import { POWER_CUT_MARK } from '../guide/xenia-worker.js';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (...parts) => readFileSync(join(DIST, ...parts), 'utf8');
const shelf = openPowerCut({ read: (name) => readFileSync(join(GUIDE, name)), today: new Date().toISOString().slice(0, 10) });
const languages = JSON.parse(readFileSync(join(GUIDE, 'langs.json'), 'utf8')).languages;
const home = (code) => read(code, 'index.html');
const ADDRESS = /power-cut\b/u;

for (const { code } of languages) {
  assert.match(home(code), /<aside class="wildfire-home-door"/u, `${code}: wildfire help stands, whatever this shelf does`);
  assert.ok(existsSync(join(DIST, code, 'first-night')), `${code}: and so does the book`);
}
assert.ok(existsSync(join(DIST, 'wildfire', 'index.html')));

if (!shelf.open) {
  for (const { code } of languages) assert.ok(!existsSync(join(DIST, code, 'power-cut')), `${code}: no page (${shelf.reason})`);
  assert.ok(!existsSync(join(DIST, 'api', 'power-cut')), 'no data');
  // The worker knows the address and answers 404 there; no reader sees its code.
  const files = readdirSync(DIST, { recursive: true }).filter((path) => /\.(?:html|json|mjs|js|txt|xml)$/u.test(path) && path !== '_worker.js');
  for (const path of files) assert.doesNotMatch(read(path), /\/power-cut\/|powerCut|power_cut/u, `${path}: no link to a page that is not there`);
  console.log(`verified power cut at home: closed, with no page, data or link in ${files.length} files (${shelf.reason})`);
} else {
  const { edition } = shelf;
  assert.deepEqual(JSON.parse(read('api', 'power-cut', 'index.json')), JSON.parse(JSON.stringify(shelf.api)));
  const sitemap = read('sitemap.xml');
  const every = edition.places.flatMap(({ numbers }) => numbers.map(({ call }) => call).filter(Boolean));
  for (const { code, strings } of languages) {
    assert.ok(POWER_CUT_LANGUAGES.includes(code));
    const page = read(code, 'power-cut', 'index.html');
    const address = `https://mindicraft.com/${code}/power-cut/`;
    assert.match(page, new RegExp(`<html lang="${code}">`, 'u'));
    assert.ok(page.includes(shelf.pages[code].body), `${code}: the signed words, whole`);
    assert.doesNotMatch(page, /<script/u, `${code}: no script at all`);
    assert.ok(page.includes(`<link rel="canonical" href="${address}">`), code);
    for (const other of languages) assert.ok(page.includes(`<link rel="alternate" hreflang="${other.code}" href="https://mindicraft.com/${other.code}/power-cut/">`), code);
    // The first heading and straight into the four boxes. Under the first one is
    // a place the worker fills once the review has run out.
    assert.ok(page.includes('</h1>\n<div class="power-cut-boxes">\n<section class="power-cut-box" id="ill"'), code);
    assert.ok(page.includes(`</section>\n${POWER_CUT_MARK}\n<section class="power-cut-box" id="gas"`), code);
    assert.equal(page.split(POWER_CUT_MARK).length, 2, `${code}: one notice at most`);
    assert.deepEqual([...page.matchAll(/<section class="power-cut-box" id="([a-z]+)"/gu)].map(([, id]) => id), ['ill', 'gas', 'machine', 'cable'], code);
    assert.ok(every.every((call) => page.includes(`href="${call}"`)), `${code}: every number`);
    assert.equal(read(code, 'power-cut', 'quick.txt'), shelf.pages[code].text);
    assert.ok(sitemap.includes(`<loc>${address}</loc>`), `${code}: in the sitemap`);

    const box = home(code).match(/<div class="season-co"[\s\S]*?<\/div>/u)?.[0];
    if (box) assert.ok(box.includes(`<a href="/${code}/power-cut/">${strings.rooms.powerCut.open}`), `${code}: the season's power-cut box leads here`);
    const [, words] = home(code).match(new RegExp(`<a class="room" href="/${code}/power-cut/" hreflang="${code}" data-search="([^"]+)">`, 'u'));
    for (const word of { en: ['power', 'blackout', 'outage'], zh: ['停电', '没电', '家里停电了', '突然停电'], yue: ['停電', '冇電', '突然停電'], es: ['apagon', 'luz'] }[code]) assert.ok(words.includes(word), `${code}: search finds it by ${word}`);
  }
  assert.ok(read('index.html').includes('<a href="/en/power-cut/">'), 'the cover');
  assert.ok(read('agents', 'index.html').includes('<a href="/api/power-cut/index.json">'), 'the page for agents');
  const index = JSON.parse(read('api', 'index.json'));
  assert.match(index.endpoints.power_cut, /^\/api\/power-cut\/index\.json — /u);
  assert.equal(index.power_cut_review.next_review_due, edition.next_review_due);
  assert.match(read('mindicraft.mjs'), /export const powerCut = /u);
  for (const file of ['llms.txt', 'agent.txt']) assert.match(read(file), ADDRESS, file);

  // On paper nothing stays folded, and no number is dropped.
  const style = read('style.css');
  assert.match(style, /@media print \{[^@]*\.power-cut details::details-content \{ content-visibility: visible; display: block; \}/u);
  assert.doesNotMatch(style, /\.power-cut-(?:box|call|never|numbers|past)[^{}]*\{[^}]*display: none/u);
  console.log(`verified power cut at home: ${languages.length} languages, ${shelf.counts.steps} steps, ${shelf.counts.numbers} numbers in ${shelf.counts.places} places, ${shelf.counts.sources} sources, signed until ${edition.next_review_due}`);
}
