// The saved copy in a real browser. Run by hand, not by the build: it needs
// Chrome. It serves the finished site through the site's own worker, saves the
// book, takes the connection away in every way listed below, and says what a
// reader saw.
//
//   node test/browse-offline.mjs [dist] [port] [scratch folder] [dist without saving]
//
// The last one is built with SAVING at false in guide/offline.mjs. With it, the
// script also takes the whole feature away again. CHROME names the browser if it is not in the usual place on a Mac.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { packCopy } from '../guide/offline.mjs';
import worker from '../guide/xenia-worker.js';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
let DIST = resolve(process.argv[2] ?? join(REPO, 'guide', 'dist'));
const WITHOUT = process.argv[5] ? resolve(process.argv[5]) : '';
const PORT = Number(process.argv[3] ?? 8823);
const SCRATCH = process.argv[4] ? resolve(process.argv[4]) : tmpdir();
const SITE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const read = (path) => readFileSync(join(DIST, path), 'utf8');
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const words = JSON.parse(readFileSync(join(REPO, 'guide', 'offline-words.json'), 'utf8')).languages;

// ---------- the site, and everything that can go wrong with it ----------

const TYPES = { html: 'text/html', css: 'text/css', mjs: 'application/javascript', json: 'application/json', txt: 'text/plain; charset=utf-8' };
const changed = new Map(); // address -> words that differ from the files: a new edition
// slow: how long an address takes, in milliseconds. deny: no answer at all.
const trouble = { delay: 0, slow: {}, stall: '', cut: '', deny: '', status: 0 };
let asked = [];
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const text = changed.get(pathname);
    const path = join(DIST, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
    if (text === undefined && !existsSync(path)) return new Response(read('404.html'), { status: 404, headers: { 'content-type': 'text/html' } });
    const type = TYPES[(pathname.endsWith('/') ? 'html' : pathname.split('.').at(-1))] ?? 'application/octet-stream';
    const body = text ?? readFileSync(path);
    // Like the host: a browser that has these bytes already is told so.
    const headers = { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"` };
    if (request.headers.get('if-none-match') === headers.etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers });
  },
};
const sockets = new Set();
const server = http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url, SITE);
  asked.push(pathname);
  if (trouble.deny && pathname.startsWith(trouble.deny)) return request.socket.destroy();
  await pause(trouble.slow[pathname] ?? trouble.delay);
  if (trouble.status) return response.writeHead(trouble.status).end('the site is unwell');
  const answer = await worker.fetch(new Request(SITE + request.url, { headers: request.headers }), { ASSETS }, {});
  if (answer.status === 304) return response.writeHead(304, Object.fromEntries(answer.headers)).end();
  const body = gzipSync(Buffer.from(await answer.arrayBuffer()));
  response.writeHead(answer.status, { ...Object.fromEntries(answer.headers), 'content-encoding': 'gzip', 'content-length': body.length });
  if (trouble.cut && pathname.startsWith(trouble.cut)) {
    response.write(body.subarray(0, body.length >> 1));
    return setTimeout(() => response.destroy(), 300);
  }
  if (trouble.stall && pathname.startsWith(trouble.stall)) return response.write(body.subarray(0, body.length >> 1));
  return response.end(body);
});
server.on('connection', (socket) => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
});
const siteUp = () => new Promise((done) => server.listen(PORT, '127.0.0.1', done));
const siteDown = () =>
  new Promise((done) => {
    server.close(done);
    for (const socket of sockets) socket.destroy();
  });

// ---------- the browser, over the DevTools protocol ----------

mkdirSync(SCRATCH, { recursive: true });
const profile = mkdtempSync(join(SCRATCH, 'browse-offline-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
const portFile = join(profile, 'DevToolsActivePort');
while (!existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n')) await pause(50);
const [debugPort, browserPath] = readFileSync(portFile, 'utf8').trim().split('\n');
const wire = new WebSocket(`ws://127.0.0.1:${debugPort}${browserPath}`);
await new Promise((done) => wire.addEventListener('open', done, { once: true }));
let calls = 0;
const waiting = new Map();
const heard = [];
const send = (method, params = {}, sessionId) =>
  new Promise((done, refuse) => {
    waiting.set(++calls, { done, refuse, method });
    wire.send(JSON.stringify({ id: calls, method, params, sessionId }));
  });
const targets = new Map(); // session -> what it is
const conditions = { offline: false, clock: null };
const applyTo = async (sessionId, type) => {
  if (type !== 'page' && type !== 'service_worker') return;
  await send('Network.enable', {}, sessionId);
  await send('Network.emulateNetworkConditions', { offline: conditions.offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, sessionId);
  if (type === 'service_worker')
    await send('Runtime.evaluate', { expression: `{ const Real = self.RealDate ??= Date; self.Date = ${conditions.clock ? `class extends Real { constructor(...a) { super(...(a.length ? a : ['${conditions.clock}T12:00:00Z'])); } }` : 'Real'}; }` }, sessionId);
};
wire.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const { done, refuse, method } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? refuse(new Error(`${method}: ${message.error.message}`)) : done(message.result);
  }
  if (message.method === 'Target.attachedToTarget') {
    const { sessionId, targetInfo } = message.params;
    targets.set(sessionId, targetInfo.type);
    applyTo(sessionId, targetInfo.type).catch(() => {}).finally(() => send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {}));
  } else if (message.method === 'Target.detachedFromTarget') targets.delete(message.params.sessionId);
  else heard.push(message);
});
await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
const setConditions = async (next) => {
  Object.assign(conditions, next);
  for (const [sessionId, type] of [...targets]) await applyTo(sessionId, type).catch(() => {});
};
const offline = async () => (await setConditions({ offline: true }), siteDown());
const online = async () => (await siteUp(), setConditions({ offline: false }));

async function open() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  let session;
  while (!session) {
    await pause(20);
    const { targetInfos } = await send('Target.getTargets');
    if (!targetInfos.find((info) => info.targetId === targetId)?.attached) continue;
    session = [...targets].filter(([, type]) => type === 'page').at(-1)?.[0];
  }
  await send('Page.enable', {}, session);
  await send('Runtime.enable', {}, session);
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const loaded = async (go) => {
    const from = heard.length;
    const start = performance.now();
    await go();
    while (!heard.slice(from).some(({ method, sessionId }) => method === 'Page.loadEventFired' && sessionId === session)) {
      assert.ok(performance.now() - start < 45_000, 'the page never came');
      await pause(20);
    }
    return Math.round(performance.now() - start);
  };
  const goto = (address) => loaded(() => send('Page.navigate', { url: SITE + address }, session));
  const until = async (expression, limit = 30_000) => {
    const start = performance.now();
    for (;;) {
      const value = await run(expression).catch(() => false);
      if (value) return value;
      if (performance.now() - start > limit)
        assert.fail(`never true: ${expression}\n  the page says: ${await run(`document.querySelector('[data-copy-state]')?.textContent`).catch(() => '')}`);
      await pause(50);
    }
  };
  const press = (selector) => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const shot = async (name) =>
    writeFileSync(join(SCRATCH, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', {}, session)).data, 'base64'));
  return { session, run, goto, loaded, until, press, shot, close: () => send('Target.closeTarget', { targetId }) };
}

// Pressing "Remove" asks first; this says yes, and returns the question.
const removeRow = async (tab, i) => {
  const from = heard.length;
  const asked = () => heard.slice(from).find(({ method, sessionId }) => method === 'Page.javascriptDialogOpening' && sessionId === tab.session);
  tab.run(`document.querySelectorAll('[data-copy-list] button')[${i}].click()`).catch(() => {});
  while (!asked()) await pause(20);
  await send('Page.handleJavaScriptDialog', { accept: true }, tab.session);
  return asked().params.message;
};
// The Back button. True when the browser brought the page up as it was left.
const back = async (tab) => {
  const { currentIndex, entries } = await send('Page.getNavigationHistory', {}, tab.session);
  const from = heard.length;
  await send('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id }, tab.session);
  await pause(1000);
  return heard.slice(from).some(({ method, params, sessionId }) => method === 'Page.frameNavigated' && params.type === 'BackForwardCacheRestore' && sessionId === tab.session);
};
const LINE = `(document.querySelector('.copy-line')?.textContent ?? '')`;
const NEWS = `(document.querySelector('.copy-new p')?.getBoundingClientRect().height > 0)`;
const SAVE = `(({ textContent, hidden }) => hidden ? '' : textContent)(document.querySelector('[data-copy-save]'))`;
const H1 = `(document.querySelector('h1')?.textContent ?? '')`;
const STATE = `(document.querySelector('[data-copy-state]')?.textContent ?? '')`;
const kept = (tab) => tab.run(`caches.keys()`);
const workers = (tab) => tab.run(`navigator.serviceWorker.getRegistrations().then((all) => all.length)`);
const told = (what) => console.log(`  ${what}`);
const step = (name) => console.log(name);

try {
  await siteUp();
  const manifest = JSON.parse(read('offline/en.json'));
  const dueWildfire = JSON.parse(read('api/wildfire/index.json')).edition.next_review_due;
  const E = words.en.ui;

  step('reading without pressing');
  let tab = await open();
  await tab.goto('/en/');
  await tab.goto('/en/fire/bow-drill/');
  await tab.goto('/en/');
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0]);
  assert.ok(!asked.some((path) => /^\/(?:offline|sw\.mjs)/u.test(path)), 'nothing of the copy was asked for');
  told(await tab.run(`document.querySelector('[data-copy-save]').textContent`));

  step('a save cut off half way, with nothing saved before');
  trouble.cut = manifest.bundle;
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.includes('stopped before')`);
  told(await tab.run(STATE));
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0], 'nothing is left behind');
  trouble.cut = '';

  step('too little room');
  await send('Storage.overrideQuotaForOrigin', { origin: SITE, quotaSize: 2_000_000 }, tab.session);
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.includes('free space')`);
  told(await tab.run(STATE));
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0]);
  await send('Storage.overrideQuotaForOrigin', { origin: SITE }, tab.session);

  step('stopping it by hand');
  trouble.stall = manifest.bundle;
  await tab.press('[data-copy-save]');
  await tab.until(`document.querySelector('[data-copy-save]').textContent === ${JSON.stringify(E.stop)} && document.querySelector('progress').value > 0`);
  await pause(700);
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE} === ${JSON.stringify(E.trouble.stopped)}`);
  told(await tab.run(STATE));
  trouble.stall = '';

  step('saving');
  asked = [];
  const start = performance.now();
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.startsWith('Done')`);
  told(`${await tab.run(STATE)} (${Math.round(performance.now() - start)} ms, asked for ${[...new Set(asked)].join(' ')})`);
  assert.equal((await kept(tab)).length, 1);
  assert.equal(await workers(tab), 1);
  await pause(1000);
  assert.equal(await tab.run(SAVE), '', 'there is nothing left to stop');
  const use = await tab.run(`navigator.storage.estimate().then(({ usageDetails, usage }) => usageDetails?.caches ?? usage)`);
  told(`takes ${(use / 1e6).toFixed(1)} MB in this browser`);

  step('online with a copy: the live page, corrected or not');
  asked = [];
  changed.set('/wildfire/', read('wildfire/index.html').replace('<h1 id="wildfire-now-title">', '<h1 id="wildfire-now-title">CORRECTED '));
  await tab.goto('/wildfire/');
  assert.match(await tab.run(`document.querySelector('h1').textContent`), /^CORRECTED/u);
  assert.equal(await tab.run(LINE), '');
  assert.ok(asked.includes('/wildfire/'), 'the site itself was asked');
  changed.clear();

  step('no connection: the server is stopped and the network is off');
  await offline();
  told(`home in ${await tab.goto('/en/')} ms: ${await tab.run(LINE)}`);
  assert.match(await tab.run(LINE), /^Read from your saved copy, edition of /u);
  assert.ok(await tab.run(`getComputedStyle(document.querySelector('.keep-book')).borderLeftWidth === '4px'`), 'drawn with its stylesheet');
  await tab.run(`{ const q = document.getElementById('q'); q.value = 'toilet'; q.dispatchEvent(new Event('input')); }`);
  const found = await tab.run(`[...document.querySelectorAll('.toc [data-search]:not([hidden])')].map((a) => a.getAttribute('href')).join(' ')`);
  assert.match(found, /latrine/u);
  told(`search for "toilet" found ${found}`);
  await tab.shot('offline-home');
  told(`guide in ${await tab.goto('/en/water-and-wild-food/boil-water/')} ms: ${await tab.run(`document.querySelector('h1').textContent`)}`);
  assert.ok(await tab.run(`document.querySelectorAll('.card-watch li').length > 0`), 'its warnings are there');
  await tab.loaded(() => tab.press('.box.needs a'));
  told(`a guide it links to: ${await tab.run(`location.pathname + ' ' + document.querySelector('h1').textContent`)}`);
  assert.match(await tab.run(LINE), /saved copy/u);
  await tab.goto('/wildfire/');
  assert.match(await tab.run(`document.querySelector('h1').textContent`), /Leave now/u);
  assert.equal(await tab.run(`document.querySelectorAll('.copy-past').length`), 0, 'in date: no notice');
  assert.ok(await tab.run(`document.styleSheets.length === 1 && getComputedStyle(document.querySelector('.wildfire-now')).borderTopStyle !== ''`));
  await tab.shot('offline-wildfire');
  told(`Wildfire help: ${await tab.run(LINE)}`);
  for (const [address, lands] of [['/', '/en/'], ['/en', '/en/'], ['/en/index.html', '/en/'], ['/privacy/', '/en/privacy/'], ['/en/fire/bow-drill', '/en/fire/bow-drill/']]) {
    await tab.goto(address);
    assert.equal(await tab.run('location.pathname'), lands, address);
  }
  for (const address of ['/en/no/such-page/', '/remedies/', '/margin', '/zh/']) {
    await tab.goto(address);
    assert.equal(await tab.run(`document.querySelector('h1').textContent`), words.en.missing.title, address);
    assert.ok(await tab.run(`document.querySelectorAll('main nav a').length >= 17`), 'it leads to the shelves');
  }
  await tab.shot('offline-missing');
  told(`/en/no/such-page/, /remedies/, /margin and /zh/: "${words.en.missing.title}"`);
  await tab.goto('/en/offline/');
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 1 && ${STATE}.includes('could not be checked')`);
  told(`the page about the copy: ${await tab.run(`document.querySelector('[data-copy-list]').innerText.replace(/\\n+/g, ' ')`)} ${await tab.run(STATE)}`);
  await tab.shot('offline-page');
  await tab.goto('/en/system/');
  await tab.until(`document.querySelector('.system-button')`, 5000);
  told('the learning System opens too');

  step(`the clock past the review date (${dueWildfire})`);
  const later = new Date(Date.parse(dueWildfire) + 864e5).toISOString().slice(0, 10);
  await setConditions({ clock: dueWildfire });
  await tab.goto('/wildfire/');
  assert.equal(await tab.run(`document.querySelectorAll('.copy-past').length`), 0, 'its last day still counts');
  await setConditions({ clock: later });
  await tab.goto('/wildfire/');
  told(`on ${later}: ${await tab.run(`document.querySelector('.copy-past').textContent`)}`);
  assert.ok(await tab.run(`document.querySelector('.copy-past').getBoundingClientRect().height > 20 && document.querySelector('h1').textContent.includes('Leave now') && document.querySelectorAll('.wildfire-path li').length > 10`), 'the words stay');
  assert.equal(await tab.run(`document.querySelector('#main').innerText.replace(document.querySelector('.copy-past').innerText, '').includes(document.querySelector('.copy-line').innerText)`), true);
  await tab.shot('offline-wildfire-past');
  await tab.goto('/wildfire/quick.txt');
  assert.match(await tab.run(`document.body.innerText`), /^Wildfire help in this copy is past its review date/u);
  await tab.goto('/en/fire/bow-drill/');
  assert.equal(await tab.run(`document.querySelectorAll('.copy-past').length`), 0, 'a guide has no such date');
  await setConditions({ clock: '2020-01-01' });
  await tab.goto('/wildfire/');
  told(`a clock that is wrong: ${await tab.run(`document.querySelector('.copy-past').textContent`)}`);
  await setConditions({ clock: null });

  const Real = globalThis.Date;
  const siteClock = (day) => {
    globalThis.Date = day ? class extends Real { constructor(...a) { super(...(a.length ? a : [`${day}T12:00:00Z`])); } } : Real;
  };
  const checkBy = JSON.parse(read('api/season.json')).check_by;
  const dayAfter = new Date(Date.parse(checkBy) + 864e5).toISOString().slice(0, 10);
  const pinned = `(document.querySelector('.season-pin')?.getBoundingClientRect().height > 0)`;
  const stale = `(document.querySelector('.season-stale')?.getBoundingClientRect().height > 0)`;
  if (read('en/index.html').includes('class="season-pin"')) {
    // Only the opener's clock is moved here: the page's own script sees today.
    step(`the season's forecast past its check date (${checkBy}), in the copy`);
    await setConditions({ clock: checkBy });
    await tab.goto('/en/');
    assert.deepEqual([await tab.run(pinned), await tab.run(stale)], [true, false], 'its last day still counts');
    for (const clock of [dayAfter, '2020-01-01']) {
      await setConditions({ clock });
      await tab.goto('/en/');
      assert.deepEqual([await tab.run(pinned), await tab.run(stale)], [false, true], clock);
    }
    told(await tab.run(`document.querySelector('.season-stale').textContent`));
    await tab.run(`document.getElementById('season').scrollIntoView()`);
    await tab.shot('offline-season-past');
    await setConditions({ clock: null });
    await online();

    step('and on the live site, for a browser that kept the page of the day before');
    try {
      for (const [address, piece] of [['/', '.season-entry'], ['/en/', '.season-pin, #season']]) {
        siteClock(checkBy);
        await tab.goto(address);
        assert.ok(await tab.run(`document.querySelectorAll('${piece}').length > 0`), `${address} on ${checkBy}`);
        siteClock(dayAfter);
        await tab.goto(address);
        assert.equal(await tab.run(`document.querySelectorAll('${piece}').length`), 0, `${address} on ${dayAfter}`);
        assert.ok(!(await tab.run(`document.body.innerText`)).replaceAll('\u00a0', ' ').includes('El Niño'), address);
      }
      await tab.shot('live-home-past-season');
      told(`${checkBy}: on the cover and the home page. ${dayAfter}: on neither, with the same files`);
    } finally {
      siteClock(null);
    }
  } else {
    await online();
  }

  step('a line that is dead slow, half dead, or a site that is unwell');
  await tab.goto('/en/');
  assert.equal(await tab.run(LINE), '', 'the live page is back');
  trouble.delay = 15_000;
  const slow = await tab.goto('/en/fire/bow-drill/');
  assert.match(await tab.run(LINE), /saved copy/u);
  const again = await tab.goto('/en/fire/cook-on-fire/');
  told(`no answer for 15 s: the copy after ${slow} ms, the next page after ${again} ms`);
  assert.ok(slow > 5500 && slow < 8000 && again < 4500);
  trouble.delay = 5000;
  const patient = await tab.goto('/en/fire/cook-on-fire/?live');
  assert.equal(await tab.run(LINE), '');
  told(`"Try the live page" waited ${patient} ms and got it`);
  trouble.delay = 0;
  trouble.stall = '/en/fire/bow-drill/';
  const half = await tab.goto('/en/fire/bow-drill/');
  assert.match(await tab.run(LINE), /saved copy/u);
  assert.ok(await tab.run(`!!document.querySelector('.card-edition') && !!document.querySelector('.foot')`), 'never half a page');
  told(`a page that stops half way: the whole one from the copy after ${half} ms`);
  trouble.stall = '';
  for (const status of [403, 408, 429, 503]) {
    trouble.status = status;
    await tab.goto('/wildfire/');
    assert.match(await tab.run(LINE), /saved copy/u, String(status));
  }
  trouble.status = 429;
  await tab.goto('/wildfire/?live');
  assert.equal(await tab.run('document.body.innerText'), 'the site is unwell', 'asked for by hand, it is shown as it is');
  trouble.status = 0;
  told('403, 408, 429 and 503 open the copy; "Try the live page" shows such an answer as it is');
  await tab.goto('/en/no/such-page/');
  assert.equal(await tab.run(`document.querySelector('h1').textContent`), 'That page is not in the book.', 'a live 404 is a live 404');

  step('a corrected shelf with a review date, on a slow line');
  const dated = ['/wildfire/', '/en/power-cut/'].filter((address) => existsSync(join(DIST, address, 'index.html')));
  const corrected = (address) => changed.set(address, read(`${address}index.html`).replace(/(<h1[^>]*>)/u, '$1CORRECTED '));
  for (const address of dated) corrected(address);
  trouble.delay = 3500;
  trouble.slow = { '/en/fire/bow-drill/': 7000 };
  await tab.goto('/en/fire/bow-drill/');
  assert.match(await tab.run(LINE), /saved copy/u);
  await tab.goto('/en/fire/cook-on-fire/');
  assert.match(await tab.run(LINE), /saved copy/u, 'after one page that took 7 s, a guide waits less');
  for (const address of [...dated, ...dated]) {
    const took = await tab.goto(address);
    assert.match(await tab.run(H1), /^CORRECTED/u, address);
    assert.deepEqual([await tab.run(LINE), await tab.run(NEWS)], ['', false]);
    told(`3.5 s a page, after one that took 7 s: ${address} live and corrected after ${took} ms`);
    await tab.goto('/en/fire/bow-drill/'); // again one that takes too long
  }
  trouble.delay = 0;
  trouble.slow = {};
  for (const address of dated) {
    trouble.slow[address] = 8000;
    const took = await tab.goto(address);
    assert.deepEqual([/^CORRECTED/u.test(await tab.run(H1)), /saved copy/u.test(await tab.run(LINE)), await tab.run(NEWS)], [false, true, false], address);
    await tab.run(`scrollTo(0, 1200)`);
    await tab.until(NEWS, 15_000);
    assert.ok(await tab.run(`(({ top, bottom }) => top >= 0 && bottom < innerHeight)(document.querySelector('.copy-new p').getBoundingClientRect())`), 'in sight, wherever the reader is');
    assert.ok(!(await tab.run(H1)).startsWith('CORRECTED'), 'nothing changes by itself');
    told(`8 s a page: ${address} from the copy after ${took} ms, then: "${await tab.run(`document.querySelector('.copy-new').textContent`)}"`);
    await tab.shot(`late-${address.replace(/\W+/gu, '')}`);
    await tab.loaded(() => tab.press('.copy-new a'));
    assert.match(await tab.run(H1), /^CORRECTED/u, 'the way to the live page');
    assert.equal(await tab.run(LINE), '');
  }
  changed.clear();
  asked = [];
  await tab.goto(dated[0]);
  assert.match(await tab.run(LINE), /saved copy/u);
  await pause(9000);
  assert.deepEqual([asked.filter((path) => path === dated[0]).length, await tab.run(NEWS)], [2, false], 'the live page came, with the same words: nothing to say');
  trouble.slow = {};
  // Past the date the site and the copy both say so, each in a line of its own.
  // That is no correction: the reader hears it once, and not "not the same" too.
  siteClock('2099-01-01');
  await setConditions({ clock: '2099-01-01' });
  for (const address of dated) {
    trouble.slow[address] = 8000;
    asked = [];
    await tab.goto(address);
    await pause(9000);
    assert.deepEqual([asked.filter((path) => path === address).length, await tab.run(NEWS)], [2, false], address);
    assert.equal(await tab.run(`document.querySelectorAll('.copy-past, .wildfire-past, .power-cut-past').length`), 1, `${address}: one notice in the copy`);
    trouble.slow = {};
    await tab.goto(`${address}?live`);
    assert.deepEqual([await tab.run(LINE), await tab.run(`document.querySelectorAll('.wildfire-past, .power-cut-past').length`)], ['', 1], `${address}: one on the live page`);
  }
  siteClock(null);
  await setConditions({ clock: null });
  told('past its review date: one notice in the copy, one on the live page, and no word of a correction');
  await offline();
  await tab.goto(dated[0]);
  corrected(dated[0]);
  assert.equal(await tab.run(NEWS), false);
  await online();
  await tab.until(NEWS, 5000);
  told('read with no connection: the line comes when the connection is back, without a press');
  changed.clear();

  step('what the site is asked for while a copy is saved');
  asked = [];
  for (const address of ['/en/fire/bow-drill/', '/wildfire/', '/en/']) {
    await tab.goto(address);
    await pause(3000);
  }
  told(asked.join(' '));
  assert.ok(asked.includes('/sw.mjs') && asked.includes('/offline/en.json'), 'both are on the privacy page');
  // A page and its parts, and the two files that the privacy page names.
  assert.deepEqual([...new Set(asked)].filter((path) => !/^\/(?:en\/|en\/fire\/bow-drill\/|wildfire\/|sw\.mjs|offline\/en\.json)$/u.test(path)), [], 'and nothing else');

  step('a copy that is damaged');
  const [whole] = await kept(tab);
  await tab.run(`caches.open(${JSON.stringify(whole)}).then((copy) => copy.put('/offline/record.json', new Response('{"lang":"en","bu')))`);
  for (const address of ['/wildfire/', '/en/fire/bow-drill/']) {
    await tab.goto(address);
    assert.ok((await tab.run(H1)) && !(await tab.run(LINE)), `${address}: the site is still there`);
  }
  await tab.goto('/en/offline/');
  await tab.until(`${STATE} === ${JSON.stringify(E.none)}`);
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0], 'what nobody can read is cleared');
  await tab.goto('/en/offline/'); // a page that no worker has touched
  trouble.deny = '/sw.mjs';
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE} === ${JSON.stringify(E.trouble.offline)}`);
  told(`the line drops when only /sw.mjs is missing: ${await tab.run(STATE)}`);
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0]);
  trouble.deny = '';
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.startsWith('Done')`);
  assert.deepEqual([(await kept(tab)).length, await workers(tab)], [1, 1], 'and it can be saved again');
  await tab.until(`${STATE}.endsWith(${JSON.stringify(E.newest)})`);

  step('the site goes back to an earlier edition');
  changed.set('/offline/en.json', JSON.stringify({ ...manifest, edition: '00000000', built: '2026-01-05' }));
  await tab.goto('/en/offline/');
  await tab.until(`${STATE}.includes('5 January 2026')`);
  assert.ok(!(await tab.run(STATE)).includes('newer'));
  told(await tab.run(STATE));
  changed.clear();

  step('a new edition while the old one is saved');
  const bundle = JSON.parse(read(manifest.bundle));
  const MARK = 'SECOND EDITION';
  const files = Object.fromEntries(Object.entries(bundle.files).map(([address, text]) => [address, text.replace(/(<h1[^>]*>)/u, `$1${MARK} `)]));
  const { edition, files: count, bytes, ...copy } = bundle.copy;
  const second = packCopy({ files, copy: { ...copy, built: later, marks: { ...copy.marks, edition: `Read from your saved copy, edition of ${later}.` } }, dated: {} });
  for (const [address, text] of Object.entries(files)) if (!address.includes('?')) changed.set(address, text);
  changed.set('/offline/en.json', JSON.stringify(second.manifest));
  changed.set(second.manifest.bundle, second.bundle);
  await tab.goto('/en/');
  await tab.until(`${STATE}.includes('newer edition')`);
  told(await tab.run(`${STATE} + ' [' + document.querySelector('[data-copy-save]').textContent + ']'`));
  assert.ok((await tab.run(`document.querySelector('h1').textContent`)).startsWith(MARK), 'online, the new words at once');
  await tab.shot('newer-edition');
  await offline();
  for (const address of ['/en/', '/en/fire/bow-drill/', '/wildfire/']) {
    await tab.goto(address);
    assert.ok(!(await tab.run(`document.documentElement.textContent`)).includes(MARK), `${address}: the old copy is all old`);
  }
  await online();

  step('a renewal cut off half way');
  await tab.goto('/en/');
  await tab.until(`${STATE}.includes('newer edition')`);
  const before = await kept(tab);
  trouble.cut = second.manifest.bundle;
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.includes('stopped before')`);
  told(await tab.run(STATE));
  assert.deepEqual(await kept(tab), before, 'the old copy is as it was');
  trouble.cut = '';

  step('a window closed while the new copy was being written');
  await tab.run(`caches.open('mindicraft-offline/en/00000000/1').then((half) => half.put('/en/', new Response('half a book')))`);
  await offline();
  await tab.goto('/en/');
  assert.ok(!(await tab.run(`document.body.textContent`)).includes('half a book'));
  await online();
  await tab.goto('/en/');
  await tab.until(`caches.keys().then((all) => all.length === 1)`);
  told('the unfinished one is never opened, and the next visit clears it');

  step('renewing');
  await tab.until(`${STATE}.includes('newer edition')`);
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.startsWith('Done')`);
  const after = await kept(tab);
  assert.equal(after.length, 1);
  assert.ok(after[0].includes(second.manifest.edition) && after[0] !== before[0]);
  await offline();
  for (const address of ['/en/', '/en/fire/bow-drill/', '/wildfire/']) {
    await tab.goto(address);
    assert.ok((await tab.run(`document.querySelector('h1').textContent`)).startsWith(MARK), `${address}: all new`);
    assert.match(await tab.run(LINE), new RegExp(later, 'u'));
  }
  told(await tab.run(LINE));
  await online();

  step('two languages, then taking them away');
  changed.clear();
  await tab.goto('/zh/offline/');
  await tab.until(`!document.querySelector('[data-copy-save]').hidden`);
  await tab.press('[data-copy-save]');
  await tab.until(`${STATE}.startsWith('存好了')`);
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 2`);
  told(await tab.run(`document.querySelector('[data-copy-list]').innerText.replace(/\\n+/g, ' ')`));
  await tab.shot('two-languages');
  await offline();
  await tab.goto('/zh/system/');
  await tab.until(`document.querySelector('.system-button')`, 5000);
  await tab.press('.system-button');
  const ready = await tab.until(`document.querySelector('.system-ready-list strong')?.textContent`, 5000);
  assert.match(ready, /\p{Script=Han}/u, 'the System names the guides in the language of the copy');
  told(`the System in the Chinese copy: ${ready}`);
  await tab.run(`localStorage.clear()`);
  await online();
  await tab.goto('/zh/offline/');
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 2`);

  // A second window, busy with a third language while this one removes.
  const other = await open();
  const spanish = JSON.parse(read('offline/es.json'));
  await other.goto('/es/');
  trouble.slow = { '/offline/es.json': 60_000 };
  await other.press('[data-copy-save]');
  await other.until(`${SAVE} === ${JSON.stringify(words.es.ui.stop)}`);
  await removeRow(tab, 0);
  await tab.until(`${STATE}.includes(${JSON.stringify(words.zh.ui.trouble.busy)})`);
  assert.equal((await kept(tab)).length, 2);
  told(`while another window saves: ${await tab.run(STATE)}`);
  await pause(700);
  await other.press('[data-copy-save]');
  await other.until(`${STATE} === ${JSON.stringify(words.es.ui.trouble.stopped)}`, 2000);
  assert.ok(!asked.includes(spanish.bundle), 'stopped before the first answer');
  trouble.slow = {};
  await other.close();

  // The first page says that a copy is saved. Remove it on the page about the
  // copy, press Back, and it must not say so any more.
  await tab.goto('/en/');
  await tab.until(`${STATE}.includes('saved in this browser')`);
  await tab.goto('/en/offline/');
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 2`);
  const english = await tab.run(`[...document.querySelectorAll('[data-copy-list] li')].findIndex((row) => row.textContent.startsWith('English'))`);
  told(`asked first: ${await removeRow(tab, english)}`);
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 1 && ${STATE}.includes('Removed')`);
  assert.equal(await tab.run(STATE), E.removed, 'the Chinese one is still here, so it does not say that none is');
  assert.equal(await workers(tab), 1, 'the other language still needs its opener');
  const asLeft = await back(tab);
  assert.deepEqual([await tab.run('location.pathname'), await tab.run(STATE)], ['/en/', '']);
  assert.match(await tab.run(SAVE), /^Save this book/u);
  told(`Back to the first page (${asLeft ? 'as it was left' : 'loaded again'}): it offers to save the book`);
  await tab.goto('/zh/offline/');
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 1`);
  await removeRow(tab, 0);
  await tab.until(`document.querySelectorAll('[data-copy-list] li').length === 0`);
  told(await tab.run(STATE));
  assert.deepEqual([await kept(tab), await workers(tab)], [[], 0], 'the caches and the worker are gone');
  await tab.goto('/en/fire/bow-drill/');
  assert.equal(await tab.run('navigator.serviceWorker.controller'), null);

  if (WITHOUT) {
    const book = DIST;
    const saveTwo = async () => {
      for (const [code, done] of [['en', E.saved], ['zh', words.zh.ui.saved]]) {
        await tab.goto(`/${code}/`);
        await tab.press('[data-copy-save]');
        await tab.until(`${STATE}.startsWith(${JSON.stringify(done)})`);
      }
      assert.deepEqual([(await kept(tab)).length, await workers(tab)], [2, 1]);
    };
    step('the whole feature is taken away, with two languages saved');
    await saveTwo();
    await tab.run(`caches.open('not-ours').then(() => true)`);
    DIST = WITHOUT;
    const from = performance.now();
    await tab.goto('/en/fire/bow-drill/');
    await tab.until(`navigator.serviceWorker.getRegistrations().then((all) => !all.length)`, 10_000);
    assert.deepEqual([await kept(tab), await workers(tab)], [['not-ours'], 0]);
    told(`one guide page, and ${Math.round(performance.now() - from)} ms after it was asked for no copy and no worker is left`);
    for (const code of ['en', 'zh', 'yue', 'es']) {
      await tab.goto(`/${code}/`);
      assert.deepEqual([await tab.run(`!!document.querySelector('[data-copy]')`), await tab.run('navigator.serviceWorker.controller')], [false, null], code);
      await tab.goto(`/${code}/offline/`);
      assert.deepEqual([await tab.run(`!!document.querySelector('[data-copy]')`), await tab.run(`document.querySelector('.copy-page .lede').textContent`)], [false, words[code].page.off]);
    }
    await tab.goto('/en/offline/');
    told(await tab.run(`document.querySelector('.copy-page .lede').textContent`));
    await tab.shot('switched-off');

    step('and from a browser whose worker is broken and answers no page');
    DIST = book;
    await tab.run(`caches.delete('not-ours')`);
    await saveTwo();
    changed.set('/sw.mjs', `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => event.request.mode === 'navigate' && event.respondWith(Response.error()));`);
    await tab.goto('/en/');
    await pause(3000);
    const opens = async (address) => {
      const { errorText } = await send('Page.navigate', { url: SITE + address }, tab.session);
      await pause(3000);
      return !errorText;
    };
    assert.equal(await opens('/en/fire/bow-drill/'), false, 'the broken one is in');
    changed.clear();
    DIST = WITHOUT;
    let tries = 1;
    while (!(await opens('/en/fire/bow-drill/'))) assert.ok((tries += 1) < 6, 'the broken worker stays');
    assert.deepEqual([await kept(tab), await workers(tab)], [[], 0]);
    told(`the broken one opened no page; with sw-off.mjs out, page number ${tries} came, and no copy and no worker is left`);
    DIST = book;
  }

  step('a browser that cannot save, and one without script');
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Navigator.prototype, 'serviceWorker', { value: undefined })` }, tab.session);
  await tab.goto('/en/');
  assert.ok(await tab.run(`document.querySelector('[data-copy-save]').hidden && !document.querySelector('[data-copy-cannot]').hidden`));
  told(await tab.run(`document.querySelector('[data-copy-cannot]').textContent`));
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier }, tab.session);
  await send('Emulation.setScriptExecutionDisabled', { value: true }, tab.session);
  await tab.goto('/en/offline/');
  await tab.shot('no-script');
  await send('Emulation.setScriptExecutionDisabled', { value: false }, tab.session);
  await tab.close();
  console.log('every step above passed');
} finally {
  chrome.kill();
  for (const socket of sockets) socket.destroy();
  server.close();
  await pause(500);
  rmSync(profile, { recursive: true, force: true });
}
