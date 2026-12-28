import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import { bookText, copyDoor, dayIn, packCopy, plainText, prepareOfflineWords, privacyPage, reviewedShelves } from '../guide/offline.mjs';
import worker, { MARGIN_KEEPS } from '../guide/xenia-worker.js';

const read = (name) => readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8');
const source = JSON.parse(read('offline-words.json'));
const codes = JSON.parse(read('langs.json')).languages.map(({ code }) => code);

// ---------- words ----------

test('every language has every sentence, and the same slots in it', () => {
  prepareOfflineWords(source, codes);
  const broken = (change) => {
    const copy = structuredClone(source);
    change(copy.languages);
    return () => prepareOfflineWords(copy, codes);
  };
  assert.throws(broken((l) => { delete l.yue.marks.past; }), /yue\.marks\.past/u);
  assert.throws(broken((l) => { l.es.ui.here = 'Guardado.'; }), /es\.ui\.here/u);
  assert.throws(broken((l) => { l.zh.page.keep.pop(); }), /zh\.page\.keep/u);
  assert.throws(broken((l) => { l.en.box.title = ' '; }), /en\.box\.title is empty/u);
  assert.throws(broken((l) => { delete l.es; }), /need exactly/u);
});

test('Chinese keeps its own punctuation', () => {
  for (const code of ['zh', 'yue']) {
    const text = JSON.stringify(source.languages[code]);
    assert.doesNotMatch(text, /\p{Script=Han}[,;:?!()]|[,;?!(]\p{Script=Han}/u, code);
  }
});

// ---------- the plain text ----------

test('plain text keeps every sentence of every guide, in order', () => {
  const root = new URL('../guide/content/', import.meta.url);
  let seen = 0;
  for (const file of readdirSync(root, { recursive: true }).map(String).filter((name) => name.endsWith('.md'))) {
    const body = readFileSync(new URL(file, root), 'utf8').replace(/^---\n[\s\S]*?\n---\n/u, '');
    const text = plainText(body, (words) => words).replace(/\s+/gu, '');
    let at = 0;
    // The markdown itself, with only its marks taken away.
    for (const line of body.split('\n')) {
      const words = line
        .replace(/^\s*(?:#+|[-*]|\d+\.|>)\s+/u, '')
        .replace(/\]\([^)]*\)/gu, '')
        .replace(/<(https:[^>]+)>/gu, '$1')
        .replace(/^[\s|:-]+$/u, '')
        .replace(/[*[\]|]|\s+/gu, '');
      if (!words) continue;
      const found = text.replaceAll('|', '').indexOf(words, at);
      assert.ok(found >= 0, `${file}: ${line.slice(0, 80)}`);
      at = found + words.length;
      seen += 1;
    }
  }
  assert.ok(seen > 10_000, `${seen} lines`);
});

test('a kind of markdown nobody planned for stops the build', () => {
  assert.throws(() => plainText('one\n\n<div>two</div>'), /no rule for html/u);
  assert.throws(() => plainText('![a picture](x.png)'), /no rule for image/u);
  assert.equal(plainText('## Steps\n\n3. **One.** Go\n   - *in*\n4. Two'), 'Steps\n-----\n\n3. One. Go\n   - in\n4. Two');
  assert.equal(plainText('See <https://example.org/>.', () => assert.fail('an address needs no second one')), 'See https://example.org/.');
  assert.equal(plainText('## 小心\n\nSee [this](/en/x/)', (words, href) => `${words} <${href}>`), '小心\n----\n\nSee this </en/x/>');
});

test('a guide in the text has its needs, its state and its code above it', () => {
  const guide = { mark: 'I·1', title: 'T', summary: 'S', difficulty: 'easy', time: 'an hour', needs: ['I·2 Other'], known: 'tradition', edition: 'abcd1234', url: 'x/', colon: ': ', body: 'BODY' };
  const strings = JSON.parse(read('langs.json')).languages[0].strings;
  const text = bookText({ words: source.languages.en, strings, language: 'English', date: 'D', url: 'U', reviewed: [{ name: 'Wildfire help', reviewed: 'R', due: 'X', text: 'QUICK\n' }], shelves: [{ numeral: 'I', title: 'Begin', intro: 'IN', guides: [guide] }] });
  assert.match(text, /Difficulty: easy · Time: an hour\nFirst, you need: I·2 Other\nHow it is known: tradition\nEdition abcd1234 · x\/\n\nBODY\n/u);
  assert.match(text, /Reviewed on R\. The review runs to X\.[^\n]+\n\nQUICK\n/u);
  assert.ok(text.indexOf('QUICK') < text.indexOf('BODY'), 'wildfire help comes first');
});

// ---------- the copy ----------

test('the edition code follows the words, not the day', () => {
  const copy = (built) => ({ lang: 'en', built, marks: { edition: `of ${built}` }, shelves: [{ key: 'wildfire', due: '2027-01-27' }] });
  const pack = (built, page = 'a', due = '2027-01-27') =>
    packCopy({ files: { '/en/': page, '/en/offline/': `made ${built}` }, copy: { ...copy(built), shelves: [{ key: 'wildfire', due }] }, dated: { '/en/offline/': built } });
  const first = pack('2026-12-28');
  assert.equal(pack('2027-01-03').manifest.edition, first.manifest.edition);
  assert.notEqual(pack('2026-12-28', 'b').manifest.edition, first.manifest.edition);
  assert.notEqual(pack('2026-12-28', 'a', '2027-02-27').manifest.edition, first.manifest.edition, 'a new review is a new edition');
  assert.equal(first.manifest.bytes, Buffer.byteLength(first.bundle));
  assert.equal(JSON.parse(first.bundle).copy.edition, first.manifest.edition);
});

test('a shelf joins by its receipt', () => {
  const root = mkdtempSync(join(tmpdir(), 'mindicraft-offline-'));
  try {
    const write = (name, value) => writeFileSync(join(root, name), JSON.stringify(value));
    write('wildfire-review.json', { reviewed_at: '2026-12-28', next_review_due: '2027-01-27' });
    write('power-cut-review.json', { reviewed_at: null, next_review_due: null });
    write('medical-review.json', { reviewed_at: '2026-08-01' });
    assert.deepEqual(reviewedShelves(root).map(({ key }) => key), ['wildfire'], 'unsigned, or without an end: no date to show');
    write('power-cut-review.json', { reviewed_at: '2026-12-30', next_review_due: '2027-01-29' });
    assert.deepEqual(reviewedShelves(root), [
      { key: 'power-cut', reviewed: '2026-12-30', due: '2027-01-29' },
      { key: 'wildfire', reviewed: '2026-12-28', due: '2027-01-27' },
    ]);
  } finally {
    rmSync(root, { recursive: true });
  }
});

// ---------- the door in the pages ----------

function pageWith({ worker: here = null, caches = {}, all = false } = {}) {
  const parts = {};
  for (const name of ['save', 'state', 'cannot'])
    parts[name] = { hidden: true, dataset: { trouble: 'no answer' }, listeners: {}, addEventListener(event, hear) { this.listeners[event] = hear; } };
  const box = { dataset: all ? { copyAll: '' } : {}, querySelector: (selector) => parts[selector.match(/data-copy-(\w+)/u)[1]] };
  return {
    parts,
    page: {
      document: { querySelector: () => box },
      navigator: here === null ? {} : { serviceWorker: { getRegistration: async () => here || undefined } },
      caches,
    },
  };
}
const tick = () => new Promise((done) => setImmediate(done));

test('a home page fetches nothing for the copy until the reader presses', async () => {
  const { page, parts } = pageWith({ worker: false });
  const did = [];
  copyDoor(page, async () => (did.push('load'), { save: () => did.push('save'), show: () => did.push('show') }));
  await tick();
  assert.deepEqual(did, []);
  assert.equal(parts.save.hidden, false);
  parts.save.listeners.click();
  await tick();
  assert.deepEqual(did, ['load', 'save']);
});

test('with a copy here, or on the page about it, the page says so by itself', async () => {
  for (const options of [{ worker: {} }, { worker: false, all: true }]) {
    const did = [];
    copyDoor(pageWith(options).page, async () => ({ show: () => did.push('show') }));
    await tick();
    assert.deepEqual(did, ['show']);
  }
});

test('a browser that cannot save says so, and keeps the button away', () => {
  for (const options of [{}, { worker: false, caches: undefined }]) {
    const { page, parts } = pageWith(options);
    if ('caches' in options) page.caches = undefined;
    copyDoor(page, () => assert.fail('nothing to load'));
    assert.deepEqual([parts.save.hidden, parts.cannot.hidden], [true, false]);
  }
});

test('a press that finds no connection is answered', async () => {
  const { page, parts } = pageWith({ worker: false });
  copyDoor(page, async () => { throw new Error('offline'); });
  parts.save.listeners.click();
  await tick();
  assert.deepEqual([parts.state.textContent, parts.state.hidden], ['no answer', false]);
});

test('the door stands on its own, so its source can be written into a page', async () => {
  const did = [];
  const alone = new Function(`return (${copyDoor})`)();
  alone(pageWith({ worker: {} }).page, async () => ({ show: () => did.push('show') }));
  await tick();
  assert.deepEqual(did, ['show']);
});

// ---------- the service worker, with the browser around it played by hand ----------

const SITE = 'https://mindicraft.com';
const copyOf = (lang, built, shelf = {}) => ({
  lang,
  language: lang,
  edition: 'e',
  built,
  saved_at: `${built}T10:00:00Z`,
  marks: { edition: `[copy ${lang} ${built}]`, about: 'about', live: 'live' },
  shelves: [{ key: 'wildfire', name: 'W', at: '/wildfire/', due: '2027-01-27', past: '[past & gone]', unsure: '[unsure]', ...shelf }],
});
const page = (words) => ['text/html; charset=utf-8', `<body class="x">\n<main id="main">\n${words}</main>`];
const filesOf = (label, more = {}) => ({
  '/en/': page(`home ${label}`),
  '/en/fire/bow-drill/': page(`drill ${label}`),
  '/wildfire/': page(`leave now ${label}`),
  '/wildfire/quick.txt': ['text/plain; charset=utf-8', `LEAVE ${label}`],
  '/style.css?v=1': ['text/css', `css ${label}`],
  '/learning-ui.mjs': ['text/javascript', `ui ${label}`],
  '/offline/missing/': page('not here'),
  ...more,
});

function browser({ copies = {}, site, today = '2026-12-29', timers = 'real' }) {
  const stores = new Map(Object.entries(copies).map(([name, { record, files }]) => [`mindicraft-offline/${name}`, { ...files, ...(record ? { '/offline/record.json': ['application/json', JSON.stringify(record)] } : {}) }]));
  const heard = {};
  const asked = [];
  class Today extends Date {
    constructor(...args) { super(...(args.length ? args : [`${today}T12:00:00Z`])); }
  }
  const context = {
    self: { addEventListener: (event, hear) => { heard[event] = hear; }, location: { origin: SITE } },
    caches: {
      keys: async () => ['someone-else', ...stores.keys()],
      match: async (address, { cacheName }) => {
        const file = stores.get(cacheName)?.[address];
        return file && new Response(file[1], { headers: { 'content-type': file[0] } });
      },
    },
    fetch: async (input, init = {}) => {
      const url = new URL(input.url ?? input);
      asked.push([url.pathname, init]);
      const answer = await site(url.pathname + url.search, init);
      if (!answer) throw new TypeError('Failed to fetch');
      return answer;
    },
    Date: Today, URL, AbortController, clearTimeout,
    setTimeout: timers === 'now' ? (work) => setTimeout(work, 0) : setTimeout,
    Response: class extends Response {
      static redirect(to, status) { return new Response(null, { status, headers: { location: to } }); }
    },
  };
  vm.runInNewContext(read('sw.mjs'), context);
  let windows = 0;
  const ask = async (address, { method = 'GET', mode = 'navigate', referrer = '', clientId = '' } = {}) => {
    let answer = null;
    const resultingClientId = mode === 'navigate' ? `w${(windows += 1)}` : '';
    heard.fetch({
      request: { url: address.startsWith('http') ? address : SITE + address, method, mode, referrer, headers: new Headers({ accept: 'text/html' }) },
      clientId, resultingClientId,
      respondWith: (given) => { answer = given; },
    });
    if (!answer) return null; // the worker let it pass
    const response = await answer;
    return { status: response.status, text: await response.text(), to: response.headers.get('location'), window: resultingClientId };
  };
  return { ask, asked, stores };
}
const down = async () => null;
const live = (label = 'live') => async (address) => new Response(`<main id="main">${label} ${address}</main>`, { headers: { 'content-type': 'text/html' } });
const one = { 'en/e/1': { record: copyOf('en', '2026-12-28'), files: filesOf('A') } };

test('the live page comes first, and as it is', async () => {
  const { ask, asked } = browser({ copies: one, site: live('corrected') });
  const answer = await ask('/wildfire/');
  assert.equal(answer.text, '<main id="main">corrected /wildfire/</main>');
  assert.equal(asked[0][1].cache, 'no-cache', 'the site is asked, not the memory of the browser');
});

test('without an answer the saved page speaks, and says that it is saved', async () => {
  const { ask } = browser({ copies: one, site: down });
  const { status, text } = await ask('/en/fire/bow-drill/');
  assert.equal(status, 200);
  assert.match(text, /^<body class="x">\n<main id="main">\n<p class="copy-line" lang="en" role="note">\[copy en 2026-12-28\]/u);
  assert.ok(text.endsWith('drill A</main>'), 'and its own words follow unchanged');
  assert.doesNotMatch(text, /copy-past/u);
});

test('an error on the site\'s side opens the copy; a page that was taken away stays away', async () => {
  const status = (code) => async () => new Response('x', { status: code });
  assert.match((await browser({ copies: one, site: status(522) }).ask('/en/')).text, /home A/u);
  assert.equal((await browser({ copies: one, site: status(404) }).ask('/en/')).status, 404);
  assert.equal((await browser({ copies: one, site: status(500) }).ask('/remedies/')).status, 500);
});

test('a page that never arrives, or stops half way, gives way to the whole one', async () => {
  const hang = (address, { signal }) => new Promise((_, refuse) => signal.addEventListener('abort', () => refuse(signal.reason)));
  assert.match((await browser({ copies: one, site: hang, timers: 'now' }).ask('/en/')).text, /home A/u);
  const half = async (address, { signal }) =>
    new Response(new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('<main id="main">first warning'));
        signal.addEventListener('abort', () => stream.error(signal.reason));
      },
    }));
  assert.match((await browser({ copies: one, site: half, timers: 'now' }).ask('/en/')).text, /home A/u);
});

test('past its review date a shelf says so above its words, on every page of it', async () => {
  const on = (today, address = '/wildfire/') => browser({ copies: one, site: down, today }).ask(address);
  assert.doesNotMatch((await on('2027-01-27')).text, /copy-past/u, 'the last day still counts');
  const past = (await on('2027-01-28')).text;
  assert.match(past, /<p class="copy-past" lang="en" role="note">\[past &amp; gone\]<\/p>/u);
  assert.ok(past.indexOf('copy-past') < past.indexOf('copy-line') && past.includes('leave now A'));
  assert.equal((await on('2027-01-28', '/wildfire/quick.txt')).text, '[past & gone]\n[copy en 2026-12-28]\n\nLEAVE A');
  assert.doesNotMatch((await on('2027-01-28', '/en/')).text, /copy-past/u, 'only that shelf');
  assert.match((await on('2001-01-01')).text, /\[unsure\]/u, 'a clock before the copy was made proves nothing');
});

test('an address that is not in the copy says what is', async () => {
  const { ask } = browser({ copies: one, site: down });
  for (const address of ['/remedies/', '/en/no/such/', '/zh/', '/margin']) {
    const { status, text } = await ask(address);
    assert.equal(status, 404, address);
    assert.match(text, /not here/u, address);
  }
  for (const [address, to] of [['/', '/en/'], ['/en', '/en/'], ['/en/index.html', '/en/'], ['/fire/bow-drill', '/en/fire/bow-drill/']])
    assert.deepEqual([(await ask(address)).status, (await ask(address)).to], [302, to], address);
});

test('a copy without its record is never opened', async () => {
  const { ask } = browser({ copies: { 'en/f/2': { files: filesOf('HALF') } }, site: down });
  await assert.rejects(ask('/en/'), /Failed to fetch/u, 'as if there were no worker');
  const both = browser({ copies: { ...one, 'en/f/2': { files: filesOf('HALF') } }, site: down });
  assert.match((await both.ask('/en/')).text, /home A/u);
});

test('one page and its parts come from one edition', async () => {
  const copies = {
    'en/a/1': { record: copyOf('en', '2026-12-28'), files: filesOf('OLD') },
    'zh/b/2': { record: copyOf('zh', '2027-01-05', { due: '2027-02-05' }), files: { ...filesOf('NEW'), '/zh/': page('home NEW'), '/en/': undefined, '/style.css?v=2': ['text/css', 'css 2'] } },
  };
  let up = false;
  const { ask } = browser({ copies, site: async (address) => (up ? live()(address) : null), today: '2027-01-28' });
  const old = await ask('/en/');
  assert.match(old.text, /home OLD/u);
  assert.equal((await ask('/learning-ui.mjs', { mode: 'cors', clientId: old.window })).text, 'ui OLD');
  const wildfire = await ask('/wildfire/', { referrer: `${SITE}/en/` });
  assert.match(wildfire.text, /leave now NEW/u, 'the newest edition of a shelf every copy has');
  assert.doesNotMatch(wildfire.text, /copy-past/u, 'and its own review date');
  up = true;
  const fresh = await ask('/en/');
  assert.match((await ask('/learning-ui.mjs', { mode: 'cors', clientId: fresh.window })).text, /live/u, 'a live page is drawn with live parts');
  assert.equal((await ask('/style.css?v=2', { mode: 'no-cors', clientId: fresh.window })).text, 'css 2', 'an address that names its contents is the same file anywhere');
  assert.match((await ask('/style.css?v=3', { mode: 'no-cors', clientId: fresh.window })).text, /live/u);
});

test('of two copies as old as each other, the reader stays in their language', async () => {
  const copies = {
    'en/a/1': { record: copyOf('en', '2026-12-28'), files: filesOf('A') },
    'zh/a/2': { record: { ...copyOf('zh', '2026-12-28'), saved_at: '2026-12-28T11:00:00Z' }, files: filesOf('A') },
  };
  const { ask } = browser({ copies, site: down });
  assert.match((await ask('/wildfire/', { referrer: `${SITE}/en/` })).text, /\[copy en/u);
  assert.match((await ask('/wildfire/', { referrer: `${SITE}/zh/` })).text, /\[copy zh/u);
  assert.match((await ask('/wildfire/')).text, /\[copy zh/u, 'typed in: the one saved last');
});

test('notes, data, downloads and other sites pass by untouched', async () => {
  const { ask, asked } = browser({ copies: one, site: down });
  assert.equal(await ask('/margin/bow-drill', { method: 'POST', mode: 'cors' }), null);
  assert.equal(await ask('/api/season.json', { mode: 'cors' }), null);
  assert.equal(await ask('/offline/en.json', { mode: 'cors' }), null, 'the check for a newer edition is always live');
  assert.equal(await ask('/en/mindicraft-en.txt'), null);
  assert.equal(await ask('https://example.org/en/'), null);
  assert.deepEqual(asked, []);
});

// ---------- the headers, and the privacy page ----------

test('the site sends the worker fresh, and keeps the raw files out of search', async () => {
  const ASSETS = { fetch: async (request) => new Response('x', { headers: { 'content-type': new URL(request.url).pathname.endsWith('.mjs') ? 'application/javascript' : 'application/json', 'cache-control': 'public, max-age=14400' } }) };
  const headers = async (path) => (await worker.fetch(new Request(SITE + path), { ASSETS }, {})).headers;
  const sw = await headers('/sw.mjs');
  assert.equal(sw.get('cache-control'), 'no-cache');
  assert.match(sw.get('content-type'), /javascript/u);
  assert.equal(sw.get('x-robots-tag'), null);
  for (const path of ['/offline/en.json', '/offline/en-0123abcd.json']) {
    assert.equal((await headers(path)).get('cache-control'), 'no-cache', path);
    assert.equal((await headers(path)).get('x-robots-tag'), 'noindex', path);
  }
  assert.equal((await headers('/yue/mindicraft-yue.txt')).get('x-robots-tag'), 'noindex');
  for (const path of ['/en/offline/', '/en/privacy/', '/privacy/']) assert.equal((await headers(path)).get('x-robots-tag'), null, path);
});

test('the privacy page names exactly the keys it is given', () => {
  const words = source.languages.es;
  const keys = Object.keys(words.privacy.keys);
  const facts = { ...MARGIN_KEEPS, as_of: source.as_of };
  const html = privacyPage({ words, code: 'es', home: 'Inicio', keys, facts });
  for (const key of keys) assert.ok(html.includes(`<code>${key}</code>`), key);
  assert.ok(html.includes(dayIn('es', source.as_of)) && html.includes(`${MARGIN_KEEPS.receipt} días`));
  assert.throws(() => privacyPage({ words, code: 'es', home: '', keys: [...keys, 'mindicraft-new'], facts }), /must name exactly/u);
  assert.throws(() => privacyPage({ words, code: 'es', home: '', keys: keys.slice(1), facts }), /must name exactly/u);
});
