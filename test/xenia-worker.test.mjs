import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PAST_REVIEW } from '../guide/wildfire-frame.mjs';
import worker, {
  FRONTIER_TRAIL_IDS,
  MARGIN_TERMS,
  WILDFIRE_STEPS,
  wildfireNow,
} from '../guide/xenia-worker.js';

const frontierSource = JSON.parse(
  readFileSync(new URL('../guide/frontiers.json', import.meta.url))
);

function missingAssets() {
  return {
    fetch: async () =>
      new Response('<h1>Not found</h1>', {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
  };
}

function marginFixture() {
  const store = new Map();
  const puts = [];
  const deleted = [];
  const MARGINS = {
    async get(key, type) {
      const value = store.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value, options = {}) {
      store.set(key, value);
      puts.push({ key, value, options });
    },
    async delete(key) {
      deleted.push(key);
      store.delete(key);
    },
    async list({ prefix = '', limit = 1000 }) {
      const keys = [...store.keys()]
        .filter((key) => key.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
  return {
    store,
    puts,
    deleted,
    env: {
      MARGINS,
      MARGIN_RATE_KEY: 'test-only-margin-rate-key-32-bytes-long',
      ASSETS: {
        fetch: async (request) => {
          if (new URL(request.url).pathname === '/api/search/en.json') {
            return Response.json([{ slug: 'read-this-guide' }]);
          }
          return new Response('not found', { status: 404 });
        },
      },
    },
  };
}

function marginBody(overrides = {}) {
  return {
    note: 'The second step needs a slower turn.',
    from: 'field reader',
    hands: true,
    lang: 'en',
    terms_version: 'mindicraft.margin-terms/1',
    choices: {
      publish: true,
      retain: true,
      fold: false,
    },
    ...overrides,
  };
}

function postMargin(env, body = marginBody(), headers = {}) {
  return worker.fetch(
    new Request('https://mindicraft.com/margin/read-this-guide', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.9',
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    env,
    {}
  );
}

test('missing API resources return a useful JSON problem for normal fetch clients', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/castle/rooms/not-a-room.json', {
      headers: { accept: '*/*' },
    }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');

  const body = await response.json();
  assert.equal(body.code, 'route_not_found');
  assert.equal(
    body.next_actions[0]?.href,
    'https://mindicraft.com/.well-known/agent.json'
  );
});

test('missing human pages keep their HTML response by default', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/not-a-page', {
      headers: { accept: '*/*' },
    }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type') ?? '', /^text\/html\b/);
  assert.equal(await response.text(), '<h1>Not found</h1>');
});

test('the declared frontier resource negotiates JSON', async () => {
  let assetMethod = '';
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/frontier/index.json', {
      headers: { accept: 'application/json' },
    }),
    {
      ASSETS: {
        fetch: async (request) => {
          assetMethod = request.method;
          return new Response('{"schema_version":"mindicraft.frontiers/1"}', {
            headers: { 'content-type': 'application/json' },
          });
        },
      },
    },
    {}
  );

  assert.equal(assetMethod, 'GET');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal((await response.json()).schema_version, 'mindicraft.frontiers/1');
});

test('the patterns doorway keeps one human view and one derived data view', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push(new URL(request.url).pathname);
      if (request.url.endsWith('/api/patterns.json')) {
        return Response.json({
          schema_version: 'mindicraft.patterns/1',
          boundaries: { automatic_action: 'never', scores_beings: false },
        });
      }
      return new Response('<h1>How the pieces connect</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };
  const url = 'https://mindicraft.com/patterns/';

  const html = await worker.fetch(new Request(url), { ASSETS: assets }, {});
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type') ?? '', /^text\/html\b/u);
  assert.equal(html.headers.get('vary'), 'Accept');

  const data = await worker.fetch(
    new Request(url, { headers: { accept: 'application/json' } }),
    { ASSETS: assets },
    {}
  );
  assert.equal(data.status, 200);
  assert.match(data.headers.get('content-type') ?? '', /^application\/json\b/u);
  assert.equal(data.headers.get('vary'), 'Accept');
  assert.equal(data.headers.get('access-control-allow-origin'), '*');
  assert.equal((await data.json()).schema_version, 'mindicraft.patterns/1');
  assert.deepEqual(seen, ['/patterns/', '/api/patterns.json']);
});

test('the direct patterns API refuses an HTML shape without touching assets', async () => {
  let touched = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/patterns.json', {
      headers: { accept: 'text/html' },
    }),
    {
      ASSETS: {
        fetch: async () => {
          touched = true;
          return new Response('{}');
        },
      },
    },
    {}
  );

  assert.equal(response.status, 406);
  assert.equal(touched, false);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/u);
  assert.equal((await response.json()).code, 'not_acceptable');
});

test('the cognition doorway keeps one human map and one reviewed data view', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push(new URL(request.url).pathname);
      if (request.url.endsWith('/api/cognition/index.json')) {
        return Response.json({
          schema_version: 'mindicraft.cognition/1',
          boundaries: { aggregate_score: 'never', scores_beings: false },
        });
      }
      return new Response('<h1>AI cognition map</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };
  const url = 'https://mindicraft.com/cognition/';

  const html = await worker.fetch(new Request(url), { ASSETS: assets }, {});
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type') ?? '', /^text\/html\b/u);
  assert.equal(html.headers.get('vary'), 'Accept');

  const data = await worker.fetch(
    new Request(url, { headers: { accept: 'application/json' } }),
    { ASSETS: assets },
    {}
  );
  assert.equal(data.status, 200);
  assert.match(data.headers.get('content-type') ?? '', /^application\/json\b/u);
  assert.equal(data.headers.get('vary'), 'Accept');
  assert.equal(data.headers.get('access-control-allow-origin'), '*');
  assert.equal((await data.json()).schema_version, 'mindicraft.cognition/1');
  assert.deepEqual(seen, ['/cognition/', '/api/cognition/index.json']);
});

test('the direct cognition API refuses an HTML shape without touching assets', async () => {
  let touched = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/cognition/index.json', {
      headers: { accept: 'text/html' },
    }),
    {
      ASSETS: {
        fetch: async () => {
          touched = true;
          return new Response('{}');
        },
      },
    },
    {}
  );

  assert.equal(response.status, 406);
  assert.equal(touched, false);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/u);
  assert.equal((await response.json()).code, 'not_acceptable');
});

test('the local learning System keeps one human door and one rules representation', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push(new URL(request.url).pathname);
      if (request.url.endsWith('/api/learning-system.json')) {
        return Response.json({
          schema_version: 'mindicraft.learning-system/1',
          boundaries: { no_leaderboard: true },
        });
      }
      return new Response('<h1>The Mindicraft System</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };
  const url = 'https://mindicraft.com/yue/system/';

  const html = await worker.fetch(new Request(url), { ASSETS: assets }, {});
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type') ?? '', /^text\/html\b/u);
  assert.equal(html.headers.get('vary'), 'Accept');

  const json = await worker.fetch(
    new Request(url, { headers: { accept: 'application/json' } }),
    { ASSETS: assets },
    {}
  );
  assert.equal(json.status, 200);
  assert.match(json.headers.get('content-type') ?? '', /^application\/json\b/u);
  assert.equal(json.headers.get('access-control-allow-origin'), '*');
  assert.equal((await json.json()).schema_version, 'mindicraft.learning-system/1');

  const unsupported = await worker.fetch(
    new Request(url, { headers: { accept: 'image/png' } }),
    { ASSETS: assets },
    {}
  );
  assert.equal(unsupported.status, 406);
  assert.equal((await unsupported.json()).code, 'not_acceptable');

  const write = await worker.fetch(
    new Request(url, { method: 'POST', body: '{}' }),
    { ASSETS: assets },
    {}
  );
  assert.equal(write.status, 405);
  assert.equal(write.headers.get('allow'), 'GET, HEAD, OPTIONS');
  assert.equal((await write.json()).code, 'method_not_allowed');
  assert.deepEqual(seen, ['/yue/system/', '/api/learning-system.json']);
});

test('the remedies doorway serves HTML by default and its compact JSON when asked', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push(request.url);
      if (request.url.endsWith('/api/remedies/index.json')) {
        return Response.json({
          schema_version: 'mindicraft.remedies-index/1',
          count: 12,
        });
      }
      return new Response('<h1>Roots to remedies</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };

  const html = await worker.fetch(
    new Request('https://mindicraft.com/remedies/'),
    { ASSETS: assets },
    {}
  );
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type') ?? '', /^text\/html\b/u);
  assert.equal(html.headers.get('vary'), 'Accept');
  assert.match(await html.text(), /Roots to remedies/u);

  const json = await worker.fetch(
    new Request('https://mindicraft.com/remedies/', {
      headers: { accept: 'application/json' },
    }),
    { ASSETS: assets },
    {}
  );
  assert.equal(json.status, 200);
  assert.match(json.headers.get('content-type') ?? '', /^application\/json\b/u);
  assert.equal(json.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await json.json(), {
    schema_version: 'mindicraft.remedies-index/1',
    count: 12,
  });
  assert.deepEqual(seen, [
    'https://mindicraft.com/remedies/',
    'https://mindicraft.com/api/remedies/index.json',
  ]);
});

// ---------- wildfire help, on the day it is read ----------
// A small edition behind the worker, kept as the host keeps files: with an ETag,
// and a 304 for whoever already has it.
const LAST_DAY = '2027-01-27';
const ELSEWHERE = 'Elsewhere: your local emergency number';
const PAST = PAST_REVIEW.replace('{date}', '27 January 2027');
const wildfireData = {
  schema_version: 'mindicraft.wildfire-api/1',
  review: { reviewed_at: '2026-12-28', next_review_due: LAST_DAY, past: { en: PAST } },
  edition: { paths: [{ id: 'leave-now' }, { id: 'return-home' }], page_words: { top_box: { call_elsewhere: ELSEWHERE } } },
};
const wildfireFiles = {
  '/api/wildfire/index.json': JSON.stringify(wildfireData),
  '/wildfire/': `<main id="main"><section class="wildfire-now"><h1>Leave now.</h1><p>Take shelter</p><li>${ELSEWHERE}</li></section>\n\n${WILDFIRE_STEPS}<li>Use the route officials name.</li></section></main>`,
  '/wildfire/leave-now.txt': `LEAVE NOW\n\n1. Leave.\n\nNew Zealand: 111\n${ELSEWHERE}\n\n2. Use the route officials name.\n`,
  '/wildfire/quick.txt': `WILDFIRE HELP\n\n1. Leave.\n\n${ELSEWHERE}\n\nThe steps are below.\n`,
};
const wildfirePages = Object.keys(wildfireFiles).slice(1);
const wildfireHost = (files = wildfireFiles, seen = []) => ({
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    seen.push(pathname);
    if (!(pathname in files)) return new Response('gone', { status: 404 });
    const headers = { etag: '"built"', 'cache-control': 'public, max-age=0, must-revalidate', 'last-modified': 'Mon, 28 Dec 2026 00:00:00 GMT' };
    if (request.headers.get('if-none-match') === '"built"') return new Response(null, { status: 304, headers });
    return new Response(files[pathname], { headers });
  },
});
const askWildfire = (path, ASSETS = wildfireHost(), headers = {}, method = 'GET') =>
  worker.fetch(new Request(`https://mindicraft.com${path}`, { method, headers }), { ASSETS }, {});
const onDay = (t, day) => t.mock.timers.enable({ apis: ['Date'], now: Date.parse(day) });
const HAS_IT = { 'if-none-match': '"built"', range: 'bytes=0-9' };

test('until its last day wildfire help goes out byte for byte as it was built', async (t) => {
  onDay(t, `${LAST_DAY}T23:59:59Z`);
  for (const path of wildfirePages) {
    const page = await askWildfire(path);
    assert.equal(await page.text(), wildfireFiles[path], path);
    assert.deepEqual([page.headers.get('etag'), page.headers.get('cache-control')], ['"built"', 'no-cache'], `${path}: asked for again each time`);
    assert.equal((await askWildfire(path, undefined, HAS_IT)).status, 304, path);
  }
  const page = await askWildfire('/wildfire/');
  assert.match(page.headers.get('content-type'), /^text\/html\b/u);
  assert.equal(page.headers.get('vary'), 'Accept');
});

test('from the day after, wildfire help says that its review ran out: after the numbers to call, before the steps', async (t) => {
  onDay(t, '2027-01-28T00:00:00Z');
  for (const path of wildfirePages) {
    // A browser that kept yesterday's page is not told to go on using it.
    const answer = await askWildfire(path, undefined, HAS_IT);
    const text = await answer.text();
    assert.equal(answer.status, 200, path);
    const notice = path === '/wildfire/' ? `<p class="wildfire-past" role="note">${PAST}</p>\n\n` : `${PAST}\n\n`;
    assert.equal(text.split(PAST).length, 2, `${path}: once`);
    assert.equal(text.replace(notice, ''), wildfireFiles[path], `${path}: nothing else changed`);
    assert.ok(text.indexOf(ELSEWHERE) < text.indexOf(PAST), `${path}: leave, take shelter and the numbers come first`);
    assert.ok(text.indexOf(PAST) < text.search(/Use the route|The steps are below/u), `${path}: "the steps below" are below it`);
    for (const name of ['etag', 'last-modified', 'content-length']) assert.equal(answer.headers.get(name), null, `${path}: ${name} was the old page's`);
    assert.equal(answer.headers.get('cache-control'), 'no-cache', path);
    const head = await askWildfire(path, undefined, {}, 'HEAD');
    assert.deepEqual([head.status, await head.text(), head.headers.get('etag')], [200, '', null], path);
  }
});

test('the words after the review date are these and no others', () => {
  // Nobody signs them, so a change has to be made here too. They may say that the
  // review ran out and that the steps still hold in danger. They give no number, and
  // nothing in them may make someone wait.
  assert.equal(
    PAST_REVIEW,
    'The review of this page ran out on {date}. In danger, still act on local orders and on the steps below. For the rest, go by the official sites it links to.'
  );
});

test('the wildfire data says on each read whether its review has run out, and keeps every word', async (t) => {
  assert.equal(wildfireNow(wildfireData, LAST_DAY).review.state, 'current');
  onDay(t, '2027-03-01T08:00:00Z');
  for (const path of ['/api/wildfire/index.json', '/wildfire/']) {
    const answer = await askWildfire(path, undefined, { accept: 'application/json', ...HAS_IT });
    assert.deepEqual(
      [answer.status, ...['content-type', 'etag', 'cache-control', 'vary', 'access-control-allow-origin'].map((name) => answer.headers.get(name))],
      [200, 'application/json; charset=utf-8', null, 'no-cache', 'Accept', '*'],
      path
    );
    const { review, ...rest } = await answer.json();
    assert.deepEqual([review.state, review.read_on], ['past_review', '2027-03-01'], path);
    assert.match(review.means, /ran out on 2027-01-27\. If you repeat it, say so\. In danger, local orders and its leave-now steps still hold\./u);
    assert.deepEqual({ ...rest, review: wildfireData.review }, wildfireData, path);
    const head = await askWildfire(path, undefined, { accept: 'application/json' }, 'HEAD');
    assert.deepEqual([head.status, await head.text(), head.headers.get('content-type')], [200, '', 'application/json; charset=utf-8'], path);
  }
});

test('without a date that can be read, wildfire help goes out as it is', async (t) => {
  onDay(t, '2027-01-28T08:00:00Z');
  const data = '/api/wildfire/index.json';
  for (const broken of ['{"cut off', '{}', JSON.stringify({ review: { next_review_due: LAST_DAY, past: {} } })]) {
    const files = wildfireHost({ ...wildfireFiles, [data]: broken });
    for (const path of wildfirePages) assert.equal(await (await askWildfire(path, files)).text(), wildfireFiles[path], `${path}: ${broken}`);
  }
  for (const broken of ['{"cut off', '{}']) {
    const answer = await askWildfire(data, wildfireHost({ ...wildfireFiles, [data]: broken }));
    const { code, detail } = await answer.json();
    assert.deepEqual([answer.status, code], [503, 'wildfire_unreadable'], broken);
    assert.match(detail, /follow local orders/u);
  }
  // A text that has lost its place for the notice still opens with it.
  const elsewhere = await askWildfire('/wildfire/quick.txt', wildfireHost({ ...wildfireFiles, '/wildfire/quick.txt': 'Leave.' }));
  assert.equal(await elsewhere.text(), `${PAST}\n\nLeave.`);
  // A read that failed is tried again, and one that worked is not repeated.
  let ok = false;
  const seen = [];
  const files = wildfireHost(wildfireFiles, seen);
  const shaky = { fetch: async (request) => (!ok && request.url.endsWith(data) ? new Response('{}', { status: 500 }) : files.fetch(request)) };
  assert.equal(await (await askWildfire('/wildfire/', shaky)).text(), wildfireFiles['/wildfire/']);
  ok = true;
  for (const path of [...wildfirePages, ...wildfirePages]) assert.ok((await (await askWildfire(path, shaky)).text()).includes(PAST), path);
  assert.equal(seen.filter((path) => path === data).length, 1);
});

test('a saved copy that asks whether the words have changed is not told that they have because a date has passed', async (t) => {
  onDay(t, '2027-01-28T08:00:00Z');
  // The request that askAgain in sw.mjs makes, as a browser sends it.
  assert.match(readFileSync(new URL('../guide/sw.mjs', import.meta.url), 'utf8'), /page\.fetch\(place, \{ headers: \{ accept: 'text\/html' \}/u);
  const asking = { accept: 'text/html', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors', 'sec-fetch-site': 'same-origin' };
  assert.equal(await (await askWildfire('/wildfire/', undefined, asking)).text(), wildfireFiles['/wildfire/'], 'the words as built, to compare with the words as saved');
  // Everyone who reads the answer gets the notice: a reader, one whose saved copy
  // asks for the live page first, a program, and a page on another site.
  const reader = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  for (const headers of [
    { accept: reader, 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
    { ...asking, accept: reader },
    { accept: 'text/html' },
    {},
    { ...asking, 'sec-fetch-site': 'cross-site' },
  ]) assert.ok((await (await askWildfire('/wildfire/', undefined, headers)).text()).includes(PAST), JSON.stringify(headers));
});

test('wildfire help is never refused over an Accept header', async (t) => {
  onDay(t, `${LAST_DAY}T08:00:00Z`);
  for (const accept of ['image/png', 'text/plain', 'nonsense', '*/*']) {
    const page = await askWildfire('/wildfire/', undefined, { accept });
    assert.deepEqual([page.status, page.headers.get('content-type')], [200, 'text/html; charset=utf-8'], accept);
    assert.equal(await page.text(), wildfireFiles['/wildfire/'], accept);
  }
});

test('the power-cut page answers with the page, with its data when asked, and with 404 while it is not signed', async () => {
  const env = (signed) => ({
    ASSETS: {
      async fetch(request) {
        const { pathname } = new URL(request.url);
        if (!signed) return new Response('not found', { status: 404 });
        if (pathname === '/api/power-cut/index.json') return Response.json({ schema_version: 'mindicraft.power-cut-api/1', review: { next_review_due: '2999-01-01', past: {} } });
        return new Response('<h1>屋企停電點算好</h1>', { headers: { 'content-type': 'text/html' } });
      },
    },
  });
  const ask = (accept, signed = true) =>
    worker.fetch(new Request('https://mindicraft.com/yue/power-cut/', accept ? { headers: { Accept: accept } } : {}), env(signed));
  assert.match(await (await ask()).text(), /屋企停電/u);
  assert.match(await (await ask('text/html,application/xhtml+xml')).text(), /屋企停電/u);
  const data = await ask('application/json');
  assert.match(data.headers.get('content-type'), /^application\/json/u);
  assert.equal((await data.json()).schema_version, 'mindicraft.power-cut-api/1');
  for (const accept of [undefined, 'application/json']) assert.equal((await ask(accept, false)).status, 404);
});

test('the wildfire JSON endpoint returns a typed 406 without touching assets', async () => {
  let assetCalled = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/wildfire/index.json', {
      headers: { accept: 'text/html' },
    }),
    {
      ASSETS: {
        fetch: async () => {
          assetCalled = true;
          return new Response();
        },
      },
    },
    {}
  );

  assert.equal(assetCalled, false);
  assert.equal(response.status, 406);
  assert.match(
    response.headers.get('content-type') ?? '',
    /^application\/problem\+json\b/u
  );
  assert.equal((await response.json()).code, 'not_acceptable');
});

test('the wildfire doorway refuses writes before touching static assets', async () => {
  let assetCalled = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/wildfire/', {
      method: 'POST',
    }),
    {
      ASSETS: {
        fetch: async () => {
          assetCalled = true;
          return new Response();
        },
      },
    },
    {}
  );

  assert.equal(assetCalled, false);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD, OPTIONS');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal((await response.json()).code, 'method_not_allowed');
});

test('the wildfire doorway advertises only read-only CORS methods', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/wildfire/', {
      method: 'OPTIONS',
    }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(response.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
  assert.equal(await response.text(), '');
});

test('the healing-arts doorway negotiates its history JSON, not a remedy card', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push(new URL(request.url).pathname);
      if (request.url.endsWith('/api/remedies/healing-arts/index.json')) {
        return Response.json({
          schema_version: 'mindicraft.healing-arts/1',
          count: 10,
        });
      }
      return new Response('<h1>Healing arts across cultures</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };

  const html = await worker.fetch(
    new Request('https://mindicraft.com/remedies/healing-arts/'),
    { ASSETS: assets },
    {}
  );
  assert.equal(html.status, 200);
  assert.match(await html.text(), /Healing arts across cultures/u);

  const json = await worker.fetch(
    new Request('https://mindicraft.com/remedies/healing-arts/', {
      headers: { accept: 'application/json' },
    }),
    { ASSETS: assets },
    {}
  );
  assert.equal(json.status, 200);
  assert.equal((await json.json()).schema_version, 'mindicraft.healing-arts/1');
  assert.deepEqual(seen, [
    '/remedies/healing-arts/',
    '/api/remedies/healing-arts/index.json',
  ]);
});

test('one remedy address negotiates only its same-slug detail JSON', async () => {
  let seenRequest;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/remedies/aspirin-willow/', {
      headers: { accept: 'application/json' },
    }),
    {
      ASSETS: {
        fetch: async (request) => {
          seenRequest = request;
          return Response.json({
            schema_version: 'mindicraft.remedy/1',
            card: { id: 'aspirin-willow' },
          });
        },
      },
    },
    {}
  );

  assert.equal(
    seenRequest.url,
    'https://mindicraft.com/api/remedies/aspirin-willow.json'
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('vary'), 'Accept');
  assert.deepEqual(await response.json(), {
    schema_version: 'mindicraft.remedy/1',
    card: { id: 'aspirin-willow' },
  });
});

test('missing and write-shaped remedy requests fail without becoming advice routes', async () => {
  let assetCalls = 0;
  const env = {
    ASSETS: {
      fetch: async () => {
        assetCalls++;
        return new Response('missing', { status: 404 });
      },
    },
  };

  const missing = await worker.fetch(
    new Request('https://mindicraft.com/remedies/not-a-card/', {
      headers: { accept: 'application/json' },
    }),
    env,
    {}
  );
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'route_not_found');

  const write = await worker.fetch(
    new Request('https://mindicraft.com/remedies/aspirin-willow/', {
      method: 'POST',
    }),
    env,
    {}
  );
  assert.equal(write.status, 405);
  assert.equal(write.headers.get('allow'), 'GET, HEAD, OPTIONS');
  assert.equal((await write.json()).code, 'method_not_allowed');
  assert.equal(assetCalls, 1);
});

test('worker trail routes exactly match the reviewed source ids', () => {
  assert.deepEqual(
    [...FRONTIER_TRAIL_IDS].sort(),
    frontierSource.trails.map((trail) => trail.id).sort()
  );
  assert.equal(FRONTIER_TRAIL_IDS.has('default'), false);
});

test('one named trail address serves HTML by default and JSON when asked', async () => {
  const seen = [];
  const assets = {
    fetch: async (request) => {
      seen.push({
        url: request.url,
        accept: request.headers.get('accept'),
      });
      if (request.url.endsWith('/api/frontier/trails/unseen-universe.json')) {
        return new Response(
          '{"schema_version":"mindicraft.frontier/1","counts":{"cards":3}}',
          { headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('<h1>The unseen universe</h1>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  };
  const url = 'https://mindicraft.com/frontier/unseen-universe/';

  const html = await worker.fetch(new Request(url), { ASSETS: assets }, {});
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type') ?? '', /^text\/html\b/);
  assert.equal(html.headers.get('vary'), 'Accept');
  assert.match(await html.text(), /The unseen universe/);

  const json = await worker.fetch(
    new Request(url, {
      headers: {
        accept: 'application/json',
        'if-none-match': '"unseen"',
      },
    }),
    { ASSETS: assets },
    {}
  );
  assert.equal(json.status, 200);
  assert.match(json.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.equal(json.headers.get('vary'), 'Accept');
  assert.equal(json.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await json.json(), {
    schema_version: 'mindicraft.frontier/1',
    counts: { cards: 3 },
  });

  assert.deepEqual(seen, [
    {
      url,
      accept: null,
    },
    {
      url: 'https://mindicraft.com/api/frontier/trails/unseen-universe.json',
      accept: 'application/json',
    },
  ]);
});

test('named trail negotiation preserves validators and 304 responses', async () => {
  let validator = '';
  const response = await worker.fetch(
    new Request('https://mindicraft.com/frontier/unseen-universe/', {
      headers: {
        accept: 'application/json',
        'if-none-match': '"unseen"',
      },
    }),
    {
      ASSETS: {
        fetch: async (request) => {
          validator = request.headers.get('if-none-match') ?? '';
          return new Response(null, {
            status: 304,
            headers: { etag: '"unseen"' },
          });
        },
      },
    },
    {}
  );

  assert.equal(validator, '"unseen"');
  assert.equal(response.status, 304);
  assert.equal(response.headers.get('etag'), '"unseen"');
  assert.equal(response.headers.get('vary'), 'Accept');
  assert.equal(await response.text(), '');
});

test('unknown and unsupported named trail requests fail as typed data', async () => {
  let assetCalls = 0;
  const env = {
    ASSETS: {
      fetch: async () => {
        assetCalls++;
        return new Response('<h1>Not found</h1>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        });
      },
    },
  };
  const unknown = await worker.fetch(
    new Request('https://mindicraft.com/frontier/not-a-trail/', {
      headers: { accept: 'application/json' },
    }),
    env,
    {}
  );
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).code, 'route_not_found');

  const unsupported = await worker.fetch(
    new Request('https://mindicraft.com/frontier/unseen-universe/', {
      headers: { accept: 'image/png' },
    }),
    env,
    {}
  );
  assert.equal(unsupported.status, 406);
  assert.equal((await unsupported.json()).code, 'not_acceptable');
  assert.equal(assetCalls, 1);
});

test('declared HEAD resources preserve headers and return no body', async () => {
  let assetMethod = '';
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/frontier/index.json', {
      method: 'HEAD',
      headers: { accept: 'application/json' },
    }),
    {
      ASSETS: {
        fetch: async (request) => {
          assetMethod = request.method;
          return new Response('this body must not escape', {
            headers: { 'content-type': 'application/json', etag: '"frontier"' },
          });
        },
      },
    },
    {}
  );

  assert.equal(assetMethod, 'HEAD');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.equal(response.headers.get('etag'), '"frontier"');
  assert.equal(await response.text(), '');
});

test('named trail HEAD requests negotiate the JSON file without a body', async () => {
  let assetRequest;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/frontier/unseen-universe/', {
      method: 'HEAD',
      headers: { accept: 'application/json' },
    }),
    {
      ASSETS: {
        fetch: async (request) => {
          assetRequest = request;
          return new Response(null, {
            headers: {
              'content-type': 'application/json',
              etag: '"unseen"',
            },
          });
        },
      },
    },
    {}
  );

  assert.equal(assetRequest.method, 'HEAD');
  assert.equal(
    assetRequest.url,
    'https://mindicraft.com/api/frontier/trails/unseen-universe.json'
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.equal(response.headers.get('etag'), '"unseen"');
  assert.equal(await response.text(), '');
});

test('margin HEAD responses preserve their JSON headers and return no body', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/margin/read-this-guide', {
      method: 'HEAD',
      headers: { accept: 'application/json' },
    }),
    {
      MARGINS: {
        list: async () => ({
          keys: [{ name: 'margin:read-this-guide:one' }],
          list_complete: true,
        }),
        get: async () => ({
          note: 'A useful note that HEAD must not send.',
        }),
      },
      ASSETS: missingAssets(),
    },
    {}
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.equal(await response.text(), '');
});

test('margin terms remain readable while the store is resting', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/margin', {
      headers: { accept: 'application/json' },
    }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.available, false);
  assert.equal(body.terms.schema_version, 'mindicraft.margin-terms/1');
  assert.equal(
    body.terms.submission.terms_version_required,
    'mindicraft.margin-terms/1'
  );
  assert.equal(body.terms.choices.publish.required, true);
  assert.equal(body.terms.choices.retain.required, true);
  assert.equal(
    body.terms.choices.fold.required,
    'explicit-true-or-false'
  );
  assert.equal(
    body.terms.rate_limit.application_stores_raw_ip,
    false
  );
  assert.deepEqual(body.terms, MARGIN_TERMS);
});

test('margin refuses missing choices and unknown fields before any write', async () => {
  const fixture = marginFixture();
  const missing = marginBody();
  delete missing.choices;
  const missingResponse = await postMargin(fixture.env, missing);
  assert.equal(missingResponse.status, 400);
  assert.equal(
    (await missingResponse.json()).code,
    'margin_fields_invalid'
  );

  const noRetention = marginBody({
    choices: { publish: true, retain: false, fold: false },
  });
  const choiceResponse = await postMargin(fixture.env, noRetention);
  assert.equal(choiceResponse.status, 428);
  assert.equal(
    (await choiceResponse.json()).code,
    'margin_choices_required'
  );

  const extra = marginBody({ wake_agent: true });
  const extraResponse = await postMargin(fixture.env, extra);
  assert.equal(extraResponse.status, 400);
  assert.equal(
    (await extraResponse.json()).code,
    'margin_fields_invalid'
  );
  assert.equal(fixture.puts.length, 0);
  assert.equal(fixture.store.size, 0);
});

test('margin binds every submission to the terms the caller chose', async () => {
  const fixture = marginFixture();
  const response = await postMargin(
    fixture.env,
    marginBody({ terms_version: 'mindicraft.margin-terms/0' })
  );

  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, 'margin_terms_changed');
  assert.match(body.detail, /mindicraft\.margin-terms\/1/);
  assert.equal(fixture.puts.length, 0);
});

test('margin publication stores no raw IP and returns a private removal receipt', async () => {
  const fixture = marginFixture();
  const response = await postMargin(fixture.env);

  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.received.choices.publish, true);
  assert.equal(body.received.choices.retain, true);
  assert.equal(body.received.choices.fold, false);
  assert.equal(
    Object.hasOwn(body.received, 'removal_token_sha256'),
    false
  );
  assert.match(
    body.removal.href,
    /^https:\/\/mindicraft\.com\/margin\/read-this-guide\/[0-9a-f-]{36}$/
  );
  assert.match(
    body.removal.authorization,
    /^Bearer [0-9a-f-]{36}\.[0-9a-f-]{36}$/
  );

  const ratePut = fixture.puts.find(({ key }) => key.startsWith('rl:'));
  const notePut = fixture.puts.find(({ key }) =>
    key.startsWith('margin:read-this-guide:')
  );
  assert.ok(ratePut);
  assert.ok(notePut);
  assert.match(ratePut.key, /^rl:\d{4}-\d{2}-\d{2}:[0-9a-f]{64}$/);
  assert.equal(ratePut.key.includes('203.0.113.9'), false);
  assert.equal(ratePut.options.expirationTtl, 90_000);
  assert.equal(notePut.options.expirationTtl, undefined);
  assert.equal(
    fixture.puts.map(({ key, value }) => `${key}\n${value}`)
      .join('\n')
      .includes('203.0.113.9'),
    false
  );

  const stored = JSON.parse(notePut.value);
  assert.equal(stored.schema_version, 'mindicraft.margin-note/1');
  assert.match(stored.removal_token_sha256, /^[0-9a-f]{64}$/);
  assert.equal(
    JSON.stringify(body).includes(stored.removal_token_sha256),
    false
  );
});

test('margin writes rest when their keyed connection boundary is absent', async () => {
  const noIp = marginFixture();
  const noIpResponse = await postMargin(
    noIp.env,
    marginBody(),
    { 'cf-connecting-ip': '' }
  );
  assert.equal(noIpResponse.status, 503);
  assert.equal(
    (await noIpResponse.json()).code,
    'margin_connection_boundary_unavailable'
  );
  assert.equal(noIp.puts.length, 0);

  const noKey = marginFixture();
  delete noKey.env.MARGIN_RATE_KEY;
  const noKeyResponse = await postMargin(noKey.env);
  assert.equal(noKeyResponse.status, 503);
  assert.equal(
    (await noKeyResponse.json()).code,
    'margin_rate_key_unavailable'
  );
  assert.equal(noKey.puts.length, 0);
});

test('a failed rate write cannot leave a public note without its token', async () => {
  const fixture = marginFixture();
  fixture.env.MARGINS.put = async (key) => {
    if (key.startsWith('rl:')) throw new Error('simulated KV failure');
    throw new Error('the note write must not be attempted');
  };

  const response = await postMargin(fixture.env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'margin_unavailable');
  assert.equal(
    [...fixture.store.keys()].some((key) => key.startsWith('margin:')),
    false
  );
});

test('public margin reads never expose the private removal hash', async () => {
  const fixture = marginFixture();
  const posted = await postMargin(fixture.env);
  assert.equal(posted.status, 201);

  const response = await worker.fetch(
    new Request('https://mindicraft.com/margin/read-this-guide'),
    fixture.env,
    {}
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.returned, 1);
  assert.equal(body.notes[0].note, marginBody().note);
  assert.deepEqual(body.notes[0].choices, {
    publish: true,
    retain: true,
    fold: false,
  });
  assert.equal(
    JSON.stringify(body).includes('removal_token_sha256'),
    false
  );
  assert.equal(body.terms.schema_version, 'mindicraft.margin-terms/1');
});

test('a removal token withdraws one note and leaves only a bounded receipt', async () => {
  const fixture = marginFixture();
  const posted = await postMargin(fixture.env);
  const publication = await posted.json();
  const noteKey = [...fixture.store.keys()].find((key) =>
    key.startsWith('margin:read-this-guide:')
  );
  assert.ok(noteKey);

  const wrongToken =
    `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const wrong = await worker.fetch(
    new Request(publication.removal.href, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${wrongToken}` },
    }),
    fixture.env,
    {}
  );
  assert.equal(wrong.status, 403);
  assert.equal(wrong.headers.get('cache-control'), 'no-store');
  assert.equal(fixture.store.has(noteKey), true);

  const removed = await worker.fetch(
    new Request(publication.removal.href, {
      method: 'DELETE',
      headers: {
        authorization:
          publication.removal.authorization.replace(/^Bearer/, 'bearer'),
      },
    }),
    fixture.env,
    {}
  );
  assert.equal(removed.status, 200);
  assert.equal(removed.headers.get('cache-control'), 'no-store');
  const removal = await removed.json();
  assert.equal(removal.state, 'propagating');
  assert.equal(removal.removal_requested, true);
  assert.equal(fixture.store.has(noteKey), false);

  const withdrawalPut = fixture.puts.find(({ key }) =>
    key.startsWith('withdrawn:')
  );
  assert.ok(withdrawalPut);
  assert.equal(withdrawalPut.options.expirationTtl, 2_592_000);
  const withdrawal = JSON.parse(withdrawalPut.value);
  assert.equal(
    withdrawal.schema_version,
    'mindicraft.margin-withdrawal/1'
  );
  assert.equal(withdrawal.fold_was_allowed, false);
  assert.match(withdrawal.note_sha256, /^[0-9a-f]{64}$/);
  assert.equal(Object.hasOwn(withdrawal, 'note'), false);
  assert.equal(Object.hasOwn(withdrawal, 'from'), false);
  assert.equal(Object.hasOwn(withdrawal, 'removal_token_sha256'), false);

  const repeated = await worker.fetch(
    new Request(publication.removal.href, {
      method: 'DELETE',
      headers: { authorization: publication.removal.authorization },
    }),
    fixture.env,
    {}
  );
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).state, 'propagating');
});

test('the margin advertises its token-bound write and removal methods', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/margin', { method: 'OPTIONS' }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get('access-control-allow-methods'),
    'GET, HEAD, POST, DELETE, OPTIONS'
  );
  assert.equal(
    response.headers.get('access-control-allow-headers'),
    'authorization, content-type'
  );
});

test('the frontier resource returns a typed 406 for an unsupported shape', async () => {
  let assetCalled = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/api/frontier/index.json', {
      headers: { accept: 'text/html' },
    }),
    {
      ASSETS: {
        fetch: async () => {
          assetCalled = true;
          return new Response();
        },
      },
    },
    {}
  );

  assert.equal(assetCalled, false);
  assert.equal(response.status, 406);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
  assert.equal((await response.json()).code, 'not_acceptable');
});

test('a named frontier address advertises read-only CORS methods', async () => {
  const response = await worker.fetch(
    new Request('https://mindicraft.com/frontier/unseen-universe/', {
      method: 'OPTIONS',
    }),
    { ASSETS: missingAssets() },
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(response.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
  assert.equal(await response.text(), '');
});

test('a named frontier address refuses writes before touching static assets', async () => {
  let assetCalled = false;
  const response = await worker.fetch(
    new Request('https://mindicraft.com/frontier/unseen-universe/', {
      method: 'POST',
    }),
    {
      ASSETS: {
        fetch: async () => {
          assetCalled = true;
          return new Response();
        },
      },
    },
    {}
  );

  assert.equal(assetCalled, false);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD, OPTIONS');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal((await response.json()).code, 'method_not_allowed');
});

test('GET /margin conforms to XENIA Surface 0.1 schema_version and Accept negotiation', async () => {
  const kvEnv = {
    MARGINS: {
      list: async () => ({
        keys: [{ name: 'margin:read-this-guide:one' }],
        list_complete: true,
      }),
    },
    ASSETS: missingAssets(),
  };

  for (const env of [kvEnv, { ASSETS: missingAssets() }]) {
    for (const accept of [
      'application/json',
      'text/html;q=0, application/json;q=1',
      'application/*;q=1, text/html;q=0.2',
      '*/*',
    ]) {
      const ok = await worker.fetch(
        new Request('https://mindicraft.com/margin', { headers: { accept } }),
        env,
        {}
      );
      assert.equal(ok.status, 200, `accept=${accept}`);
      assert.match(ok.headers.get('content-type') ?? '', /^application\/json\b/);
      assert.match(ok.headers.get('vary') ?? '', /\bAccept\b/);
      const body = await ok.json();
      assert.equal(body.schema_version, 'mindicraft.margin-index/1');
    }

    for (const accept of [
      'text/html',
      'application/json;q=0, */*;q=1',
      'application/x-xenia-unsupported',
    ]) {
      const refused = await worker.fetch(
        new Request('https://mindicraft.com/margin', { headers: { accept } }),
        env,
        {}
      );
      assert.equal(refused.status, 406, `accept=${accept}`);
      assert.match(refused.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
      assert.match(refused.headers.get('vary') ?? '', /\bAccept\b/);
      const body = await refused.json();
      assert.equal(body.schema_version, 'xenia.surface.problem/0.1');
      assert.equal(body.code, 'not_acceptable');
      assert.equal(body.next_actions[0].href, 'https://mindicraft.com/margin');
      assert.equal(body.next_actions[0].method, 'GET');
      assert.equal(body.next_actions[0].accept, 'application/json');
    }
  }
});

test('a guide that does not exist is not answered as a guide without notes', async () => {
  const { env, store } = marginFixture();
  const look = (slug, over = {}) => worker.fetch(new Request(`https://mindicraft.com/margin/${slug}`), { ...env, ...over }, {});
  const wrong = await look('make-soup');
  assert.equal(wrong.status, 404);
  const problem = await wrong.json();
  assert.equal(problem.code, 'unknown_guide');
  assert.equal(problem.next_actions[0].href, 'https://mindicraft.com/api/tree.json');
  const real = await (await look('read-this-guide')).json();
  assert.deepEqual([real.returned, real.complete], [0, true], 'a real one with no notes says so');
  // A guide that has left the book keeps the notes it was given.
  store.set('margin:old-guide:1', JSON.stringify({ note: 'still here' }));
  assert.equal((await (await look('old-guide')).json()).returned, 1);
});

test('GET /margin/{slug} returns schema_version and 406 for unacceptable Accept', async () => {
  const env = {
    MARGINS: {
      list: async () => ({ keys: [], list_complete: true }),
      get: async () => null,
    },
    ASSETS: missingAssets(),
  };
  const ok = await worker.fetch(
    new Request('https://mindicraft.com/margin/read-this-guide', {
      headers: { accept: 'application/json' },
    }),
    env,
    {}
  );
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).schema_version, 'mindicraft.margin-notes/1');

  const refused = await worker.fetch(
    new Request('https://mindicraft.com/margin/read-this-guide', {
      headers: { accept: 'text/html' },
    }),
    env,
    {}
  );
  assert.equal(refused.status, 406);
  assert.equal((await refused.json()).code, 'not_acceptable');
});
