// What every built page shares: one stylesheet address that changes with the
// stylesheet, a door in the reader's language, and controls that stay out of
// sight until there is a script to answer them. verify-home-build runs this.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (...parts) => readFileSync(join(DIST, ...parts), 'utf8');
const languages = JSON.parse(readFileSync(join(GUIDE, 'langs.json'), 'utf8')).languages;
const pages = readdirSync(DIST, { recursive: true })
  .filter((path) => path.endsWith('.html'))
  .map((path) => [path, read(path)]);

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

// On the cover, choosing a language comes right after the wildfire door, before
// anything else to read. Each choice is marked with the language it opens.
const cover = read('index.html');
const order = ['class="wildfire-entry"', '<h1 id="root-title">', 'class="root-languages"', 'class="root-how"', 'class="root-shelves"'].map(
  (part) => cover.indexOf(part)
);
assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `the cover's order: ${order}`);
assert.ok(!cover.slice(order[1], order[2]).includes('href='), 'the first links after the title are the languages');
for (const { code, name } of languages)
  assert.ok(cover.includes(`<a lang="${code}" hreflang="${code}" href="/${code}/"><strong>${name}</strong>`), `cover: ${code}`);

// Every home page leads to every room outside the tree, in its own language,
// and says once that the rooms are in English. Power cut at home has a page in
// each language, and is there only while its signature is good.
const powerCut = existsSync(join(DIST, 'api', 'power-cut', 'index.json'));
const ROOMS = {
  wildfire: '/wildfire/',
  ...(powerCut && { powerCut: '/power-cut/' }),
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
  const doors = [...list.matchAll(/<a class="room" href="([^"]+)" hreflang="([a-z]+)" data-search="[^"]+"><strong>([^<]+)<\/strong> <span>([^<{]+)<\/span><\/a>/gu)];
  assert.deepEqual(
    doors.map(([, href, language, name]) => [href, language, name]),
    Object.entries(ROOMS).map(([key, href]) =>
      key === 'powerCut' ? [`/${code}${href}`, code, strings.rooms[key].name] : [href + from, 'en', strings.rooms[key].name]
    ),
    `${code}: every room, in order`
  );
  // The Night button names the pages it cannot change, Power cut at home among
  // them only when that page is in the book.
  const [, hint] = home.match(/<button [^>]*data-theme-toggle[^>]* title="([^"]+)"/u);
  assert.doesNotMatch(hint, /[{}]/u, code);
  assert.ok(hint.includes(strings.theme.pages), `${code}: the hint names Wildfire help`);
  assert.equal(hint.includes(strings.rooms.powerCut.name), powerCut, `${code}: the hint and the power-cut page`);

  // Without script the search box could not answer, so it is not there.
  assert.match(home, /<form class="search" role="search" hidden>/u, `${code}: the search waits for its script`);
  assert.match(home, /<\/form>\s*<script>document\.querySelector\('\.search'\)\.hidden = false;<\/script>/u);
  assert.match(home, /<nav class="hall-plan" id="plan"/u, `${code}: the plan needs no script`);
}

// Every page but the cover, the 404s and the door to the privacy page (which,
// like the cover, only asks for a language) starts with a way past its header.
const front = new Map(pages);
const own = (path) => ['index.html', 'privacy/index.html'].includes(path) || path.endsWith('404.html');
const english = languages.find(({ code }) => code === 'en').strings;
const speaks = (code) => `lang="${code}" hreflang="${code}" href="`;
for (const [path, html] of pages) {
  assert.match(html, /<html lang="(?:en|zh|yue|es)">/u, `${path}: says its language`);
  assert.equal(html.split(' id="main"').length - 1, own(path) ? 0 : 1, `${path}: one main`);
  if (own(path)) continue;
  assert.match(html, /<body[^>]*>\n<a class="skip" href="#main">[^<]+<\/a>\n<header/u, `${path}: skip link first`);
  // Two lists of links on one page need two names.
  for (const [nav] of html.matchAll(/<nav\b[^>]*>/gu)) assert.match(nav, /aria-label(?:ledby)?="[^"]+"/u, `${path}: ${nav}`);
}

// A page in the book switches language in place. A room that is only in English
// says so, leads to the book in all four, and greets whoever came from another
// language's home page in that language. Wildfire help keeps its header bare.
const header = (html) => html.slice(html.indexOf('<header'), html.indexOf('</header>'));
const greeted = languages.filter(({ code }) => code !== 'en');
let rooms = 0;
for (const [path, html] of pages) {
  if (own(path)) continue;
  const [code] = path.split('/');
  const inBook = languages.some((language) => language.code === code);
  const greetings = [...html.matchAll(/<p class="greeting" id="from-(\w+)" lang="(\w+)">([^<]+) <a href="([^"]+)">/gu)];
  if (inBook) {
    const rest = path.slice(code.length + 1).replace(/index\.html$/u, '');
    assert.equal(greetings.length, 0, `${path}: already in the reader's language`);
    for (const other of languages.filter((language) => language.code !== code))
      assert.ok(header(html).includes(`${speaks(other.code)}/${other.code}/${rest}"`), `${path}: opens in ${other.code}`);
    continue;
  }
  rooms += 1;
  assert.deepEqual(
    greetings.map(([, from, lang, text, back]) => [from, lang, text, back]),
    greeted.map(({ code: from, strings }) => [from, from, strings.english.page, `/${from}/`]),
    `${path}: greets each language`
  );
  assert.ok(!header(html).includes('class="langs"'), `${path}: no switch to pages that do not exist`);
  assert.equal(html.includes('<div class="english-note">'), path !== 'wildfire/index.html', `${path}: says it is in English`);
  if (path === 'wildfire/index.html') continue;
  assert.ok(header(html).includes('<a class="brand" href="/">'), `${path}: back to the cover`);
  assert.ok(html.includes(`<span>${english.english.page}</span>`), path);
  for (const { code: to } of languages) assert.ok(html.includes(`${speaks(to)}/${to}/"`), `${path}: the book in ${to}`);
}
assert.ok(rooms > 8, 'every room was looked at');
const css = read('style.css');
assert.match(css, /\.greeting \{ display: none;/u);
assert.match(css, /\.greeting:target \{ display: block; \}/u);

// A page that is not there: the host serves the nearest 404.html above the
// address. Each book has its own; the one at the top speaks all four languages.
const doors = ({ code, strings }) => [
  strings.notFound.title,
  `<a class="book-button" href="/${code}/">${strings.notFound.home}</a>`,
  `<a href="/${code}/#catalogue">${strings.notFound.search}</a>`,
];
const lost = front.get('404.html');
for (const language of languages) {
  const page = front.get(`${language.code}/404.html`);
  assert.match(page, new RegExp(`<html lang="${language.code}">`, 'u'));
  for (const words of doors(language)) {
    assert.ok(page.includes(words), `${language.code}/404.html: ${words}`);
    assert.ok(lost.includes(words), `404.html, ${language.code}: ${words}`);
  }
  if (language.code !== 'en') assert.ok(lost.includes(`<section lang="${language.code}">`), `404.html marks its ${language.code}`);
  for (const [key, path] of Object.entries(ROOMS)) {
    const href = key === 'powerCut' ? `/${language.code}${path}` : path;
    assert.ok(page.includes(`<a href="${href}`), `${language.code}/404.html: ${href}`);
  }
  assert.doesNotMatch(page, /<script\b/u);
}

// The margin box can only send with script, so it appears with its script; and
// its two boxes have names a screen reader can say.
for (const { code, strings } of languages) {
  const guide = front.get(`${code}/fire/bow-drill/index.html`);
  assert.match(guide, /<details class="marginbox" hidden>/u, code);
  assert.match(guide, /document\.querySelector\('\.marginbox'\)\.hidden = false;/u, code);
  assert.ok(guide.includes(`<label for="mnote">${strings.marginNote}</label>\n<textarea id="mnote"`), code);
  assert.ok(guide.includes(`placeholder="${strings.marginName}" aria-label="${strings.marginName}"`), code);
}

// Shared or found by a search engine, a page describes itself and not the site.
for (const { code, strings } of languages) {
  const seen = new Map();
  for (const [path, html] of pages) {
    if (!path.startsWith(`${code}/`) || path.endsWith('404.html')) continue;
    const about = html.match(/<meta name="description" content="([^"]+)">/u)?.[1];
    assert.ok(about, `${path}: a description`);
    assert.ok(!seen.has(about), `${path}: the same description as ${seen.get(about)}`);
    if (path !== `${code}/index.html`) assert.notEqual(about, strings.tagline, path);
    seen.set(about, path);
  }
}
for (const [path, html] of pages)
  if (!own(path) && !languages.some(({ code }) => path.startsWith(`${code}/`)))
    assert.ok(!html.includes(`content="${english.tagline}"`), `${path}: a description of its own`);
