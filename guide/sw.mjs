// The saved copy, opened. This is the service worker at /sw.mjs.
//
// It is registered only when a reader presses "Save this book for offline"
// (offline-ui.mjs), and it writes nothing: it only decides where a page comes
// from. A plain script, not a module, so that older phones can run it.
//
//   1. The live page comes first, always. The copy answers only when the site
//      does not, or not within a few seconds, so an old copy never hides a
//      corrected page while there is a connection.
//   2. A live page arrives whole or not at all. Half a list of warnings looks
//      like all of them.
//   3. One page and what it is drawn with come from one edition.
//   4. Whatever is read from the copy says so, with its date; a shelf past its
//      review date says that too, and so does a forecast past its check date.
//      The words themselves are never changed.

const PREFIX = 'mindicraft-offline/'; // mindicraft-offline/{lang}/{edition}/{when}
const RECORD = '/offline/record.json'; // written last: a copy without it is not whole
const MISSING = '/offline/missing/'; // the page for an address that is not in the copy

// How long to wait for the live page when the copy has it too. After one page
// that did not come, the next ones wait less, until one gets through again: in
// a power cut the wifi can look alive for hours with nothing behind it.
const WAIT = 6000;
const WAIT_AGAIN = 2500;
// A page the copy does not have is worth a longer wait.
const WAIT_ELSEWHERE = 20000;
let wait = WAIT;

// The files a page is drawn with. Everything else on the site passes by.
const PARTS =
  /^\/(?:style\.css|offline-ui\.mjs|learning-ui\.mjs|learning-system\.mjs|learning-words\/[a-z]+\.json|api\/tree\.json|api\/search\/[a-z]+\.json)$/;
// The whole book as text is for keeping, not for opening from here.
const DOWNLOAD = /^\/[a-z]+\/mindicraft-[a-z]+\.txt$/;

// Which copy each open window was read from, while this worker is awake.
const readers = new Map();

const kept = (copy, address) => caches.match(address, { cacheName: copy.name });

// Every whole copy, newest edition first. When the browser cannot open its own
// storage there is none, and the site is asked as if this worker were not here.
async function copies() {
  const found = [];
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith(PREFIX)) continue;
      const record = await caches.match(RECORD, { cacheName: name });
      if (record) found.push({ ...(await record.json()), name });
    }
  } catch {
    return [];
  }
  const newest = (a, b) =>
    a.built === b.built ? (a.saved_at < b.saved_at ? 1 : -1) : a.built < b.built ? 1 : -1;
  return found.sort(newest);
}

const languageOf = (address) => address.split('/')[1] || '';

// The copy that answers for an address: the one in its language. A page that is
// in every copy, such as Wildfire help, comes from the newest edition, and among
// equals from the language the reader was just reading.
function copyFor(all, address, from) {
  const own = (code, list) => list.find(({ lang }) => lang === code);
  if (!all.length) return null;
  return (
    own(languageOf(address), all) ||
    own(languageOf(from), all.filter(({ built }) => built === all[0].built)) ||
    all[0]
  );
}

// Where an address stands in the copy, forgiving what the live site forgives: a
// missing last slash, index.html, the cover, and pages that only ask which
// language to use.
async function placeIn(copy, address) {
  const path = address.replace(/\/index\.html$/, '/');
  if (path === '/') return `/${copy.lang}/`;
  for (const place of [path, `${path}/`, `/${copy.lang}${path}`, `/${copy.lang}${path}/`])
    if (await kept(copy, place)) return place;
  return null;
}

// The live page, or null when it does not come. With `whole`, the clock runs
// until the last byte is here.
async function live(request, limit, whole) {
  const stop = new AbortController();
  const timer = limit && setTimeout(() => stop.abort(), limit);
  try {
    const answer = await fetch(request.url, {
      headers: { accept: request.headers.get('accept') || '*/*' },
      // Ask the site itself, not the browser's memory of it.
      cache: 'no-cache',
      redirect: 'manual',
      signal: stop.signal,
    });
    if (whole && answer.ok) await answer.clone().arrayBuffer();
    return answer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// What the copy has to say about a page before the page speaks: whether its
// review has run out by this device's clock, and which edition it is.
function notices(copy, place, today) {
  const shelf = copy.shelves.find(({ at }) => place.startsWith(at));
  const review = !shelf ? '' : today > shelf.due ? shelf.past : today < copy.built ? shelf.unsure : '';
  return { review, edition: copy.marks.edition };
}

// The season's forecast has a last day too, written on its leaf. After it, or
// on a clock that shows a day before the copy was made, the leaf opens with its
// own notice and the pin at the top of the page goes. The page has a script that
// does this on most devices; a forecast must not depend on it.
function withSeason(text, copy, today) {
  const [, last] = text.match(/<section class="season"[^>]* data-check-by="([^"]+)"/) || [];
  if (!last || (today <= last && today >= copy.built)) return text;
  return text
    .replace('<section class="season"', '<section class="season is-stale"')
    .replace('<p class="season-stale" role="note" hidden>', '<p class="season-stale" role="note">')
    .replace('<a class="season-pin"', '<a hidden class="season-pin"');
}

function withNotices(text, type, copy, place, today) {
  const { review, edition } = notices(copy, place, today);
  if (/^text\/plain/.test(type)) return `${review ? `${review}\n` : ''}${edition}\n\n${text}`;
  if (!/^text\/html/.test(type)) return text;
  const lang = ` lang="${escapeHtml(copy.lang)}"`;
  const lines = `
${review ? `<p class="copy-past"${lang} role="note">${escapeHtml(review)}</p>\n` : ''}<p class="copy-line"${lang} role="note">${escapeHtml(
    edition
  )}<span class="copy-doors"> <a href="/${escapeHtml(copy.lang)}/offline/">${escapeHtml(copy.marks.about)}</a> · <a href="?live">${escapeHtml(copy.marks.live)}</a></span></p>`;
  // A function, so that a $ in the words stays a $.
  return withSeason(text, copy, today).replace(/<main id="main">|<body[^>]*>(?![\s\S]*<main id="main">)/, (tag) => tag + lines);
}

async function fromCopy(copy, place, status = 200) {
  const page = await kept(copy, place);
  if (!page) return Response.error();
  const type = page.headers.get('content-type');
  const today = new Date().toISOString().slice(0, 10);
  return new Response(withNotices(await page.text(), type, copy, place, today), {
    status,
    headers: { 'content-type': type },
  });
}

async function page(event, url) {
  const { request } = event;
  const from = request.referrer ? new URL(request.referrer).pathname : '/';
  const copy = copyFor(await copies(), url.pathname, from);
  if (!copy) return fetch(request);
  const place = await placeIn(copy, url.pathname);
  // "Try the live page" adds ?live: then it waits as long as the reader does.
  const patient = url.searchParams.has('live');
  const answer = await live(request, patient ? 0 : place ? wait : WAIT_ELSEWHERE, !!place);
  wait = answer ? WAIT : WAIT_AGAIN;
  // A redirect has status 0 here, and a page the site took away is a true 404.
  // Only an error on the site's own side sends the reader to the copy.
  if (answer && (!place || answer.status < 500)) return answer;
  if (place && place !== url.pathname) return Response.redirect(place, 302);
  if (event.resultingClientId) readers.set(event.resultingClientId, copy.name);
  return fromCopy(copy, place || MISSING, place ? 200 : 404);
}

async function part(event, url) {
  const address = url.pathname + url.search;
  const all = await copies();
  // A page read from a copy is drawn with that copy. An address that names its
  // own contents (?v=…) is the same file wherever it lies.
  const mine = all.find(({ name }) => name === readers.get(event.clientId));
  for (const copy of mine ? [mine] : url.search ? all : []) {
    const file = await kept(copy, address);
    if (file) return file;
  }
  try {
    return await fetch(event.request);
  } catch (error) {
    for (const copy of all) {
      const file = await kept(copy, address);
      if (file) return file;
    }
    throw error;
  }
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (!DOWNLOAD.test(url.pathname)) event.respondWith(page(event, url));
  } else if (PARTS.test(url.pathname)) {
    event.respondWith(part(event, url));
  }
});
