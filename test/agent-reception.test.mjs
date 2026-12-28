// How the site receives an agent: the pages people hand over, the season on the
// day it is read, what a note needs, and refusals that say what happened.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { cardData, editionOf, lineJson } from '../guide/card-data.mjs';
import { countItems, splitFieldCard } from '../guide/field-card.mjs';
import worker, { MARGIN_TERMS, MARGIN_WRITE, SEASON_MARKS, seasonNow } from '../guide/xenia-worker.js';

const SITE = 'https://mindicraft.com';
const KEY = 'test-only-margin-rate-key-32-bytes-long';

// Assets by path; anything else is a 404 page.
const assetsOf = (files, seen = []) => ({
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    seen.push(pathname);
    if (!(pathname in files)) return new Response('<h1>Not found</h1>', { status: 404, headers: { 'content-type': 'text/html' } });
    const body = files[pathname];
    return typeof body === 'string'
      ? new Response(body, { headers: { 'content-type': 'text/html' } })
      : Response.json(body);
  },
});
const ask = (path, accept, env, init = {}) =>
  worker.fetch(new Request(SITE + path, { ...init, headers: { ...(accept ? { accept } : {}), ...init.headers } }), env, {});

function store() {
  const map = new Map();
  return {
    map,
    async get(key, type) {
      const value = map.get(key);
      return value === undefined ? null : type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { map.set(key, value); },
    async delete(key) { map.delete(key); },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const names = [...map.keys()].filter((key) => key.startsWith(prefix));
      const from = cursor ? Number(Buffer.from(cursor, 'base64').toString()) : 0;
      if (!Number.isInteger(from)) throw new Error('KV: bad cursor');
      const end = from + limit;
      return {
        keys: names.slice(from, end).map((name) => ({ name })),
        ...(end < names.length
          ? { list_complete: false, cursor: Buffer.from(String(end)).toString('base64') }
          : { list_complete: true }),
      };
    },
  };
}
const marginEnv = (kv = store()) => ({
  MARGINS: kv,
  MARGIN_RATE_KEY: KEY,
  ASSETS: assetsOf({ '/api/search/en.json': [{ slug: 'read-this-guide' }] }),
});
const post = (env, body, headers = {}) =>
  ask('/margin/read-this-guide', null, env, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const fits = (overrides = {}) => ({
  note: 'One line.',
  terms_version: 'mindicraft.margin-terms/1',
  choices: { publish: true, retain: true, fold: false },
  ...overrides,
});
const noteCount = (kv) => [...kv.map.keys()].filter((key) => key.startsWith('margin:')).length;

// ---------- the page is the door ----------

test('a guide page answers with its own data when JSON is asked for', async () => {
  for (const lang of ['en', 'zh', 'yue', 'es']) {
    const page = `/${lang}/fire/cook-on-fire/`;
    const data = `/api/guides/${lang}/fire/cook-on-fire.json`;
    const seen = [];
    const env = { ASSETS: assetsOf({ [page]: '<h1>page</h1>', [data]: { schema_version: 'mindicraft.guide/1', lang } }, seen) };

    const human = await ask(page, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', env);
    assert.equal(human.status, 200);
    assert.match(human.headers.get('content-type'), /^text\/html\b/);
    assert.equal(human.headers.get('vary'), 'Accept');

    const agent = await ask(page, 'application/json', env);
    assert.equal(agent.status, 200);
    assert.match(agent.headers.get('content-type'), /^application\/json\b/);
    assert.equal(agent.headers.get('vary'), 'Accept');
    assert.equal(agent.headers.get('access-control-allow-origin'), '*');
    assert.equal((await agent.json()).lang, lang);
    assert.deepEqual(seen, [page, data]);

    const head = await ask(page, 'application/json', env, { method: 'HEAD' });
    assert.match(head.headers.get('content-type'), /^application\/json\b/);
    assert.equal(await head.text(), '');
  }
});

test('language homes, the Castle map and the Frontier walk answer JSON too', async () => {
  const pairs = {
    '/yue/': '/api/search/yue.json',
    '/castle/': '/api/castle/index.json',
    '/frontier/': '/api/frontier/index.json',
  };
  for (const [page, data] of Object.entries(pairs)) {
    const env = { ASSETS: assetsOf({ [page]: '<h1>page</h1>', [data]: { from: data } }) };
    assert.equal((await (await ask(page, 'application/json', env)).json()).from, data);
    assert.match((await ask(page, null, env)).headers.get('content-type'), /^text\/html\b/);
  }
});

test('a page for people is never refused over an Accept header', async () => {
  const page = '/en/fire/cook-on-fire/';
  const env = { ASSETS: assetsOf({ [page]: '<h1>page</h1>', '/en/': '<h1>home</h1>' }) };
  for (const accept of ['image/png', 'text/plain', 'application/json;q=0, image/*', 'nonsense']) {
    for (const path of [page, '/en/']) {
      const response = await ask(path, accept, env);
      assert.equal(response.status, 200, `${path} ${accept}`);
      assert.match(response.headers.get('content-type'), /^text\/html\b/);
      assert.equal(response.headers.get('vary'), 'Accept');
    }
  }
});

test('a wrong guide address says how a right one is built', async () => {
  const env = { ASSETS: assetsOf({}) };
  for (const path of [
    '/api/guides/yue/water/boil-water.json',
    '/api/guides/fr/fire/cook-on-fire.json',
    '/api/path/no-such-guide.json',
    '/en/fire/no-such-guide/',
  ]) {
    const response = await ask(path, 'application/json', env);
    assert.equal(response.status, 404, path);
    const body = await response.json();
    assert.match(body.detail, /\{lang\}\/\{domain\}\/\{slug\}/, path);
    assert.match(body.detail, /en, zh, yue, es/, path);
    assert.ok(body.next_actions.some(({ rel, href }) => rel === 'tree' && href === `${SITE}/api/tree.json`), path);
    assert.equal(body.next_actions.filter(({ rel }) => rel === 'discover').length, 1, path);
  }
  const other = await (await ask('/api/nothing.json', 'application/json', env)).json();
  assert.equal(other.next_actions.length, 1);
  // the manifest lists eight doors, not every one
  assert.doesNotMatch(other.detail, /every/i);
  assert.match(other.detail, /\/api\/index\.json describes the rest/);
});

test('raw data and notes stay out of search results; pages do not', async () => {
  const kv = store();
  const env = {
    ...marginEnv(kv),
    ASSETS: assetsOf({
      '/en/fire/cook-on-fire/': '<h1>page</h1>',
      '/api/guides/en/fire/cook-on-fire.json': {},
      '/api/tree.json': {},
      '/api/index.json': {},
      '/': '<h1>cover</h1>',
    }),
  };
  for (const path of ['/api/tree.json', '/api/guides/en/fire/cook-on-fire.json', '/api/missing.json', '/margin', '/margin/read-this-guide'])
    assert.equal((await ask(path, 'application/json', env)).headers.get('x-robots-tag'), 'noindex', path);
  for (const accept of ['text/html', 'application/json'])
    for (const path of ['/', '/en/fire/cook-on-fire/'])
      assert.equal((await ask(path, accept, env)).headers.get('x-robots-tag'), null, `${path} ${accept}`);
});

// ---------- the season ----------

const EDITION = {
  schema_version: 'mindicraft.season-edition/1',
  id: 'a-season',
  built: '2026-12-27',
  current_at_build: true,
  as_of: '2026-12-27',
  check_by: '2027-01-21',
  outlook: { publisher: 'An office', url: 'https://example.org/outlook', published: '2026-12-10', next_update: '2027-01-14' },
  rule: 'After check_by, do not repeat this forecast.',
  page: '/{lang}/#season',
  panel: { languages: { en: { title: 'Rain is likelier' } } },
};

test('the season is current through its check date and lapsed the day after', () => {
  for (const day of ['2026-12-27', '2027-01-21']) {
    const now = seasonNow(EDITION, day);
    assert.equal(now.state, 'current', day);
    assert.equal(now.read_on, day);
    assert.deepEqual(now.panel, EDITION.panel);
    assert.equal(now.page, '/{lang}/#season');
    assert.match(now.means, /2027-01-21/);
  }
  const later = seasonNow(EDITION, '2027-01-22');
  assert.equal(later.state, 'lapsed');
  assert.equal(later.panel, null);
  assert.equal(later.page, undefined);
  assert.equal(later.current_at_build, true, 'what was true at the build is kept as a record');
  assert.deepEqual(later.outlook, EDITION.outlook);
  assert.doesNotMatch(JSON.stringify(later), /Rain is likelier/, 'a lapsed forecast is not handed out');
  assert.match(later.means, /Do not repeat its forecast/);
});

test('no season is said to be absent, and unreadable is not absent', async () => {
  assert.equal(seasonNow(null, '2027-01-01').state, 'absent');
  assert.match(seasonNow(null, '2027-01-01').means, /not a sign that nothing is coming/);

  const absent = await ask('/api/season.json', 'application/json', { ASSETS: assetsOf({}) });
  assert.equal(absent.status, 200);
  assert.equal((await absent.json()).state, 'absent');

  const broken = await ask('/api/season.json', 'application/json', {
    ASSETS: { fetch: async () => new Response('{"cut off', { status: 200 }) },
  });
  assert.equal(broken.status, 503);
  assert.equal((await broken.json()).code, 'season_unreadable');
});

test('the season is worked out on each read, never answered from an old copy', async () => {
  let conditional = 'unset';
  const env = {
    ASSETS: {
      fetch: async (request) => {
        conditional = request.headers.get('if-none-match');
        return Response.json({ ...EDITION, check_by: '2000-01-01' }, { headers: { etag: '"edition"' } });
      },
    },
  };
  const response = await ask('/api/season.json', 'application/json', env, { headers: { 'if-none-match': '"edition"' } });
  assert.equal(conditional, null);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('etag'), null);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  const body = await response.json();
  assert.equal(body.state, 'lapsed');
  assert.equal(body.read_on, new Date().toISOString().slice(0, 10));
  assert.equal((await ask('/api/season.json', 'text/html', env)).status, 406);
});

// The five pages that carry the forecast, in two pieces like a home page.
const [OPEN, SHUT] = SEASON_MARKS;
const FORECAST = `<h1>book</h1>\n${OPEN}<a>Rain is likelier</a>${SHUT}\n<p>between</p>\n${OPEN}<section>\nstorms\n</section>${SHUT}\n<p>end</p>`;
const WITHOUT = '<h1>book</h1>\n<p>between</p>\n<p>end</p>';
const SEASON_PAGES = ['/', '/en/', '/zh/', '/yue/', '/es/'];
// Files as the host keeps them: with an ETag, and a 304 for whoever has it.
const hostOf = (files, seen = []) => ({
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    seen.push(pathname);
    if (!(pathname in files)) return new Response('gone', { status: 404 });
    const headers = { etag: '"built"', 'cache-control': 'public, max-age=0, must-revalidate', 'last-modified': 'Mon, 28 Dec 2026 00:00:00 GMT' };
    if (request.headers.get('if-none-match') === '"built"') return new Response(null, { status: 304, headers });
    const body = files[pathname];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { ...headers, 'content-length': '999' } });
  },
});

test('the forecast leaves its pages the day after its check date, with no new build', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-21T23:59:59Z') });
  const files = { '/api/season.json': EDITION, '/en/fire/cook-on-fire/': FORECAST, ...Object.fromEntries(SEASON_PAGES.map((path) => [path, FORECAST])) };
  const env = { ASSETS: hostOf(files) };
  for (const path of SEASON_PAGES) {
    const page = await ask(path, 'text/html', env);
    assert.equal(await page.text(), FORECAST, `${path}: its last day still counts`);
    assert.equal(page.headers.get('etag'), '"built"');
    assert.equal(page.headers.get('cache-control'), 'no-cache', `${path}: asked for again each time`);
    assert.equal((await ask(path, 'text/html', env, { headers: { 'if-none-match': '"built"' } })).status, 304);
  }

  t.mock.timers.setTime(Date.parse('2027-01-22T00:00:00Z'));
  for (const path of SEASON_PAGES) {
    // The browser that kept yesterday's page is not told to go on using it.
    const page = await ask(path, 'text/html', env, { headers: { 'if-none-match': '"built"', range: 'bytes=0-9' } });
    assert.equal(page.status, 200, path);
    assert.equal(await page.text(), WITHOUT, path);
    for (const name of ['etag', 'last-modified', 'content-length']) assert.equal(page.headers.get(name), null, `${path}: ${name} was the old page's`);
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    assert.equal(page.headers.get('vary'), 'Accept');
    const head = await ask(path, 'text/html', env, { method: 'HEAD' });
    assert.deepEqual([head.status, await head.text(), head.headers.get('etag')], [200, '', null]);
  }
  assert.equal(await (await ask('/en/fire/cook-on-fire/', 'text/html', env)).text(), FORECAST, 'no other page is touched');
});

test('the check date costs one read for each deployment, and only its own pages ask', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T12:00:00Z') });
  const seen = [];
  const env = { ASSETS: hostOf({ '/api/season.json': EDITION, '/en/': FORECAST, '/zh/': FORECAST, '/en/begin/': 'shelf' }, seen) };
  await ask('/en/begin/', 'text/html', env);
  await ask('/en/', 'application/json', env);
  assert.ok(!seen.includes('/api/season.json'), 'a shelf, or data, does not ask');
  for (const path of ['/en/', '/zh/', '/en/']) await ask(path, 'text/html', env);
  assert.equal(seen.filter((path) => path === '/api/season.json').length, 1);
});

test('without a readable check date the forecast stays off; without a season nothing changes', async () => {
  const at = async (season) => (await ask('/en/', 'text/html', { ASSETS: hostOf({ '/en/': FORECAST, ...season }) })).text();
  assert.equal(await at({ '/api/season.json': '{"cut off' }), WITHOUT);
  assert.equal(await at({}), FORECAST);
  let ok = false;
  const files = hostOf({ '/en/': FORECAST, '/api/season.json': { ...EDITION, check_by: '2999-01-01' } });
  const env = { ASSETS: { fetch: async (request) => (!ok && request.url.endsWith('season.json') ? new Response('{}', { status: 500 }) : files.fetch(request)) } };
  assert.equal(await (await ask('/en/', 'text/html', env)).text(), WITHOUT);
  ok = true;
  assert.equal(await (await ask('/en/', 'text/html', env)).text(), FORECAST, 'a read that failed is tried again');
});

// ---------- what a note needs ----------

test('GET /margin states what a note needs, with the store bound or resting', async () => {
  for (const env of [marginEnv(), { ASSETS: assetsOf({}) }]) {
    const body = await (await ask('/margin', 'application/json', env)).json();
    assert.deepEqual(body.write, JSON.parse(JSON.stringify(MARGIN_WRITE)));
    assert.deepEqual(body.terms, JSON.parse(JSON.stringify(MARGIN_TERMS)));
  }
  assert.deepEqual(Object.keys(MARGIN_WRITE.fields).sort(), ['choices', 'from', 'hands', 'lang', 'note', 'terms_version']);
  assert.equal(MARGIN_WRITE.fields.terms_version.const, MARGIN_TERMS.schema_version);
});

test('the stated limits are the real ones', async () => {
  const { note, from, lang } = MARGIN_WRITE.fields;
  const accepted = async (body) => {
    const kv = store();
    const response = await post(marginEnv(kv), body);
    return { status: response.status, stored: noteCount(kv), body: await response.json() };
  };

  // only the required fields, and the stated defaults
  const least = await accepted(fits());
  assert.equal(least.status, 201);
  assert.equal(least.body.received.from, from.default);
  assert.equal(least.body.received.hands, MARGIN_WRITE.fields.hands.default);
  assert.equal(least.body.received.lang, lang.default);

  assert.equal((await accepted(fits({ note: '字'.repeat(note.max_length) }))).status, 201);
  const long = await accepted(fits({ note: '字'.repeat(note.max_length + 1) }));
  assert.deepEqual([long.status, long.stored], [413, 0]);
  assert.equal((await accepted(fits({ from: 'n'.repeat(from.cut_at + 5) }))).body.received.from.length, from.cut_at);
  for (const code of ['en', 'yue']) {
    assert.match(code, new RegExp(lang.pattern));
    assert.equal((await accepted(fits({ lang: code }))).status, 201);
  }
  for (const code of ['', 'e', 'ZH', 'zh-HK'])
    assert.equal((await accepted(fits({ lang: code }))).status, 400, code);
  assert.equal((await accepted(' '.repeat(MARGIN_WRITE.max_body_bytes + 1))).status, 413);
  assert.equal((await accepted(fits({ extra: 1 }))).status, 400);
});

test('a refused note is told what is wrong, that nothing was stored, and where the rules are', async () => {
  const kv = store();
  const env = marginEnv(kv);
  const cases = [
    [{ ...fits(), hands: 'yes', mood: 'glad' }, /not a field here: mood; hands must be true or false/],
    [fits({ note: 7 }), /note must be text/],
    [fits({ lang: 'zh-HK' }), /lang must be two or three small letters/],
    [fits({ choices: { publish: true, retain: true } }), /choices must hold exactly publish, retain and fold/],
    [fits({ choices: { publish: true, retain: true, fold: 'no' } }), /choices\.fold must be true or false/],
    [[], /send one JSON object/],
    ['{not json', /not JSON/],
    [fits({ note: '   ' }), /what is wrong, or what your hands found true/],
    [fits({ choices: { publish: false, retain: true, fold: false } }), /publish and retain are each true/],
    [fits({ terms_version: 'mindicraft.margin-terms/0' }), /mindicraft\.margin-terms\/1/],
  ];
  for (const [body, words] of cases) {
    const response = await post(env, body);
    assert.ok(response.status >= 400 && response.status < 500, String(response.status));
    const problem = await response.json();
    assert.match(problem.detail, words);
    assert.match(problem.detail, /No note was stored\.$/);
    assert.ok(problem.detail.length <= 2000);
    assert.equal(problem.next_actions[0].href, `${SITE}/margin`);
    assert.match(problem.next_actions[0].description, /what a note needs/);
  }
  assert.equal(kv.map.size, 0);
});

test('a note write that fails is not told to try again blindly', async () => {
  const kv = store();
  const put = kv.put;
  kv.put = async (key, value) => {
    await put(key, value);
    if (key.startsWith('margin:')) throw new Error('the answer was lost after the write');
  };
  const response = await post(marginEnv(kv), fits());
  assert.equal(noteCount(kv), 1, 'the note did land');
  assert.equal(response.status, 503);
  const problem = await response.json();
  assert.equal(problem.code, 'margin_write_unknown');
  assert.equal(problem.retryable, false);
  assert.match(problem.title, /may or may not/);
  assert.equal(problem.next_actions[0].href, `${SITE}/margin/read-this-guide`);

  const early = store();
  early.put = async () => { throw new Error('down'); };
  const before = await (await post(marginEnv(early), fits())).json();
  assert.equal(before.code, 'margin_unavailable');
  assert.match(before.detail, /No note was stored/);
});

// ---------- reading the notes ----------

test('notes that cannot be read are counted, and every page of notes can be reached', async () => {
  const kv = store();
  for (let i = 0; i < 150; i++)
    kv.map.set(`margin:read-this-guide:${String(i).padStart(3, '0')}`, JSON.stringify({ id: String(i), slug: 'read-this-guide', note: `n${i}` }));
  const read = kv.get;
  kv.get = async (key, type) => {
    if (key.endsWith(':001')) throw new Error('unreadable');
    return read(key, type);
  };
  const env = marginEnv(kv);
  const first = await (await ask('/margin/read-this-guide', 'application/json', env)).json();
  assert.deepEqual([first.returned, first.unreadable, first.complete], [99, 1, false]);
  assert.match(first.next, /^https:\/\/mindicraft\.com\/margin\/read-this-guide\?cursor=/);
  const second = await (await ask(first.next.slice(SITE.length), 'application/json', env)).json();
  assert.deepEqual([second.returned, second.unreadable, second.next], [50, 0, null]);
  assert.equal(second.complete, false, 'complete means this one answer holds every note');
  assert.equal(new Set([...first.notes, ...second.notes].map(({ id }) => id)).size, 149);

  const lost = await ask('/margin/read-this-guide?cursor=%00', 'application/json', env);
  assert.equal(lost.status, 400);
  const problem = await lost.json();
  assert.equal(problem.code, 'margin_cursor_unreadable');
  assert.equal(problem.next_actions[0].href, `${SITE}/margin/read-this-guide`);
  assert.equal(problem.retryable, false);
  // One that looks right and that the store does not know.
  const strange = await ask('/margin/read-this-guide?cursor=abc', 'application/json', env);
  assert.deepEqual([strange.status, (await strange.json()).code], [400, 'margin_cursor_unreadable']);
  // The store failing is not the reader's mistake, on any page of the notes.
  kv.list = async () => { throw new Error('the store is down'); };
  assert.equal((await ask('/margin/read-this-guide?cursor=%00', 'application/json', env)).status, 400, 'what cannot be a cursor never reaches the store');
  for (const path of ['/margin/read-this-guide', first.next.slice(SITE.length)]) {
    const down = await ask(path, 'application/json', env);
    assert.equal(down.status, 503, path);
    const said = await down.json();
    assert.deepEqual([said.code, said.retryable], ['margin_unavailable', true], path);
    assert.match(said.detail, /does not mean it is empty/u);
  }

  const small = store();
  small.map.set('margin:read-this-guide:a', JSON.stringify({ id: 'a', note: 'only one' }));
  const whole = await (await ask('/margin/read-this-guide', 'application/json', marginEnv(small))).json();
  assert.deepEqual([whole.returned, whole.unreadable, whole.complete, whole.next], [1, 0, true, null]);
});

// ---------- the card as data ----------

test('the card names each part by its own heading and never rewords it', () => {
  const body = '\nWhy.\n\n## 你要有\n- 刀\n- 繩\n\n## 點做\n1. 一\n2. 二\n\n## 小心\n- 火\n\n## 原理\n後話\n';
  const cut = splitFieldCard(body, { need: '你要有', steps: '點做', watch: '小心' });
  const card = cardData({ body, cut, steps: 2, mark: 'V·1' });
  assert.deepEqual(card.front, [
    { kind: 'need', heading: '你要有', count: 2 },
    { kind: 'steps', heading: '點做', count: 2 },
    { kind: 'watch', heading: '小心', count: countItems('- 火') },
  ]);
  assert.deepEqual(card.back, [{ kind: 'other', heading: '原理' }]);
  assert.equal(card.shelf_mark, 'V·1');
  assert.equal(card.edition, createHash('sha256').update(body.trim()).digest('hex').slice(0, 8));
  assert.equal(editionOf(body), editionOf(body.trim()), 'outer white space is not part of the words');
  assert.match(card.if_you_shorten, /Keep every warning/);
  assert.match(cardData({ body, cut, steps: 2, mark: 'V·1', headlinesMislead: true }).if_you_shorten, /Do not pass on the first words/);
  assert.equal(cardData({ body: 'no parts', cut: null, steps: null, mark: 'V·1' }).front, null);
});

test('records on a line are the same data as an indented file', () => {
  const value = { a: 1, gone: undefined, list: [{ b: ['x', 'y'], c: { d: 'é"\n' } }, { b: [], c: null }], tail: { e: [1, 2] } };
  assert.deepEqual(JSON.parse(lineJson(value)), JSON.parse(JSON.stringify(value)));
  assert.deepEqual(JSON.parse(lineJson([{ a: 1 }, { a: 2 }])), [{ a: 1 }, { a: 2 }]);
  assert.equal(lineJson([{ a: 1 }, { a: 2 }]).split('\n').length, 4);
});
