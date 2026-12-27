// What every built page shares: one stylesheet address that changes with the
// stylesheet, a door in the reader's language, and controls that stay out of
// sight until there is a script to answer them. verify-home-build runs this.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (...parts) => readFileSync(join(DIST, ...parts), 'utf8');
const languages = JSON.parse(readFileSync(join(GUIDE, 'langs.json'), 'utf8')).languages;
const pages = readdirSync(DIST, { recursive: true })
  .filter((path) => path.endsWith('.html'))
  .map((path) => [relative('.', path), read(path)]);

// Caches keep /style.css for hours and pages for none. The address names the
// bytes, so a new page can never be drawn with an old stylesheet.
const mark = createHash('sha256').update(read('style.css')).digest('hex').slice(0, 8);
for (const [path, html] of pages) {
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/gu)].map(([, href]) => href);
  assert.deepEqual(sheets, [`/style.css?v=${mark}`], `${path}: the stylesheet, by its contents`);
  // The hall is a line drawing by itself; unstyled, SVG shapes fill in black.
  for (const [hall] of html.matchAll(/<svg class="hall-mark"[\s\S]*?<\/svg>/gu)) {
    assert.match(hall, /^<svg [^>]*width="\d+" height="\d+" fill="none" stroke="currentColor"/u, `${path}: hall drawing`);
    assert.match(hall, /<g fill="currentColor" fill-opacity="0\.5" stroke="none"><rect/u, `${path}: hall books`);
  }
}

// Every home page leads to every room outside the tree, in its own language,
// and says once that the rooms are in English.
const ROOMS = {
  wildfire: '/wildfire/',
  remedies: '/remedies/',
  healing: '/remedies/healing-arts/',
  patterns: '/patterns/',
  frontier: '/frontier/',
  cognition: '/cognition/',
  castle: '/castle/',
  agents: '/agents/',
};
const keys = (value) =>
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, keys(inner)])) : '';
for (const { code, strings } of languages) {
  for (const part of ['rooms', 'english', 'nav', 'search', 'notFound'])
    assert.deepEqual(keys(strings[part]), keys(languages[0].strings[part]), `${code}: the same ${part} words`);
  const home = read(code, 'index.html');
  const list = home.slice(home.indexOf('<nav class="home-shelves"'), home.indexOf('</nav>', home.indexOf('<nav class="home-shelves"')));
  assert.ok(list.includes(`<h2 id="home-shelves-title">${strings.moreShelves}</h2>`), `${code}: the rooms have a name`);
  const from = code === 'en' ? '' : `#from-${code}`;
  const doors = [...list.matchAll(/<a class="room" href="([^"]+)" hreflang="en" data-search="[^"]+"><strong>([^<]+)<\/strong> <span>([^<{]+)<\/span><\/a>/gu)];
  assert.deepEqual(
    doors.map(([, href, name]) => [href, name]),
    Object.entries(ROOMS).map(([key, href]) => [href + from, strings.rooms[key].name]),
    `${code}: every room, in order`
  );

  // Without script the search box could not answer, so it is not there.
  assert.match(home, /<form class="search" role="search" hidden>/u, `${code}: the search waits for its script`);
  assert.match(home, /<\/form>\s*<script>document\.querySelector\('\.search'\)\.hidden = false;<\/script>/u);
  assert.match(home, /<nav class="hall-plan" id="plan"/u, `${code}: the plan needs no script`);
}
