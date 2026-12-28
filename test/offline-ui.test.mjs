// Saving, stopping and removing the copy, in the stand-in page with a browser's
// storage played by hand. browse-offline.mjs does the same in a real Chrome;
// here are the moments that are hard to bring about there.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { copyBox } from '../guide/offline.mjs';
import { standInPage } from './stand-in-page.mjs';

const read = (name) => readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8');
const words = JSON.parse(read('offline-words.json')).languages.en;
const saver = read('offline-ui.mjs').replaceAll('export async function', 'async function');
// Longer than a few tries for the lock, which here wait no time at all.
const settled = () => new Promise((done) => setTimeout(done, 40));

const bundle = JSON.stringify({ copy: { lang: 'en', language: 'English', built: '2026-12-28', edition: 'e1', bytes: 9e5, shelves: [] }, files: { '/en/': 'home' } });
const manifest = { edition: 'e1', built: '2026-12-28', bundle: '/offline/en-e1.json', bytes: Buffer.byteLength(bundle), sha256: createHash('sha256').update(bundle).digest('hex'), megabytes: 0.7 };
const record = (lang) => JSON.stringify({ lang, language: lang, built: '2026-12-01', edition: 'e0', bytes: 1e6, saved_at: '2026-12-01T00:00:00Z', shelves: [] });

// full: the page about the copy, or else a home page. register: what the browser
// does when it is asked to take the program that opens the copy.
function reader({ saved = [], site = {}, persist = async () => true, full = true, register = async () => {} } = {}) {
  const stores = new Map(saved.map((lang) => [`mindicraft-offline/${lang}/e0/1`, new Map([['/offline/record.json', record(lang)]])]));
  const files = { '/offline/en.json': () => Response.json(manifest), [manifest.bundle]: () => new Response(bundle), '/sw.mjs': () => new Response('//'), ...site };
  const registered = { unregister: async () => void (state.worker = undefined) };
  const state = { worker: saved.length ? registered : undefined, locked: false, broken: false, timers: [] };
  let held = false;
  const page = standInPage(`<html lang="en"><body>${copyBox({ words, code: 'en', ui: '/offline-ui.mjs', shelves: [], full })}</body></html>`, {
    AbortController, Response, TextDecoder, Uint8Array, crypto, performance,
    confirm: () => true,
    // A wait of a moment passes at once; a long one passes when the test says so.
    setTimeout: (work, ms) => (ms > 1000 ? state.timers.push({ work, ms }) : setTimeout(work, 0)),
    clearTimeout: (timer) => (typeof timer === 'number' ? (state.timers[timer - 1] = null) : clearTimeout(timer)),
    fetch: async (path, { signal } = {}) => {
      signal?.throwIfAborted();
      return new Promise((done, refuse) => {
        signal?.addEventListener('abort', () => refuse(signal.reason));
        Promise.resolve(files[path]()).then(done, refuse);
      });
    },
    caches: {
      keys: async () => [...stores.keys()],
      open: async (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const store = stores.get(name);
        return { put: async (address, answer) => void store.set(address, await answer.text()), keys: async () => [...store.keys()] };
      },
      match: async (address, { cacheName }) => {
        const text = stores.get(cacheName)?.get(address);
        return text === undefined ? undefined : new Response(text);
      },
      delete: async (name) => {
        if (state.broken) throw new Error('UnknownError');
        return stores.delete(name);
      },
    },
    navigator: {
      serviceWorker: {
        getRegistration: async () => state.worker,
        register: async () => (await register(), (state.worker = registered)),
        ready: Promise.resolve(),
      },
      storage: { estimate: async () => ({ quota: 1e9, usage: 0 }), persist, persisted: async () => true },
      locks: {
        request: async (name, options, work) => {
          if (held || state.locked) return work(null);
          held = true;
          try {
            return await work({ name });
          } finally {
            held = false;
          }
        },
      },
    },
  });
  page.run(saver);
  const box = page.document.querySelector('[data-copy]');
  return {
    state,
    stores,
    said: () => box.querySelector('[data-copy-state]').textContent,
    rows: () => box.querySelectorAll('[data-copy-list] li').length,
    meter: box.querySelector('[data-copy-meter]'),
    lasting: () => box.querySelector('[data-copy-lasting]').textContent,
    button: box.querySelector('[data-copy-save]'),
    save: () => page.window.save(),
    show: () => page.window.show(),
    remove: async () => {
      box.querySelector('[data-copy-list] li button').click();
      await settled();
    },
  };
}

test('a book is saved whole, and can be taken away again', async () => {
  const page = reader();
  await page.save();
  await settled();
  assert.deepEqual([page.said().startsWith(words.ui.saved), page.rows(), page.stores.size], [true, 1, 1]);
  await page.remove();
  assert.deepEqual([page.said().startsWith(words.ui.removed), page.rows(), page.stores.size, page.state.worker], [true, 0, 0, undefined]);
});

test('"Removed" is said only when it was removed', async () => {
  const busy = reader({ saved: ['en'] });
  await busy.show();
  busy.state.locked = true;
  await busy.remove();
  assert.equal(busy.said(), words.ui.trouble.busy);
  assert.equal(busy.stores.size, 1, 'another window holds the copy');

  const broken = reader({ saved: ['en'] });
  await broken.show();
  broken.state.broken = true;
  await broken.remove();
  assert.ok(!broken.said().includes(words.ui.removed) && broken.rows() === 1);
});

test('stop works while the site has not answered, and a site that never does is not waited for', async () => {
  const silent = { '/offline/en.json': () => new Promise(() => {}) };
  const stopped = reader({ site: silent });
  const saving = stopped.save();
  await settled();
  assert.equal(stopped.button.textContent, words.ui.stop);
  await new Promise((done) => setTimeout(done, 650)); // not the second half of a double tap
  await stopped.save();
  await saving;
  assert.deepEqual([stopped.said(), stopped.stores.size], [words.ui.trouble.stopped, 0]);

  const still = reader({ site: silent });
  const waiting = still.save();
  await settled();
  for (const timer of still.state.timers.splice(0)) timer?.work();
  await waiting;
  assert.equal(still.said(), words.ui.trouble.offline);

  const show = reader({ saved: ['en'], site: silent });
  const shown = show.show();
  await settled();
  for (const timer of show.state.timers.splice(0)) timer?.work();
  await shown;
  assert.ok(show.said().includes(words.ui.unasked), 'and the page about the copy says that it could not ask');
});

test('a late yes to keeping the copy does not say that a removed one is saved', async () => {
  let answer;
  const page = reader({ persist: () => new Promise((done) => { answer = done; }) });
  await page.save();
  await settled();
  await page.remove();
  const said = page.said();
  answer(true);
  await settled();
  assert.deepEqual([page.said(), page.lasting()], [said, '']);
  assert.ok(!said.includes(words.ui.saved));
});

test('after a good save there is no button left that says stop', async () => {
  for (const full of [true, false]) {
    const page = reader({ full });
    await page.save();
    assert.ok(page.said().startsWith(words.ui.saved));
    assert.deepEqual([page.button.hidden, page.meter.hidden], [true, true], full ? 'the page about the copy' : 'the first page');
  }
  const failed = reader({ site: { [manifest.bundle]: () => new Response('x', { status: 503 }) } });
  const label = failed.button.textContent;
  await failed.save();
  assert.deepEqual([failed.said(), failed.button.hidden, failed.button.textContent, failed.meter.hidden], [words.ui.trouble.offline, false, label, true], 'after one that failed it can be pressed again');
});

test('a copy whose record cannot be read is cleared, and the book can be saved again', async () => {
  const page = reader({ saved: ['en'] });
  const [name] = page.stores.keys();
  page.stores.get(name).set('/offline/record.json', record('en').slice(0, 40));
  await page.show();
  assert.deepEqual([page.said(), page.stores.size, page.state.worker], [words.ui.none, 0, undefined], 'no copy, and nothing left behind');
  await page.save();
  assert.ok(page.said().startsWith(words.ui.saved), page.said());
  assert.equal(page.stores.size, 1);

  const pressed = reader({ saved: ['en'], full: false });
  pressed.stores.get(name).set('/offline/record.json', '{"lang":"en","bu');
  await pressed.save();
  assert.ok(pressed.said().startsWith(words.ui.saved), pressed.said());
  assert.equal(pressed.stores.size, 1);
});

test('"No copy is saved" is not said while another language is', async () => {
  const page = reader({ saved: ['zh'] });
  await page.show();
  assert.deepEqual([page.rows(), page.said(), page.button.hidden], [1, '', false]);
  await page.remove();
  assert.ok(page.said().includes(words.ui.none));
});

test('an edition is called newer only when it is', async () => {
  const says = async (built) => {
    const page = reader({ saved: ['en'], site: { '/offline/en.json': () => Response.json({ ...manifest, built }) } });
    await page.show();
    assert.equal(page.button.hidden, false, 'it can be fetched either way');
    return page.said();
  };
  const day = (sentence, date) => sentence.replace('{date}', date);
  assert.ok((await says('2026-12-28')).endsWith(day(words.ui.newer, '28 December 2026')));
  assert.ok((await says('2026-11-30')).endsWith(day(words.ui.other, '30 November 2026')), 'the site went back to an earlier one');
  assert.ok((await says('2026-12-01')).endsWith(day(words.ui.other, '1 December 2026')), 'two of one day');
});

test('a line that drops before the last file is not called a browser that forbids', async () => {
  const no = async () => { throw new TypeError('Failed to register a ServiceWorker'); };
  const line = reader({ register: no, site: { '/sw.mjs': () => Promise.reject(new TypeError('Failed to fetch')) } });
  await line.save();
  assert.deepEqual([line.said(), line.stores.size], [words.ui.trouble.offline, 0]);

  const forbidden = reader({ register: no });
  await forbidden.save();
  assert.deepEqual([forbidden.said(), forbidden.stores.size], [words.ui.trouble.blocked, 0], 'the file came, and the browser still said no');

  let tries = 0;
  const once = reader({ register: async () => { if ((tries += 1) === 1) await no(); } });
  await once.save();
  assert.ok(once.said().startsWith(words.ui.saved), 'a line that came back');

  const still = reader({ register: () => new Promise(() => {}) });
  const saving = still.save();
  await settled();
  for (const timer of still.state.timers.splice(0)) timer?.work();
  await saving;
  assert.deepEqual([still.said(), still.stores.size], [words.ui.trouble.offline, 0], 'and one that went still');
});
