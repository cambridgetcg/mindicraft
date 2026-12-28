// Saving the book in this browser, and what a reader can do with the copy.
//
// A home page loads this only when the reader presses save, or when a copy is
// already here; the page about the copy, /{lang}/offline/, always does. It asks
// this site for three things and no other site for anything: one small file that
// names the newest edition and, on a press, the book itself as one file and the
// program that opens it, /sw.mjs.
//
// All or nothing: the book is fetched whole and checked against its digest,
// written into a cache of its own, and gets its record last. Only then does the
// copy before it go. A cache without a record is an unfinished one: nothing
// reads it, and the next visit clears it.

const PREFIX = 'mindicraft-offline/';
const RECORD = '/offline/record.json';
const STALLED = 30_000; // this long without a byte, and the download has stopped

const box = document.querySelector('[data-copy]');
const lang = box.dataset.copy;
const words = JSON.parse(document.getElementById('copy-words').textContent);
const part = (name) => box.querySelector(`[data-copy-${name}]`);
const button = part('save');
const state = part('state');
const meter = part('meter');
const list = part('list');

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
const number = (value, digits = 0) =>
  new Intl.NumberFormat(words.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
const day = (iso) =>
  new Intl.DateTimeFormat(words.locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const moment = (iso) =>
  new Intl.DateTimeFormat(words.locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));
const megabytes = (bytes) => number(Math.ceil(bytes / 1e6));

class Trouble extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

function say(...sentences) {
  state.textContent = sentences.filter(Boolean).join(words.gap);
  state.hidden = !state.textContent;
}

// ---------- what is here ----------

async function everyCache() {
  const found = [];
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) continue;
    const record = await caches.match(RECORD, { cacheName: name });
    // A record nobody can read is no record: sw.mjs cannot open that copy either.
    found.push({ name, record: record ? await record.json().catch(() => null) : null });
  }
  return found.sort((a, b) => ((a.record?.saved_at ?? '') < (b.record?.saved_at ?? '') ? 1 : -1));
}
const copies = async () => (await everyCache()).filter(({ record }) => record);
const mine = async () => (await copies()).find(({ record }) => record.lang === lang) ?? null;
const registration = () => navigator.serviceWorker.getRegistration('/');

// One window at a time writes or clears; a second one is told so. A browser too
// old for locks saves without one, and clears only when it saves.
const alone = (work) =>
  navigator.locks
    ? navigator.locks.request('mindicraft-offline', { ifAvailable: true }, (lock) => (lock ? work() : undefined))
    : work();

// Clear what a cut-off save left behind, a copy that a newer one replaced, and
// copies the browser took the opener from: without it no page can be read. An
// opener with nothing left to open goes too.
async function tidy() {
  const seen = new Set();
  const opened = await registration();
  for (const { name, record } of await everyCache()) {
    if (record && opened && !seen.has(record.lang)) seen.add(record.lang);
    else await caches.delete(name);
  }
  if (!seen.size) await opened?.unregister();
}

// ---------- fetching ----------

// Why a request was given up: the line went still, or the reader pressed stop.
const whyStopped = ({ signal }) => (signal.reason instanceof Trouble ? signal.reason : new Trouble('stopped'));

async function newest(stop = new AbortController()) {
  const timer = setTimeout(() => stop.abort(new Trouble('offline')), STALLED);
  try {
    const answer = await fetch(`/offline/${lang}.json`, { cache: 'no-store', signal: stop.signal });
    if (!answer.ok) throw new Trouble('offline');
    return await answer.json();
  } catch {
    throw stop.signal.aborted ? whyStopped(stop) : new Trouble('offline');
  } finally {
    clearTimeout(timer);
  }
}

async function download(edition, stop) {
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(new Trouble('cut')), STALLED);
  };
  let got = 0;
  try {
    alive();
    const answer = await fetch(edition.bundle, { cache: 'no-store', signal: stop.signal });
    if (!answer.ok) throw new Trouble('offline');
    const bytes = new Uint8Array(edition.bytes);
    const reader = answer.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (got + value.length > bytes.length) throw new Trouble('cut');
      bytes.set(value, got);
      got += value.length;
      meter.value = got / bytes.length;
      alive();
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    if (got !== bytes.length || hex !== edition.sha256) throw new Trouble('cut');
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (stop.signal.aborted) throw whyStopped(stop);
    throw error instanceof Trouble ? error : new Trouble(got ? 'cut' : 'offline');
  } finally {
    clearTimeout(timer);
  }
}

const TYPES = { css: 'text/css', mjs: 'text/javascript', json: 'application/json', txt: 'text/plain' };
const typeOf = (address) => `${TYPES[address.split('?')[0].split('.')[1]] ?? 'text/html'}; charset=utf-8`;

async function write(name, bundle) {
  const cache = await caches.open(name);
  const put = (address, text) =>
    cache.put(address, new Response(text, { headers: { 'content-type': typeOf(address) } }));
  const files = Object.entries(bundle.files);
  for (let i = 0; i < files.length; i += 20)
    await Promise.all(files.slice(i, i + 20).map(([address, text]) => put(address, text)));
  if ((await cache.keys()).length !== files.length) throw new Trouble('blocked');
  // The record is the last thing written. Until it is there, this is no copy.
  await put(RECORD, JSON.stringify({ ...bundle.copy, saved_at: new Date().toISOString() }));
}

// The program that opens the copy comes last, and the line can drop just before
// it. The browser's own error does not say whether the file did not come or was
// not allowed, so the site is asked for it too. Only if it comes is it the browser.
async function opener() {
  const register = () => navigator.serviceWorker.register('/sw.mjs', { scope: '/', updateViaCache: 'none' });
  let why = 'offline';
  const ready = async () => {
    await register().catch(async () => {
      if (!(await fetch('/sw.mjs', { cache: 'no-store' }).catch(() => null))?.ok) throw new Trouble('offline');
      await register();
    });
    why = 'blocked';
    await navigator.serviceWorker.ready;
  };
  let timer;
  const late = new Promise((_, refuse) => {
    timer = setTimeout(() => refuse(new Trouble(why)), 20_000);
  });
  await Promise.race([ready(), late]).finally(() => clearTimeout(timer));
}

// ---------- the two things a reader can press ----------

let stopping = null;
let pressed = 0;

export async function save() {
  // The same button stops it, but not in the second half of a double tap.
  if (stopping) return performance.now() - pressed > 600 ? stopping.abort() : undefined;
  pressed = performance.now();
  stopping = new AbortController();
  try {
    await inTurn(keep);
  } finally {
    stopping = null;
  }
}

// Clearing up takes a moment and holds the same lock; a second window that is
// saving holds it for longer, and is worth a word. True when the work was done.
async function inTurn(work) {
  for (let tries = 0; tries < 4; tries += 1) {
    if (await alone(work)) return true;
    await new Promise((done) => setTimeout(done, 250));
  }
  say(words.trouble.busy);
  return false;
}

async function keep() {
  const before = await mine().catch(() => null);
  const label = button.textContent;
  button.textContent = words.stop;
  meter.value = 0;
  meter.hidden = false;
  say(words.fetching);
  let name = '';
  try {
    const edition = await newest(stopping);
    const space = await navigator.storage?.estimate?.().catch(() => null);
    if (space?.quota && space.quota - space.usage < edition.bytes * 1.5) throw new Trouble('room');
    const bundle = await download(edition, stopping);
    button.hidden = true;
    meter.hidden = true;
    say(words.writing);
    name = `${PREFIX}${lang}/${edition.edition}/${Date.now()}`;
    await write(name, bundle);
    await opener();
    // Whole, and it can be opened: this one stays, and the one before it goes.
    const now = name;
    name = '';
    for (const old of await everyCache())
      if (old.name !== now && (!old.record || old.record.lang === lang)) await caches.delete(old.name);
    await show(words.saved);
    // Ask the browser not to clear the copy when space runs low. It may say no.
    // It may also ask the reader first, so the answer changes only that one line.
    navigator.storage?.persist?.().then(howLong).catch(() => {});
  } catch (error) {
    if (name) await caches.delete(name).catch(() => false);
    if (!(await copies().catch(() => [])).length) await (await registration().catch(() => null))?.unregister();
    const kind =
      error instanceof Trouble ? error.kind : /quota/i.test(`${error?.name} ${error?.message}`) ? 'room' : 'blocked';
    button.textContent = label;
    button.hidden = false;
    say(
      fill(words.trouble[kind], { disk: words.disk }),
      before && fill(words.kept, { date: day(before.record.built) })
    );
  } finally {
    // After a good save show() has set the button already.
    meter.hidden = true;
  }
  return true;
}

async function remove(record) {
  if (!confirm(fill(words.sure, { language: record.language }))) return;
  const work = async () => {
    for (const { name, record: other } of await everyCache())
      if (!other || other.lang === record.lang) await caches.delete(name);
    if (!(await copies()).length) await (await registration())?.unregister();
    return true;
  };
  try {
    if (await inTurn(work)) await show(words.removed);
  } catch {
    await show(); // it did not go: the list shows what is still here
  }
}

// ---------- what the page shows ----------

function row({ record }) {
  const today = new Date().toISOString().slice(0, 10);
  const item = document.createElement('li');
  const line = (text) => {
    const p = document.createElement('p');
    p.textContent = text;
    item.append(p);
  };
  line(
    fill(words.row, {
      language: record.language,
      date: day(record.built),
      edition: record.edition,
      saved: moment(record.saved_at),
      disk: megabytes(record.bytes),
    })
  );
  for (const shelf of record.shelves)
    line(fill(today > shelf.due ? words.past : words.due, { shelf: words.shelves[shelf.key] ?? shelf.name, due: day(shelf.due) }));
  const away = document.createElement('button');
  away.type = 'button';
  away.className = 'keep-button';
  away.textContent = fill(words.remove, { language: record.language });
  away.addEventListener('click', () => remove(record));
  item.append(away);
  return item;
}

// Whether the browser means to keep what is here.
async function howLong() {
  if (!list) return;
  const any = (await copies().catch(() => [])).length;
  const lasting = any && (await navigator.storage?.persisted?.().catch(() => false));
  part('lasting').textContent = !any ? '' : lasting ? words.lasting : words.fleeting;
}

// What is saved here, and whether the site has something newer. On the first
// page one line is enough; the page about the copy lists everything.
export async function show(news = '') {
  if (navigator.locks) await alone(tidy).catch(() => {});
  const all = await copies().catch(() => []);
  const own = all.find(({ record }) => record.lang === lang);
  part('pitch').hidden = !!own;
  if (list) {
    list.replaceChildren(...all.map(row));
    list.hidden = !all.length;
    await howLong();
  }
  if (!own) {
    button.textContent = words.save;
    button.hidden = false;
    return say(news, list && !all.length && words.none);
  }
  const here = fill(words.here, { date: day(own.record.built) });
  button.hidden = true;
  say(news, here);
  try {
    const edition = await newest();
    if (edition.edition === own.record.edition) return say(news, here, list && words.newest);
    button.textContent = fill(words.renew, { size: number(edition.megabytes, 1) });
    button.hidden = false;
    // The site can also go back to an earlier edition, or build twice in a day.
    const other = edition.built > own.record.built ? words.newer : words.other;
    return say(news, here, fill(other, { date: day(edition.built) }));
  } catch {
    return say(news, here, list && words.unasked);
  }
}
