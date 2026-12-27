// The look of the hall, checked on the finished book: what a reader sees in
// Chinese, on a phone and on paper, and that the older rooms use its parts.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = join(new URL('..', import.meta.url).pathname, 'guide', 'dist');
const read = (path) => readFileSync(join(DIST, path), 'utf8');
const css = read('style.css');
const bare = css.replace(/\/\*[\s\S]*?\*\//gu, '');
const all = [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
// Wildfire help and the season's leaf have rules of their own.
const rules = all.filter(({ selector }) => !/wildfire|season|\.sv-/u.test(selector));

// ---------- Chinese ----------
// Small capitals shrink Chinese to four fifths, so its labels do without them.
const labels = all.find(({ selector, body }) => /html\[lang="zh"\] :is\(\.book-kicker/u.test(selector) && /font-variant-caps/u.test(body));
assert.ok(labels, 'Chinese labels have a rule of their own');
assert.match(labels.body, /font-variant-caps: normal/u, 'Chinese labels at full size');
for (const label of ['.card-kicker', '.system-kicker', '.catalogue-kicker', '.bay-kicker', '.hall-plan h2'])
  assert.equal(labels.selector.split(label).length - 1, 2, `${label} is full size in both`);
assert.match(bare, /:lang\(zh\), :lang\(yue\) \{ font-synthesis-style: none; \}/u, 'no sheared Chinese');
assert.match(bare, /:is\(em, i, cite\):is\(:lang\(zh\), :lang\(yue\)\) \{ font-style: normal; \}/u);
// The book face lives in one place, once in Simplified and once in Traditional.
assert.match(bare, /:root \{[^}]*--book: [^;]*"Songti SC"/u);
assert.match(bare, /:lang\(yue\) \{\s*--book: [^;]*"Songti TC"[^;]*;\s*\}/u, 'Cantonese gets a Traditional book face');
for (const { selector, body } of rules)
  if (/Songti SC/u.test(body)) assert.equal(selector, ':root', `${selector} must ask for var(--book)`);
assert.match(bare, /:is\(h1, h2, h3, p, li,[^{]*\):is\(:lang\(zh\), :lang\(yue\)\) \{ text-wrap: pretty; \}/u, 'no character left alone on a line');
assert.match(bare, /:is\(\.root-languages span, \.hero h1,[^{]*\{\s*text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere;/u, 'the title page breaks at its commas');
for (const code of ['zh', 'yue']) {
  const guide = read(`${code}/fire/bow-drill/index.html`);
  assert.match(guide, /<div class="box needs"><strong>[^<]+：<\/strong>/u, `${code}: a full-width colon`);
  assert.match(read(`${code}/system/index.html`), /<aside class="system-boundary">\s*<strong>[^<]+。<\/strong>/u, `${code}: a full-width stop`);
}

// ---------- sizes, corners ----------
for (const { selector, body } of rules) {
  for (const [, size] of body.matchAll(/font(?:-size)?:[^;]*?\b([\d.]+)rem/gu))
    assert.ok(Number(size) >= 0.75, `${selector}: ${size}rem is too small to read`);
  // Furniture is square. Only an arch, a pill or a stamp is round.
  for (const [, radius] of body.matchAll(/border-radius: ([^;]+)/gu))
    for (const value of radius.split(/[\s/]+/u))
      assert.ok(/^(?:0|999px|50%|var\(--corner\)|0\.[123]\d?rem)$/u.test(value) || /^(?:50% 50%|999px|0)/u.test(radius), `${selector}: corner ${radius}`);
}

// ---------- the rooms ----------
const rooms = ['patterns', 'cognition', 'remedies', 'remedies/healing-arts', 'frontier', 'castle', 'agents'];
rooms.push(...readdirSync(join(DIST, 'remedies'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => `remedies/${name}`));
for (const room of rooms) assert.match(read(`${room}/index.html`), /<body class="hall-room\b/u, `${room} stands in the hall`);
assert.doesNotMatch(read('wildfire/index.html'), /hall-room/u, 'wildfire help keeps its own plain look');

// Shelves carry the numerals they have in the hall, in the drawing and in words.
const patterns = read('patterns/index.html');
for (const numeral of ['I', 'IV', 'IX', 'XVII'])
  assert.equal(patterns.split(new RegExp(`>${numeral}<`, 'u')).length - 1, 2, `shelf ${numeral} twice on /patterns/`);

// On a phone the map of tests is a list: each reading says whose it is.
const cognition = read('cognition/index.html');
assert.equal((cognition.match(/<td role="cell" data-scope="(?:System|Agent|Collective)">/gu) || []).length, 27);
assert.match(cognition, /<table role="table"/u, 'still a table to a screen reader when it is stacked');
assert.match(css, /@media screen and \(max-width: 720px\) \{\s*\.cognition-map-scroll[\s\S]*?content: attr\(data-scope\);/u);

// Code on /agents/ can be read to its end: it wraps, and no remark trails a call.
const agents = read('agents/index.html');
const code = agents.match(/<pre><code>([\s\S]*?)<\/code><\/pre>/u)[1];
assert.match(css, /\.guide pre \{[^}]*white-space: pre-wrap;[^}]*overflow-wrap: anywhere;/u);
const remarks = code.split('\n').filter((line) => line.includes('// '));
assert.ok(remarks.length > 10, 'the calls are still explained');
for (const line of remarks) assert.match(line, /^<span class="note">\/\/ /u, line);

const castle = read('castle/index.html');
assert.match(castle, /--castle-gold: var\(--amber\);/u, 'the Castle uses a gold that can be read');
assert.doesNotMatch(castle, /#9a721f/iu);
for (const path of ['404.html', 'zh/404.html', 'yue/404.html', 'es/404.html'])
  assert.match(read(path), /<main class="root-main not-found">\s*<svg class="hall-mark"/u, `${path}: the hall is still there`);

// ---------- paper ----------
const paper = css.slice(css.indexOf('/* The rooms on paper'));
assert.match(paper, /\.hall-room details::details-content \{ content-visibility: visible; display: block; \}/u, 'folded parts print');
assert.match(paper, /:is\(\.hall-room, \.field-card, \.card-back\) :is\(h2, h3, h4, summary\) \{ break-after: avoid; \}/u, 'a warning heading is never left alone at the foot of a page');
assert.match(paper, /\[lang="yue"\], html\[lang="yue"\] \.sv-label \{\s*font-family: [^;]*"Songti TC", "Heiti TC"/u, 'Cantonese keeps its bold words on paper');

console.log(`verified the look: ${rooms.length} rooms in the hall, Chinese at full size, code that wraps, nothing under 12px`);
