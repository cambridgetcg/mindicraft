// The drawn emblems, checked on the finished pages: one beside the name of
// every shelf, on every room and sign that had an emoji, and no emoji left.
// The data keeps its emoji for agents and older clients. verify-home-build
// runs this.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { EMBLEMS, emblem } from '../guide/emblems.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (...parts) => readFileSync(join(DIST, ...parts), 'utf8');
const source = (name) => JSON.parse(readFileSync(join(GUIDE, name), 'utf8'));
const tree = source('tree.json');
const languages = source('langs.json').languages;
const esc = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const count = (text, part) => text.split(part).length - 1;

// ---------- the shelves ----------
for (const { code, strings } of languages) {
  const home = read(code, 'index.html');
  for (const { key, title, i18n, guides } of tree.domains) {
    const name = esc((code !== 'en' && i18n?.[code]?.title) || title);
    const where = `${code}/${key}`;
    assert.ok(home.includes(`<span class="bay-name">${emblem(key)} ${name}</span>`), `${where}: in the plan`);
    assert.ok(home.includes(`<h2>${emblem(key)} <a href="/${code}/${key}/">${name}</a></h2>`), `${where}: over its guides`);

    const shelf = read(code, key, 'index.html');
    assert.ok(shelf.includes(`<header class="bay-title">${emblem(key, { plate: true })}\n<p class="bay-kicker">`), `${where}: on its own page`);
    assert.ok(shelf.includes(`<h1>${name}</h1>`), `${where}: the title is words alone`);

    for (const { slug } of guides) {
      const guide = read(code, key, slug, 'index.html');
      assert.ok(guide.includes(` · ${emblem(key)}&nbsp;${name}</a></p>`), `${where}/${slug}: in the way back, never parted from the name`);
      assert.equal(count(guide, `<span class="chip">${emblem('time')} `), 1, `${where}/${slug}: beside the time`);
      assert.ok(guide.includes(`<summary>${emblem('margin')} ${esc(strings.marginInvite)}</summary>`), `${where}/${slug}: at the margin`);
    }
  }
}

// ---------- the rooms ----------
const patterns = read('patterns', 'index.html');
for (const { key, title } of tree.domains) {
  assert.equal(count(patterns, emblem(key)), 2, `/patterns/ ${key}: in the drawing and in words`);
  assert.ok(patterns.includes(`<strong>${emblem(key)} ${esc(title)}</strong>`), `/patterns/ ${key}`);
}
const rooms = { remedies: ['remedies', 'healing'], 'remedies/healing-arts': ['healing'], frontier: ['frontier'], agents: ['agents'] };
for (const { name } of readdirSync(join(DIST, 'frontier'), { withFileTypes: true }).filter((entry) => entry.isDirectory()))
  rooms[`frontier/${name}`] = ['frontier'];
for (const [room, keys] of Object.entries(rooms)) {
  const page = read(room, 'index.html');
  assert.equal(count(page, 'class="emblem'), keys.length * 2, `/${room}/: its emblems and no other`);
  for (const key of keys) assert.equal(count(page, `>${emblem(key)} `), 1, `/${room}/: ${key}, with words after it`);
}
assert.ok(!read('wildfire', 'index.html').includes('class="emblem'), 'wildfire help stays bare');

// ---------- every page ----------
// Only the page's icon is still an emoji. The signs that stay are plain
// characters: the crossed swords, the moon, the warning triangle, the tick.
const drawn = new Set(Object.keys(EMBLEMS).flatMap((key) => [emblem(key), emblem(key, { plate: true })]));
const emoji = [...new Set(tree.domains.map((domain) => domain.emoji.replace('\uFE0F', '')))];
const pages = readdirSync(DIST, { recursive: true }).filter((path) => path.endsWith('.html'));
let seen = 0;
for (const path of pages) {
  const html = read(path).replace(/<link rel="icon"[^\n]*\n/gu, '');
  const left = html.match(/\p{Emoji_Presentation}|\uFE0F/gu);
  assert.equal(left, null, `${path}: an emoji is left, ${left}`);
  for (const sign of emoji) assert.ok(!html.includes(sign), `${path}: ${sign} is left`);
  for (const [svg] of html.matchAll(/<svg class="emblem[\s\S]*?<\/svg>/gu)) {
    assert.ok(drawn.has(svg), `${path}: an emblem that is not in the set`);
    seen += 1;
  }
}

// ---------- the data and the stylesheet ----------
for (const file of ['tree', 'patterns']) {
  const { domains } = JSON.parse(read('api', `${file}.json`));
  assert.deepEqual(domains.map((domain) => domain.emoji), tree.domains.map((domain) => domain.emoji), `/api/${file}.json keeps its emoji`);
}
const css = read('style.css');
assert.match(css, /\.emblem \{[^}]*width: 1\.25em; height: 1\.25em;/u, 'an emblem is as tall as the words beside it');
assert.match(css, /@media \(forced-colors: active\) \{ \.emblem \{ --emblem-accent: currentColor !important; \} \}/u, 'chosen colours reach the accent');
assert.doesNotMatch(css, /\.pattern-map-canvas svg/u, 'the map of joins sizes its own drawing, not the emblems on it');

console.log(`verified the emblems: ${tree.domains.length} shelves and ${new Set(Object.values(rooms).flat()).size} rooms drawn on one grid, ${seen} on ${pages.length} pages, no emoji left on a page, the data unchanged`);
