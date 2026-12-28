import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDE = join(REPO, 'guide');
const DIST = join(GUIDE, 'dist');
const read = (path) => readFileSync(path, 'utf8');
const css = read(join(DIST, 'style.css'));
const tree = JSON.parse(read(join(GUIDE, 'tree.json')));

// Every shelf has its mark, and every mark a page points at was cut.
const cut = new Set([...read(join(DIST, 'marks.svg')).matchAll(/<symbol id="([^"]+)"/gu)].map((m) => m[1]));
for (const domain of tree.domains) assert.ok(cut.has(domain.key), `${domain.key} has a mark`);
const pages = readdirSync(DIST, { recursive: true }).filter((path) => path.endsWith('.html'));
let used = 0;
for (const page of pages) {
  const html = read(join(DIST, page));
  for (const [, name] of html.matchAll(/<use href="\/marks\.svg\?v=[0-9a-f]{6}#([^"]+)"/gu)) {
    assert.ok(cut.has(name), `${page}: mark ${name} exists`);
    used += 1;
  }
  used += html.split('<svg class="mark').length - 1 - (html.match(/<use href="\/marks/gu) || []).length;
  assert.match(html, /<link rel="stylesheet" href="\/style\.css\?v=[0-9a-f]{6}">/u, `${page}: versioned stylesheet`);
  // The look is self-contained: no page asks another site for a face or a picture.
  assert.doesNotMatch(html, /<(?:link rel="(?:stylesheet|icon|preload|preconnect)"|script|img|use)[^>]*(?:href|src)="(?:https?:)?\/\//u, page);
}
for (const [, url] of css.matchAll(/url\("(\/[^"]+)"\)/gu)) assert.ok(existsSync(join(DIST, url)), `${url} is published`);
assert.doesNotMatch(css.replaceAll('http://www.w3.org/2000/svg', '').replace(/\/\*[\s\S]*?\*\//gu, ''), /https?:/u, 'the stylesheet asks no other site for anything');
for (const file of ['cover.svg', 'icon.svg', 'icon-180.png', 'og.png']) assert.ok(existsSync(join(DIST, file)), file);

// Contrast, measured on the palette itself, by day and by night.
const palette = (block) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+): (#[0-9a-f]{6});/gu)].map((m) => [m[1], m[2]]));
const blockAfter = (start) => css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)));
const day = palette(blockAfter(':root {\n  color-scheme: light;'));
const system = palette(blockAfter('  :root:not([data-theme="day"]) {\n    color-scheme: dark;'));
const night = palette(blockAfter(':root[data-theme="night"] {\n  color-scheme: dark;'));
assert.deepEqual(system, night, 'night by the system and night by the switch are one palette');
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
let lowest = Infinity;
for (const [name, colours] of [['day', day], ['night', night]]) {
  for (const [text, grounds] of [
    ...['ink', 'muted', 'dye', 'ember', 'leaf', 'amber', 'system-control-ink'].map((t) => [t, ['bg', 'panel']]),
    ['cloth', ['vat', 'vat-lit']],
    ['cloth-soft', ['vat']],
  ]) {
    for (const ground of grounds) {
      const ratio = contrast(colours[text], colours[ground]);
      lowest = Math.min(lowest, ratio);
      assert.ok(ratio >= 4.5, `${name}: ${text} on ${ground} is ${ratio.toFixed(2)}:1`);
    }
  }
}

// Wildfire help fetches no typeface: nothing has to arrive but the words.
assert.match(css, /\.wildfire-body \{\n  --text: -apple-system[^;]+;\n  --display: var\(--text\);/u);
assert.match(read(join(DIST, 'wildfire', 'index.html')), /<body class="wildfire-body">/u);
assert.match(css, /\.help-body \{\n  --text: -apple-system[^;]+;\n  --display: var\(--text\);/u);

// Chinese headings: every character a heading shows was cut into the face.
const kept = JSON.parse(read(join(GUIDE, 'brand', 'heading-characters.json')));
for (const [code, characters] of Object.entries(kept)) {
  const missing = new Set();
  for (const page of pages.filter((path) => path.startsWith(`${code}/`))) {
    const html = read(join(DIST, page));
    if (html.includes('<body class="help-body">')) {
      assert.doesNotMatch(html, /\/fonts\/|<script/u, `${page}: help for a disaster waits for nothing but its words`);
      continue;
    }
    assert.match(html, new RegExp(`<link rel="stylesheet" href="/fonts/song-${code}\\.css\\?v=[0-9a-f]{6}">`, 'u'), page);
    for (const [, inside] of html.matchAll(/<(?:h[123]|label class="search-label")[^>]*>([\s\S]*?)<\/(?:h[123]|label)>/gu)) {
      for (const character of inside.replace(/<[^>]+>/gu, '').match(/\p{Script=Han}/gu) || []) {
        if (!characters.includes(character)) missing.add(character);
      }
    }
  }
  assert.equal(missing.size, 0, `${code} headings use ${[...missing].join('')}, not cut yet: run guide/brand/cut-fonts.py`);
}
// Bold that closes after full-width punctuation must not show its asterisks.
for (const page of pages) assert.doesNotMatch(read(join(DIST, page)).replace(/<script[\s\S]*?<\/script>/gu, ''), /\*\*[^<*\n]{1,60}\*\*/u, `${page}: raw ** marks`);

console.log(`verified the look: ${cut.size} marks, ${used} uses on ${pages.length} pages, nothing fetched from elsewhere, lowest text contrast ${lowest.toFixed(1)}:1`);
