import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAVING } from '../guide/offline.mjs';
import worker, { SEASON_MARKS } from '../guide/xenia-worker.js';
import './verify-pages-build.mjs';
import './verify-look-build.mjs';
import './verify-offline-build.mjs';
import './verify-emblems-build.mjs';
import './verify-scripts-build.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDE = join(REPO, 'guide');
const DIST = join(GUIDE, 'dist');
const read = (path) => readFileSync(path, 'utf8');
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const season = JSON.parse(read(join(GUIDE, 'season.json')));
const languages = JSON.parse(read(join(GUIDE, 'langs.json'))).languages;
const root = read(join(DIST, 'index.html'));
const today = new Date().toISOString().slice(0, 10);
const current = today <= season.check_by;

for (const language of languages) {
  const home = read(join(DIST, language.code, 'index.html'));
  const at = home.indexOf('<section class="season" id="season"');
  const pin = home.indexOf('<a class="season-pin" href="#season">');
  if (!current) {
    assert.equal(at, -1, `${language.code}: a season past ${season.check_by} must not be published`);
    assert.equal(pin, -1, `${language.code}: no pin for a season that came down`);
    continue;
  }
  // The door: wildfire help first, then the season's notice, then the title
  // page. The leaf itself follows the catalogue and comes before the shelves.
  const door = home.indexOf('class="wildfire-home-door"');
  assert.ok(door >= 0 && door < pin, `${language.code}: wildfire door stays first`);
  assert.ok(pin < home.indexOf('class="hero book-hero"'), `${language.code}: the season is pinned at the door`);
  assert.ok(at > home.indexOf('<section class="catalogue"'), `${language.code}: the catalogue comes before the leaf`);
  assert.ok(at < home.indexOf('id="contents"'), `${language.code}: the leaf comes before the shelves`);
  // Spaces that hold a name or a number together read as plain spaces here.
  const leaf = home.slice(at, home.indexOf('</section>', at)).replaceAll('\u00a0', ' ');
  const words = season.languages[language.code];
  for (const key of ['title', 'lede', 'where']) assert.ok(leaf.includes(esc(words[key])), `${language.code}: ${key}`);
  assert.match(leaf, new RegExp(`data-check-by="${season.check_by}"`, 'u'));
  assert.match(leaf, /<p class="season-stale" role="note" hidden>/u);
  assert.match(leaf, /<svg viewBox="[^"]+" role="img" aria-labelledby="season-svg-title season-svg-desc">/u);
  assert.ok(leaf.includes(`href="${season.outlook.url}"`), `${language.code}: outlook source`);
  for (const source of season.carbon_monoxide_sources)
    assert.ok(leaf.includes(`href="${source.url}"`), `${language.code}: carbon monoxide source ${source.name}`);
  const folds = leaf.split('<li><details><summary>').slice(1).map((part) => part.slice(0, part.indexOf('</details></li>')));
  // Each reader opens their own place, in the order the edition lists them.
  assert.equal(folds.length, words.places.length, `${language.code}: one fold per place`);
  words.places.forEach((place, i) => {
    const at = `${language.code}: ${place.place}`;
    const [summary, inside] = folds[i].split('</summary>');
    // Closed, the fold names the place and says which way the outlook leans.
    assert.ok(summary.includes(`<span>${esc(place.place)}</span>`), `${at} is named`);
    for (const lean of place.leans) assert.ok(summary.includes(esc(words.leans[lean])), `${at} leans ${lean}`);
    // Open, what is expected and what has happened stand in lines of their own.
    const lines = inside.split('<p').slice(1);
    const line = (label, text) => lines.filter((p) => p.includes(`<b>${esc(label)}</b>`) && p.includes(esc(text))).length;
    assert.equal(line(words.ahead, place.ahead), 1, `${at} outlook`);
    assert.equal(line(words.so_far, place.so_far ?? ''), place.so_far === null ? 0 : 1, `${at} so far`);
    for (const source of place.sources) assert.ok(inside.includes(`href="${esc(source.url)}"`), `${at} source`);
    for (const slug of place.guides) assert.ok(inside.includes(`/${slug}/"`), `${at} card ${slug}`);
  });
  // The number on the sketch is explained under it, with its source.
  const caption = leaf.slice(leaf.indexOf('<figcaption>'), leaf.indexOf('</figcaption>'));
  assert.ok(caption.includes(`href="${esc(season.sea_anomaly_url)}"`), `${language.code}: sea temperature source`);
  for (const value of [season.sea_anomaly_c, season.sea_relative_c]) {
    const number = new Intl.NumberFormat(words.date_locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
    assert.ok(caption.includes(`${number} °C`), `${language.code}: caption explains ${number} °C`);
  }
  assert.doesNotMatch(leaf, /\{\w+\}/u, `${language.code}: every slot is filled`);
  // Every guide link opens a page that exists, in this language.
  const links = [...leaf.matchAll(/href="(\/[a-z]+\/[a-z-]+\/[a-z-]+\/)"/gu)].map((m) => m[1]);
  assert.ok(links.length >= season.print.length, `${language.code}: print links`);
  for (const link of links) {
    assert.ok(link.startsWith(`/${language.code}/`), `${language.code}: ${link} stays in its language`);
    assert.ok(existsSync(join(DIST, link, 'index.html')), `${language.code}: ${link} exists`);
  }
  // The stale check runs only after the leaf it reads, and takes the pin down.
  assert.match(home.slice(at), /<\/section>\n<script>\(\(\) => \{\n  const leaf = document\.getElementById\('season'\);/u);
  assert.match(home.slice(at), /const pin = document\.querySelector\('\.season-pin'\);\n  if \(pin\) pin\.hidden = true;/u);
}

// The day after its check date the worker sends the same files without the
// forecast. Asked here of the finished pages, with only the clock moved on.
if (current) {
  const files = { fetch: async (request) => new Response(read(join(DIST, new URL(request.url).pathname.replace(/\/$/u, '/index.html')))) };
  const Today = globalThis.Date;
  const on = async (day, path) => {
    globalThis.Date = class extends Today {
      constructor(...args) { super(...(args.length ? args : [`${day}T00:00:00Z`])); }
    };
    try {
      return await (await worker.fetch(new Request(`https://mindicraft.com${path}`, { headers: { accept: 'text/html' } }), { ASSETS: files }, {})).text();
    } finally {
      globalThis.Date = Today;
    }
  };
  const next = new Date(Date.parse(`${season.check_by}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  for (const [path, code] of [['/', 'en'], ...languages.map((language) => [`/${language.code}/`, language.code])]) {
    const built = files.fetch({ url: `https://mindicraft.com${path}` }).then((page) => page.text());
    assert.equal(await on(season.check_by, path), await built, `${path}: whole through ${season.check_by}`);
    const later = (await on(next, path)).replaceAll('\u00a0', ' ');
    const words = season.languages[code];
    for (const trace of [...SEASON_MARKS, 'class="season', 'id="season"', '#season"', season.outlook.url, esc(words.kicker), esc(words.title), esc(words.lede)])
      assert.ok(!later.includes(trace), `${path} on ${next}: ${trace} is still there`);
    // Nothing else goes with it: the page without its marked pieces is the rest.
    assert.ok(later.endsWith('</html>') && later.length > (await built).length / 4, `${path}: the page is still whole`);
    for (const part of path === '/' ? ['class="wildfire-entry"', 'class="root-languages"', 'class="root-how"'] : ['class="wildfire-home-door"', 'class="hero book-hero"', ...(SAVING ? ['data-copy='] : []), 'class="craft-law"', 'id="contents"', 'makeSearch('])
      assert.ok(later.includes(part), `${path} keeps ${part}`);
  }
}

// The contents: every guide once per home, as a row the search and the
// System can find; the full cards stay on the domain pages.
const tree = JSON.parse(read(join(GUIDE, 'tree.json')));
const css = read(join(DIST, 'style.css'));
assert.match(css, /^\[hidden\] \{ display: none !important; \}$/mu, 'search must be able to hide rows, whatever else styles them');
for (const language of languages) {
  const home = read(join(DIST, language.code, 'index.html'));
  for (const domain of tree.domains) {
    for (const guide of domain.guides) {
      const rows = home.split(`data-guide-card="${guide.slug}"`).length - 1;
      assert.equal(rows, 1, `${language.code}: ${guide.slug} appears once in the contents`);
    }
    const page = read(join(DIST, language.code, domain.key, 'index.html'));
    assert.match(page, /<div class="grid"><a class="card"/u, `${language.code}/${domain.key} keeps full cards`);
  }
  assert.match(home, /<ol class="toc"><li><a class="card" href=/u);
  assert.match(home, /const find = makeSearch\(/u, `${language.code}: the search that forgives`);
}

// The hall: a plan with every shelf, shelf marks in tree order, and the way
// back. Marks are I·1, I·2 … on the home, the shelf pages and the guides.
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
assert.ok(tree.domains.length <= ROMAN.length);
for (const language of languages) {
  const home = read(join(DIST, language.code, 'index.html'));
  const plan = home.slice(home.indexOf('<nav class="hall-plan" id="plan"'), home.indexOf('</nav>', home.indexOf('class="hall-plan"')));
  assert.ok(plan.length > 0, `${language.code}: plan of the hall`);
  assert.match(home, /document\.body\.classList\.toggle\('is-searching', !!hits\);/u);
  tree.domains.forEach((domain, di) => {
    const shelf = ROMAN[di];
    assert.ok(plan.includes(`<a href="#${domain.key}"><span class="bay-mark">${shelf}</span>`), `${language.code}: plan → ${domain.key}`);
    assert.ok(home.includes(`<section class="domain" id="${domain.key}">`), `${language.code}: ${domain.key} has its anchor`);
    const page = read(join(DIST, language.code, domain.key, 'index.html'));
    assert.ok(page.includes(`<p class="bay-kicker">${language.strings.hall.shelf} ${shelf}</p>`), `${language.code}/${domain.key}: shelf number`);
    const sep = ['zh', 'yue'].includes(language.code) ? '：' : ': ';
    if (di > 0) assert.ok(page.includes(`href="/${language.code}/${tree.domains[di - 1].key}/">${language.strings.hall.prevShelf}${sep}${ROMAN[di - 1]} · `), `${language.code}/${domain.key}: previous shelf`);
    if (di < tree.domains.length - 1) assert.ok(page.includes(`href="/${language.code}/${tree.domains[di + 1].key}/">${language.strings.hall.nextShelf}${sep}${ROMAN[di + 1]} · `), `${language.code}/${domain.key}: next shelf`);
    domain.guides.forEach((guide, gi) => {
      const mark = `<span class="shelfmark">${shelf}·${gi + 1}</span>`;
      const row = home.indexOf(`data-guide-card="${guide.slug}"`);
      assert.equal(home.indexOf(mark, row), home.indexOf('<span class="shelfmark"', row), `${language.code}: ${guide.slug} is ${shelf}·${gi + 1}`);
      assert.ok(home.slice(row, home.indexOf('>', row)).includes(`data-mark="${shelf.toLowerCase()}.${gi + 1}"`), `${language.code}: ${guide.slug} searchable by mark`);
      const path = join(DIST, language.code, domain.key, guide.slug, 'index.html');
      if (!existsSync(path)) return;
      const html = read(path);
      assert.ok(html.includes(`<p class="callno">${shelf}·${gi + 1}</p>`), `${path}: call number`);
      const shelfNav = html.slice(html.indexOf('<nav class="shelf"'));
      assert.equal(shelfNav.split('aria-current="page"').length - 1, 1, `${path}: this guide marked once on its shelf`);
      assert.equal(shelfNav.split('<li>').length - 1, domain.guides.length, `${path}: the whole shelf`);
    });
  });
}

// Night reading: a hidden button and a stored choice on pages that already run
// script; pages that promise no script stay without it and follow the system.
for (const language of languages) {
  for (const path of [
    join(DIST, language.code, 'index.html'),
    join(DIST, language.code, 'fire', 'spark-fire', 'index.html'),
  ]) {
    const html = read(path);
    assert.match(html, /<button class="theme-toggle" type="button" data-theme-toggle aria-pressed="false" title="[^"]+" hidden>/u, path);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /localStorage\.getItem\('mindicraft-theme'\)/u, `${path}: choice applied before paint`);
    assert.match(html, /localStorage\.setItem\('mindicraft-theme'/u, path);
  }
}
for (const path of [join(DIST, 'index.html'), join(DIST, 'wildfire', 'index.html')]) {
  const html = read(path);
  assert.doesNotMatch(html, /data-theme-toggle|mindicraft-theme/u, path);
}
assert.match(css, /:root\[data-theme="night"\] \{/u);
assert.match(css, /@media \(prefers-color-scheme: dark\) \{\n  :root:not\(\[data-theme="day"\]\) \{/u);
// Chinese on paper: Chrome on a Mac drops PingFang text from PDFs, so the
// print faces name ones that embed, and the diagram never asks for the UI face.
assert.match(css, /@media print \{\n  body, \.sv-label \{\n    font-family: [^;]*"Hiragino Sans GB"/u);
assert.match(css, /html\[lang="yue"\] body, \[lang="yue"\], html\[lang="yue"\] \.sv-label \{\n    font-family: [^;]*"Hiragino Sans CNS"/u);
for (const stack of css.slice(css.lastIndexOf('/* Faces for paper.')).match(/font-family:[^;]+;/gu).slice(0, 2))
  assert.doesNotMatch(stack, /PingFang/u, 'no PingFang on paper');
assert.doesNotMatch(css.match(/\.sv-label \{[^}]+\}/u)[0], /-apple-system/u, 'diagram labels use a face that embeds');
// Paper is always paper: the print palette comes after every night rule.
assert.ok(css.lastIndexOf('@media print {\n  :root:not([data-theme="print"]), :root[data-theme] {') > css.lastIndexOf('[data-theme="night"]'));

const entry = root.indexOf('class="season-entry"');
if (current) {
  assert.ok(entry > root.indexOf('class="wildfire-entry"') && root.indexOf('class="root-languages"') < entry, 'the season waits until a language can be chosen');
  for (const language of languages) assert.ok(root.includes(`href="/${language.code}/#season"`), language.code);
} else {
  assert.equal(entry, -1, 'the cover must not point at a season that came down');
}
assert.doesNotMatch(root, /<script\b/u);

console.log(
  `verified the home pages: ${
    current
      ? `the season ahead (${season.id}) in ${languages.length} languages, sourced, comes down after ${season.check_by}`
      : `the season ahead (${season.id}) is off every page after ${season.check_by}`
  }; contents rows for every guide; a plan of the hall and shelf marks on every shelf and guide; night reading only where script already runs`
);
