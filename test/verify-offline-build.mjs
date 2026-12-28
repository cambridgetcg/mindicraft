// The book without a connection, checked on the finished files: the saved copy
// holds the whole book and says how old it is, the plain text leaves nothing
// out, and the privacy page names what the pages really keep. With saving
// switched off (SAVING in offline.mjs) the copy is gone from every page, and
// /sw.mjs is the worker that takes it out of the readers' browsers.
// verify-home-build runs this; browse-offline.mjs tries it in a real browser.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { COPY_NAME, SAVING, dayIn, reviewedShelves, shelfPlace } from '../guide/offline.mjs';
import { MARGIN_KEEPS, MARGIN_TERMS } from '../guide/xenia-worker.js';
import { browser } from './stand-in-browser.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (path) => readFileSync(join(DIST, path), 'utf8');
const source = (path) => JSON.parse(readFileSync(join(GUIDE, path), 'utf8'));
const files = readdirSync(DIST, { recursive: true }).map(String);
const pages = files.filter((path) => path.endsWith('.html'));
const languages = source('langs.json').languages;
const words = source('offline-words.json').languages;
const tree = source('tree.json');
const index = JSON.parse(read('api/index.json'));
const { built } = JSON.parse(read('api/tree.json')).provenance;
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (html) =>
  html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
const squeeze = (text) => text.replace(/\s+/gu, '');

// ---------- only a press saves ----------
const worker = read('sw.mjs');
const scripts = files.filter((path) => /\.(?:html|m?js)$/u.test(path) && path !== '_worker.js');
const register = scripts.filter((path) => /serviceWorker[^;]*\.register\(/u.test(read(path)));
const cached = scripts.filter((path) => /\bcaches\s*\.\s*(?:open|match|keys|delete)\(/u.test(read(path)));
const wakesFor = [...worker.matchAll(/self\.addEventListener\('(\w+)'/gu)].map(([, event]) => event);
if (SAVING) {
  const saver = read('offline-ui.mjs');
  assert.equal(worker, readFileSync(join(GUIDE, 'sw.mjs'), 'utf8'));
  assert.equal(saver, readFileSync(join(GUIDE, 'offline-ui.mjs'), 'utf8'));
  assert.deepEqual(register, ['offline-ui.mjs'], 'one file registers a worker, and only save() calls it');
  assert.equal(saver.split('opener()').length - 1, 2, 'opener() is written once and called once');
  assert.match(saver, /async function keep\(\) \{[\s\S]*await write\(name, bundle\);\s+await opener\(\);/u);
  assert.match(saver, /register\('\/sw\.mjs', \{ scope: '\/', updateViaCache: 'none' \}\)/u);
  assert.deepEqual(cached.sort(), ['offline-ui.mjs', 'sw.mjs'], 'cache storage is used in two files');
  for (const [name, text] of Object.entries({ 'sw.mjs': worker, 'offline-ui.mjs': saver }))
    assert.ok(text.includes(`const PREFIX = '${COPY_NAME}';`), `${name}: the cache has the name the index gives`);
  assert.deepEqual([index.browser_only.saved_copy.cache, index.browser_only.saved_copy.worker], [COPY_NAME, '/sw.mjs']);
  assert.ok(read('agents/index.html').includes(`<code>${COPY_NAME}</code>`), '/agents/ names the saved copy');
  assert.doesNotMatch(worker, /\.put\(|caches\.open|caches\.delete|setInterval/u, 'the worker opens copies and writes nothing');
  assert.deepEqual(wakesFor, ['install', 'activate', 'fetch'], 'it wakes for pages and nothing else');
} else {
  assert.equal(worker, readFileSync(join(GUIDE, 'sw-off.mjs'), 'utf8'), 'the worker that takes the copies away');
  assert.deepEqual(wakesFor, ['install', 'activate'], 'it answers for no page');
  assert.deepEqual([register, cached], [[], ['sw.mjs']], 'no page saves a copy or looks for one');
  assert.deepEqual(files.filter((path) => /^offline(?:\/|-ui|$)/u.test(path)), [], 'and there is no copy to fetch');
  for (const path of pages) assert.doesNotMatch(read(path), /data-copy|serviceWorker|offline-ui/u, `${path}: the save box is off`);
  assert.equal(index.browser_only.saved_copy, null);
  assert.ok(!read('agents/index.html').includes(COPY_NAME));
}

// Nothing on any page comes from another company's server.
for (const path of pages) {
  const html = read(path);
  assert.doesNotMatch(html, /\ssrc="(?:https?:)?\/\//u, `${path}: loads from elsewhere`);
  for (const [link] of html.matchAll(/<link\b[^>]*>/gu))
    if (!/rel="(?:canonical|alternate)"/u.test(link)) assert.doesNotMatch(link, /href="(?:https?:)?\/\//u, `${path}: ${link}`);
  assert.doesNotMatch(html, /<(?:iframe|object|embed)\b|fetch\(\s*['"`]https?:/u, path);
}
assert.doesNotMatch(read('style.css'), /@import|url\(\s*['"]?(?:https?:)?\/\//u);
for (const path of ['learning-ui.mjs', 'learning-system.mjs', 'sw.mjs', ...(SAVING ? ['offline-ui.mjs'] : [])])
  assert.doesNotMatch(read(path), /(?:fetch|import|open|sendBeacon)\(?\s*['"`](?:https?:)?\/\//u, `${path}: asks this site only`);

// ---------- one language at a time ----------
const due = reviewedShelves(GUIDE);
const shelvesIn = (code) =>
  due.flatMap((shelf) => {
    const place = shelfPlace(DIST, code, shelf.key);
    return place ? [{ ...shelf, ...place }] : [];
  });

// The saved copy itself. Returns its size.
async function verifyCopy({ code, name }) {
  const W = words[code];
  const parts = new RegExp(worker.match(/const PARTS =\s+\/(.+)\/;/u)[1], 'u');
  const manifest = JSON.parse(read(`offline/${code}.json`));
  const bytes = readFileSync(join(DIST, manifest.bundle));
  const bundle = JSON.parse(bytes);
  assert.equal(bytes.length, manifest.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256, `${code}: the digest a browser checks`);
  assert.equal(bundle.copy.edition, manifest.edition);
  assert.equal(manifest.bundle, `/offline/${code}-${manifest.edition}.json`, 'the address names the edition');
  assert.equal(Object.keys(bundle.files).length, manifest.files);
  assert.equal(bundle.copy.files, manifest.files);

  // The whole book: every finished page under /{lang}/, and every reviewed
  // shelf, byte for byte, with the stylesheet and what the pages load.
  const shelves = shelvesIn(code);
  assert.ok(shelves.some(({ key }) => key === 'wildfire'), 'Wildfire help is always there');
  const own = pages.filter((path) => path.startsWith(`${code}/`) && path.endsWith('index.html')).map((path) => `/${path.slice(0, -10)}`);
  assert.ok(own.length >= 136 + tree.domains.length + 4);
  for (const address of [...own, ...shelves.map(({ at }) => at)])
    assert.equal(bundle.files[address], read(`${address}index.html`), `${code}: ${address} is in the copy as it is on the site`);
  for (const [address, text] of Object.entries(bundle.files)) {
    if (address === '/offline/missing/') continue;
    const [path] = address.split('?');
    assert.equal(text, read(path.endsWith('/') ? `${path}index.html` : path), `${code}: ${address}`);
    if (!path.endsWith('/') && !path.endsWith('.txt')) assert.match(path, parts, `${address}: the worker has to know this file`);
    if (path.endsWith('/')) assert.equal(text.split('<main id="main">').length - 1, 1, `${address}: a place for the line`);
  }
  for (const text of ['/wildfire/quick.txt', '/wildfire/leave-now.txt']) assert.ok(bundle.files[text], `${code}: ${text}`);
  assert.ok(!bundle.files[`/${code}/mindicraft-${code}.txt`], 'the long text is not saved twice');

  // A warning can stand on a page a guide links to. No link inside the book may
  // lead out of the copy.
  const elsewhere = new Set();
  for (const [address, html] of Object.entries(bundle.files)) {
    if (!address.endsWith('/')) continue;
    for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"#]*)/gu)) {
      if (bundle.files[href]) continue;
      if (href.startsWith(`/${code}/`) && href !== `/${code}/mindicraft-${code}.txt`) assert.fail(`${code}: ${address} leads to ${href}, which is not in the copy`);
      elsewhere.add(href);
    }
    for (const [, file] of html.matchAll(/import\('([^']+)'\)/gu)) assert.ok(bundle.files[file], `${code}: ${address} loads ${file}`);
  }
  // And what the System asks for: without it, a Chinese copy names its guides in English.
  const asks = [...read('learning-ui.mjs').matchAll(/getJson\(([`'])(.+?)\1\)/gu)].map(([, , path]) => path.replace('${encodeURIComponent(lang)}', code));
  assert.equal(asks.length, 3);
  for (const file of asks) assert.ok(bundle.files[file], `${code}: the System asks for ${file}`);
  for (const shelf of shelves) assert.ok(![...elsewhere].some((href) => href.startsWith(shelf.at)), shelf.at);

  // Each page is a shelf, a guide, one of the book's own four, or a reviewed
  // shelf with a date. A page of another kind has to say how it goes stale.
  const known = new Set(['', 'system', 'offline', 'privacy', ...tree.domains.flatMap(({ key, guides }) => [key, ...guides.map(({ slug }) => `${key}/${slug}`)])]);
  for (const address of own) {
    const rest = address.slice(code.length + 2, -1);
    assert.ok(known.has(rest) || shelves.some(({ at }) => address.startsWith(at)), `${address}: a shelf that is not in tree.json needs a {shelf}-review.json with next_review_due`);
  }

  // What the copy will say of itself, and when.
  assert.equal(bundle.copy.lang, code);
  assert.equal(bundle.copy.language, name);
  assert.ok(bundle.copy.marks.edition.includes(dayIn(W.locale, bundle.copy.built)), `${code}: the line gives the date`);
  assert.deepEqual(bundle.copy.shelves.map(({ key, at, due: day }) => [key, at, day]), shelves.map(({ key, at, due: day }) => [key, at, day]));
  for (const shelf of bundle.copy.shelves) {
    for (const sentence of [shelf.past, shelf.unsure]) assert.ok(sentence.includes(dayIn(W.locale, shelf.due)) && sentence.includes(shelf.name), sentence);
  }
  // Opened after the forecast's check date, the saved home page says so itself.
  const last = bundle.files[`/${code}/`].match(/<section class="season"[^>]* data-check-by="([^"]+)"/u)?.[1];
  if (last) {
    const saved = Object.fromEntries(Object.entries(bundle.files).map(([address, text]) => [address, ['text/html; charset=utf-8', text]]));
    const opened = async (today) =>
      (await browser({ copies: { [`${code}/e/1`]: { record: { ...bundle.copy, saved_at: bundle.copy.built }, files: saved } }, site: async () => null, today }).ask(`/${code}/`)).text;
    assert.match(await opened(last), /<a class="season-pin"[\s\S]*<p class="season-stale" role="note" hidden>/u, `${code}: in date in the copy`);
    const next = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    assert.match(await opened(next), /<a hidden class="season-pin"[\s\S]*<section class="season is-stale"[^>]*>\n<p class="season-stale" role="note">/u, `${code}: past its check date in the copy`);
  }
  const missing = bundle.files['/offline/missing/'];
  for (const address of [`/${code}/`, `/${code}/offline/`, ...tree.domains.map(({ key }) => `/${code}/${key}/`)])
    assert.ok(missing.includes(`href="${address}"`), `${code}: the page for a missing address leads to ${address}`);
  assert.ok(missing.includes('href="/wildfire/'), code);

  // ---------- the size is said first, and it is not too small ----------
  const mb = (n) => new Intl.NumberFormat(W.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
  const packed = gzipSync(bytes, { level: 6 }).length / 1e6;
  assert.ok(manifest.megabytes >= packed && manifest.megabytes - packed < 0.12, `${code}: ${manifest.megabytes} MB for ${packed}`);
  assert.ok(manifest.megabytes <= 1.2, 'still small enough for a weak line');
  const label = esc(W.box.save.replace('{size}', mb(manifest.megabytes)));
  for (const path of [`${code}/index.html`, `${code}/offline/index.html`])
    assert.ok(read(path).includes(`<button class="keep-button" type="button" data-copy-save hidden>${label}</button>`), `${path}: the size is on the button, and the button waits for script`);

  // The box says what the press saves, Power cut at home too when it is there.
  const powerCut = languages.find((language) => language.code === code).strings.rooms.powerCut.name;
  const pitch = shelves.some(({ key }) => key === 'power-cut') ? W.box.text_power_cut.replace('{powerCut}', powerCut) : W.box.text;
  assert.ok(read(`${code}/index.html`).includes(esc(pitch)), `${code}: the box names what is saved`);

  // Without script the page still explains itself: every word is in the file.
  const about = read(`${code}/offline/index.html`);
  assert.ok(about.includes(`<noscript><p class="keep-state">${esc(W.page.script)}</p></noscript>`));
  for (const shelf of shelves) assert.ok(about.includes(dayIn(W.locale, shelf.due)) && about.includes(dayIn(W.locale, shelf.reviewed)), `${code}: ${shelf.key} dates`);
  for (const item of W.page.how) assert.ok(about.includes(esc(item)), code);
  assert.ok(about.includes('https://webkit.org/blog/10218/'), 'the seven days are sourced');
  return manifest.megabytes;
}

const report = [];
for (const { code, name, strings } of languages) {
  const W = words[code];
  const shelves = shelvesIn(code);
  const size = SAVING ? await verifyCopy({ code, name }) : null;
  const text = read(`${code}/mindicraft-${code}.txt`);
  const textMb = gzipSync(text, { level: 6 }).length / 1e6;
  const page = read(`${code}/offline/index.html`);
  if (!SAVING) assert.ok(page.includes(esc(W.page.off)), `${code}: the page about the copy says that saving is off`);
  // Search engines and shared links show this line, so it promises no more.
  assert.equal(page.match(/<meta name="description" content="([^"]*)"/u)[1], esc(SAVING ? W.page.description : W.page.off), code);
  for (const path of [`${code}/offline/index.html`, ...(SAVING ? [`${code}/index.html`] : [])]) {
    const html = read(path);
    const said = html.match(new RegExp(`download>${esc(W.box.plain).replace(/[()]/gu, '\\$&').replace('{text}', '([\\d.,]+)')}</a>`, 'u'));
    assert.ok(said && Number(said[1].replace(',', '.')) >= textMb, `${path}: the plain text, with its size`);
    assert.ok(html.includes(`href="/${code}/mindicraft-${code}.txt" download`), path);
    assert.doesNotMatch(html, /\{\{|\{(?:size|text|disk|shelf|due|date)\}(?![^<]*<\/script>)/u, `${path}: an unfilled slot`);
  }
  assert.match(read(`${code}/index.html`), new RegExp(`<a href="/${code}/offline/">`, 'u'));

  // ---------- the plain text ----------
  // Read the finished pages, and look for every sentence of every guide in the
  // text, in order. This does not use the code that wrote the text.
  assert.ok(!text.startsWith('\ufeff') && !text.includes('\ufffd') && !text.includes('**'), `${code}: clean UTF-8`);
  assert.ok(text.includes(strings.footer), `${code}: the licence`);
  assert.ok(text.slice(0, 600).includes(dayIn(W.locale, built)), `${code}: the edition date at the top`);
  const contents = text.slice(0, text.indexOf('='.repeat(64), text.indexOf(`\n${W.text.contents}\n`) + 80));
  const squeezed = squeeze(text);
  let at = squeezed.indexOf(squeeze(W.text.contents));
  for (const shelf of shelves.filter(({ at: place }) => existsSync(join(DIST, place, 'quick.txt')))) {
    assert.ok(text.includes(read(`${shelf.at}quick.txt`).trim()), `${code}: ${shelf.key} in its own words, whole`);
    assert.ok(text.includes(W.text.review.replace('{reviewed}', dayIn(W.locale, shelf.reviewed)).replace('{due}', dayIn(W.locale, shelf.due))), `${code}: ${shelf.key} says until when`);
  }
  assert.ok(existsSync(join(DIST, 'wildfire', 'quick.txt')));
  let sentences = 0;
  let warnings = 0;
  tree.domains.forEach((domain) =>
    domain.guides.forEach(({ slug }) => {
      const html = read(`${code}/${domain.key}/${slug}/index.html`);
      const mark = html.match(/<p class="callno">([^<]+)<\/p>/u)[1];
      const title = plain(html.match(/<h1>([^<]+)<\/h1>/u)[1]);
      assert.ok(contents.includes(`  ${mark}  ${title}\n`), `${code}: ${mark} is in the contents`);
      const edition = html.match(/<p class="card-edition">([^<]+)<\/p>/u)[1];
      const start = squeezed.indexOf(squeeze(`${'='.repeat(64)}${mark}${title}`), at);
      assert.ok(start >= 0, `${code}: ${mark} ${slug} is in the text`);
      at = start;
      const chips = html.match(/<p class="meta">[\s\S]*?<\/p>/u)[0].replace(/<[^>]+>/gu, '\n').split('\n').map((s) => s.replace('⏳', '').trim());
      const words = [
        html.match(/<p class="lede">([\s\S]*?)<\/p>/u)[1],
        ...chips,
        ...(html.match(/<div class="box needs">([\s\S]*?)<\/div>/u)?.[1].match(/(?<=<a [^>]*>)[^<]+/gu) ?? []),
        edition,
        ...html
          .slice(html.indexOf('<div class="field-card">'), html.indexOf('<p class="card-edition">'))
          .replace(/<nav class="card-glance"[\s\S]*?<\/nav>/u, '')
          .replace(new RegExp(`<p class="card-kicker">${strings.fieldCard.back}</p>`, 'u'), '')
          .split(/<[^>]+>/u),
      ];
      // Difficulty, time, needs and evidence stand in another order than on the
      // page, so they are only looked for; the guide itself has to follow on.
      const here = squeezed.slice(start, start + 4000);
      words.slice(0, words.indexOf(edition) + 1).forEach((part) => assert.ok(here.includes(squeeze(plain(part))), `${code}: ${slug}: ${part}`));
      let cursor = squeezed.indexOf(squeeze(plain(edition)), start);
      for (const part of words.slice(words.indexOf(edition) + 1)) {
        const wanted = squeeze(plain(part));
        if (!wanted) continue;
        const next = squeezed.indexOf(wanted, cursor);
        assert.ok(next >= 0 && next - cursor < 200, `${code}: ${slug} lost: ${part.slice(0, 80)}`);
        cursor = next + wanted.length;
        sentences += 1;
      }
      warnings += html.slice(html.indexOf('id="watch"'), html.indexOf('</section>', html.indexOf('id="watch"'))).split('<li>').length - 1;
      at = cursor;
    })
  );
  assert.ok(text.trimEnd().endsWith(W.text.end));

  // ---------- the privacy page ----------
  const privacy = read(`${code}/privacy/index.html`);
  const names = [...privacy.matchAll(/<dt><code>([^<]+)<\/code><\/dt><dd>/gu)].map(([, key]) => key);
  assert.deepEqual(names, [...Object.keys(index.browser_only.keys), ...(SAVING ? [COPY_NAME] : [])], `${code}: every name the pages keep, and no other`);
  assert.equal(privacy.includes(esc(W.page.off)), !SAVING, code);
  assert.ok(privacy.includes(String(MARGIN_KEEPS.writes)) && privacy.includes(String(MARGIN_KEEPS.rate)) && privacy.includes(String(MARGIN_KEEPS.receipt)));
  assert.ok(privacy.includes(`href="${esc(MARGIN_KEEPS.lost)}"`), `${code}: the way left without the removal command`);
  for (const href of ['https://www.cloudflare.com/privacypolicy/', 'https://developers.cloudflare.com/network-error-logging/', 'https://github.com/cambridgetcg/mindicraft/issues', '/margin'])
    assert.ok(privacy.includes(`href="${href}"`), `${code}: ${href}`);
  assert.doesNotMatch(privacy, /\{\w+\}|mailto:/u, `${code}: an unfilled slot, or an address nobody gave`);
  assert.ok(read('privacy/index.html').includes(`hreflang="${code}" href="/${code}/privacy/"`));
  report.push(`${code} ${SAVING ? `${size} MB, ` : ''}${sentences} sentences and ${warnings} warnings in the text`);
}

// The numbers on the privacy page are the ones the public terms give.
assert.match(MARGIN_TERMS.rate_limit.key, new RegExp(`within ${MARGIN_KEEPS.rate} hours`, 'u'));
assert.match(MARGIN_TERMS.choices.retain.effect, new RegExp(`for ${MARGIN_KEEPS.receipt} days`, 'u'));
assert.equal(MARGIN_TERMS.rate_limit.writes_per_utc_day_soft_max, MARGIN_KEEPS.writes);

// Every page leads quietly to both, except the ones that stand outside the book.
for (const path of pages) {
  if (path.endsWith('404.html') || path === 'privacy/index.html') continue;
  const foot = read(path).slice(read(path).lastIndexOf('<footer class="foot">'));
  const [code] = path.split('/');
  const to = words[code] ? code : 'en';
  if (path === 'index.html') assert.ok(foot.includes('href="/privacy/"'));
  else for (const page of ['offline', 'privacy']) assert.ok(foot.includes(`<a href="/${to}/${page}/">`), `${path}: ${page}`);
}

console.log(`verified the book without a connection: ${report.join('; ')}; ${SAVING ? `saved only by a press, past-review notices ready for ${due.map(({ key, due: day }) => `${key} (${day})`).join(', ')}` : 'saving is switched off, and /sw.mjs takes every saved copy away'}`);
