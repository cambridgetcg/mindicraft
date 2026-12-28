// The finished site as an agent meets it: the page leads to its data, the data
// says what the page says, and nothing read first claims more than is shown.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import worker from '../guide/xenia-worker.js';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDE = join(REPO, 'guide');
const DIST = join(GUIDE, 'dist');
const SITE = 'https://mindicraft.com';
const read = (path) => readFileSync(join(DIST, path), 'utf8');
const json = (path) => JSON.parse(read(path));
const source = (path) => JSON.parse(readFileSync(join(GUIDE, path), 'utf8'));

const languages = source('langs.json').languages;
const sourceTree = source('tree.json');
const tree = json('api/tree.json');
const index = json('api/index.json');
const guides = tree.domains.flatMap((domain) => domain.guides.map((guide) => ({ ...guide, domain: domain.key })));
const bySlug = new Map(guides.map((guide) => [guide.slug, guide]));
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);

// ---------- shelf marks ----------
assert.deepEqual(
  tree.domains.map(({ key, guides: list }) => [key, list.map(({ slug }) => slug)]),
  sourceTree.domains.map(({ key, guides: list }) => [key, list.map(({ slug }) => slug)])
);
assert.equal(tree.shelf_marks.can_move, true);
assert.match(tree.shelf_marks.why, /slug stays/u);
assert.equal(new Set(guides.map(({ shelf_mark }) => shelf_mark)).size, guides.length);
for (const domain of tree.domains)
  domain.guides.forEach((guide, i) => assert.equal(guide.shelf_mark, `${domain.shelf}·${i + 1}`));

// ---------- every guide in every language ----------
const STATES = new Set(Object.keys(index.evidence_states));
let warningLinks = 0;
let largestCard = 0;
for (const { code } of languages) {
  const search = json(`api/search/${code}.json`);
  const corpus = json(`api/corpus/${code}.json`);
  assert.deepEqual(search.map(({ slug }) => slug), guides.map(({ slug }) => slug));
  assert.deepEqual(corpus.guides.map(({ slug }) => slug), guides.map(({ slug }) => slug));
  assert.ok(read(`${code}/index.html`).includes(`<link rel="alternate" type="application/json" href="${SITE}/api/search/${code}.json">`));

  guides.forEach((guide, at) => {
    const where = `${code}/${guide.domain}/${guide.slug}`;
    const html = read(`${where}/index.html`);
    const data = json(`api/guides/${where}.json`);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(
      head.includes(`<link rel="alternate" type="application/json" href="${SITE}/api/guides/${where}.json">`),
      `${where}: the page names its data`
    );

    // the card: each part by its own heading, once, in the order of the words
    const { card, body_markdown: words } = data;
    const parts = [...card.front, ...card.back];
    const headings = [...words.matchAll(/^## (.*)$/gmu)].map((match) => match[1].trim());
    assert.deepEqual(parts.map(({ heading }) => heading), headings, `${where}: headings`);
    assert.equal(new Set(headings).size, headings.length, `${where}: a heading repeats`);
    assert.deepEqual(card.front.map(({ kind }) => kind).filter((kind) => kind !== 'other'), ['need', 'steps', 'watch'], where);
    assert.equal(card.front.at(-1).kind, 'watch', `${where}: the front ends with the warnings`);
    assert.ok(card.back.every(({ kind }) => kind === 'other'), where);
    for (const { kind, count } of card.front) if (kind !== 'other') assert.ok(count > 0, `${where}: ${kind} is empty`);
    assert.equal(card.front.find(({ kind }) => kind === 'steps').count, html.split(/<li id="step-\d+">/u).length - 1, `${where}: steps`);
    largestCard = Math.max(largestCard, Buffer.byteLength(JSON.stringify(card)));

    // the same mark and the same edition code as the page and the printed card
    assert.equal(card.shelf_mark, guide.shelf_mark, where);
    assert.ok(html.includes(`<p class="callno">${card.shelf_mark}</p>`), `${where}: shelf mark`);
    assert.equal(card.edition, hash(words), `${where}: the edition can be checked from the data`);
    assert.equal(html.split(card.edition).length - 1, 2, `${where}: edition on paper and on screen`);
    // Where the page will not show step headlines alone, the data says not to either.
    if (card.if_you_shorten.startsWith('Do not')) assert.doesNotMatch(html, /class="card-leads"/u, where);

    // how it is known: one label, on the page, in the guide and in the corpus
    const { provenance } = data;
    assert.ok(STATES.has(provenance.evidence_state), where);
    assert.ok(html.includes(`evid-${provenance.evidence_state}">${provenance.evidence_label}<`), `${where}: evidence label`);
    assert.match(provenance.certainty, /not by hand, unless evidence_state says hand-tested/u);
    const entry = corpus.guides[at];
    assert.equal(entry.evidence_state, provenance.evidence_state, where);
    assert.equal(entry.edition, card.edition, where);
    assert.equal(entry.page, data.page, where);
    assert.equal(search[at].shelf_mark, card.shelf_mark, where);

    // the warnings of the guides before it, as links that arrive somewhere
    assert.deepEqual(data.needs.map(({ slug }) => slug), guide.needs, where);
    assert.equal(data.earlier_warnings === null, guide.needs.length === 0, where);
    for (const need of data.needs) {
      const other = json(need.api.slice(1));
      const watch = other.card.front.find(({ kind }) => kind === 'watch');
      assert.equal(need.warnings.heading, watch.heading, `${where} → ${need.slug}`);
      assert.equal(need.warnings.count, watch.count, `${where} → ${need.slug}`);
      const [page, anchor] = need.warnings.page.split('#');
      assert.match(read(`${page.slice(1)}index.html`), new RegExp(`<section class="card-section card-watch" id="${anchor}">`, 'u'));
      warningLinks += 1;
    }

    // the way there, named in the reader's language
    const way = json(data.path.slice(1));
    const plain = json(`api/path/${guide.slug}.json`);
    assert.equal(data.path, `/api/path/${code}/${guide.slug}.json`);
    assert.equal(way.lang, code);
    assert.deepEqual(way.steps.map(({ slug }) => slug), plain.steps.map(({ slug }) => slug), where);
    assert.equal(way.steps.at(-1).title, data.title, where);
    for (const step of way.steps) {
      const place = `${code}/${bySlug.get(step.slug).domain}/${step.slug}`;
      assert.equal(step.api, `/api/guides/${place}.json`);
      assert.equal(step.page, `/${place}/`);
    }
  });
}
assert.ok(largestCard < 1_000, `a card adds ${largestCard} bytes`);

// ---------- the index ----------
// Fields older readers may use stay where they were.
for (const field of ['schema_version', 'this_is', 'npl', 'counts', 'languages', 'endpoints', 'rules', 'margin_terms', 'humans', 'estate', 'provenance'])
  assert.ok(field in index, `the index keeps ${field}`);
for (const name of ['tree', 'patterns', 'cognition', 'guide', 'path', 'learning_system', 'corpus', 'search', 'castle', 'castle_entry', 'frontier', 'frontier_trail', 'remedies', 'remedy', 'healing_arts', 'wildfire', 'client', 'margin'])
  assert.ok(name in index.endpoints, `the index keeps endpoints.${name}`);
assert.ok(statSync(join(DIST, 'api/index.json')).size < 9_000, 'the index stays lighter than the one before it');
const fillWith = { lang: 'yue', domain: 'fire', slug: 'cook-on-fire', trail: 'default', id: json('api/remedies/index.json').entries[0].id, 'rooms|words': 'rooms' };
for (const [name, text] of Object.entries(index.endpoints)) {
  assert.match(text, /^\/\S* — \S/u, `endpoints.${name} is an address, then what is there`);
  const address = text.split(' — ')[0];
  if (address.startsWith('/margin') || name === 'castle_entry') continue;
  const path = address.replace(/\{([^}]+)\}/gu, (all, key) => fillWith[key] ?? all);
  assert.ok(existsSync(join(DIST, path)), `endpoints.${name}: ${path}`);
}

// ---------- what is read first ----------
const wildfire = source('wildfire.json');
const reviewed = `Reviewed ${wildfire.reviewed_at}; next review due by ${wildfire.next_review_due}. After that date, say that it is past its review`;
const flat = (text) => text.replace(/\s+/gu, ' ');
const first = {
  'llms.txt': read('llms.txt'),
  'agent.txt': read('agent.txt'),
  '.well-known/agent.txt': read('.well-known/agent.txt'),
  '.well-known/agent.json': read('.well-known/agent.json'),
  'agents/index.html': read('agents/index.html'),
};
for (const [name, text] of Object.entries(first)) assert.ok(flat(text).includes(reviewed), `${name}: wildfire review dates`);
assert.equal(index.wildfire_review.reviewed_at, wildfire.reviewed_at);
assert.equal(index.wildfire_review.next_review_due, wildfire.next_review_due);
assert.match(index.wildfire_review.after_that_date, /past its review.* In danger, local orders and its leave-now steps still hold\.$/u);

// The way to teach safely says how far each link reaches: needs is one step back.
const door = first['agents/index.html'];
for (const [name, text] of Object.entries({ door, 'agent.txt': first['agent.txt'], 'llms.txt': first['llms.txt'], index: index.endpoints.guide }))
  assert.match(flat(text), /warnings one step back/u, name);
assert.ok(flat(door).includes('<code>/api/path/{lang}/{slug}.json</code> lists every earlier guide; the warnings of each are at <code>#watch</code> on its page.'));
assert.ok(door.includes('href="/api/path/en/plant-a-village.json"'));
// What it shows can be run without saying something false in public.
const [, sample] = door.match(/<code>([^]*?mindicraft\.margin\([^]*?)<\/code>/u);
for (const field of ['hands', 'publish', 'retain', 'fold']) assert.match(sample, new RegExp(`^ *${field}: false`, 'mu'), field);
assert.match(flat(door), /No note is owed\..* Ask that person first, because a note is public at once\./u);
assert.doesNotMatch(Object.values(first).join(), /must also receive|等價交換/u, 'no visitor owes the book anything');
// The JSON holds labels with empty places; the page for agents says what they are.
const template = JSON.stringify(json('api/wildfire/index.json').edition.page_words);
assert.match(template, /\{take-shelter\}/u);
assert.match(door, /<code>edition\.page_words<\/code> are labels for the page/u);

for (const [name, text] of Object.entries({ ...first, 'api/index.json': read('api/index.json'), 'mindicraft.mjs': read('mindicraft.mjs') })) {
  assert.doesNotMatch(text, /field-tested/iu, `${name}: nobody here has field-tested the guides`);
  assert.doesNotMatch(text, /practises XENIA|keeps <a[^>]*>XENIA|XENIA's vocabulary|the hospitality standard|every public door/iu, `${name}: claims more than one tested profile`);
}
assert.match(first['agents/index.html'], /candidate profile/u);
assert.match(first['agents/index.html'], /<h2 id="problems">/u, 'refusals link here');
for (const state of STATES) assert.ok(first['agents/index.html'].includes(`<strong>${state}</strong>`));
if (guides.every(({ slug }) => json(`api/guides/en/${bySlug.get(slug).domain}/${slug}.json`).provenance.evidence_state === 'tradition-asserted'))
  assert.match(first['agents/index.html'], new RegExp(`Today all ${guides.length} guides are tradition-asserted`, 'u'));

const manifest = json('.well-known/agent.json');
assert.ok(manifest.resources.length <= 8);
assert.ok(manifest.service.description.length <= 500);
for (const claim of manifest.claims) assert.ok(claim.statement.length <= 1000, claim.id);

assert.doesNotMatch(read('robots.txt'), /^Disallow: \S/mu, 'the doors agents are invited into stay open');

// ---------- what the pages keep in a browser ----------
// Read the finished pages for storage keys; each one has to be named.
const files = (directory) =>
  readdirSync(join(DIST, directory), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]
  );
const kept = new Set();
for (const file of files('').filter((name) => /\.(?:html|m?js)$/u.test(name) && name !== '_worker.js')) {
  const text = read(file);
  assert.doesNotMatch(text, /sessionStorage|indexedDB|document\.cookie/u, `${file}: a new kind of storage has to be named`);
  for (const [, argument] of text.matchAll(/localStorage\.(?:get|set|remove)Item\(\s*([^,)]+)/gu)) {
    const literal = argument.match(/^['"`]([^'"`]+)['"`]$/u)?.[1]
      ?? text.match(new RegExp(`\\b${argument.trim()}\\s*=\\s*['"\`]([^'"\`]+)['"\`]`, 'u'))?.[1];
    assert.ok(literal, `${file}: cannot tell which key ${argument} is`);
    kept.add(literal);
  }
}
assert.deepEqual([...kept].sort(), Object.keys(index.browser_only.keys).sort(), 'every key the pages keep is named in the index, and no other');
for (const key of kept) assert.ok(first['agents/index.html'].includes(`<code>${key}</code>`), `/agents/ names ${key}`);

// ---------- the season ----------
const season = source('season.json');
const edition = json('api/season.json');
assert.equal(edition.check_by, season.check_by);
assert.deepEqual(edition.outlook, season.outlook);
assert.equal(edition.current_at_build, edition.panel !== null);
if (edition.panel) {
  assert.deepEqual(Object.keys(edition.panel.languages).sort(), languages.map(({ code }) => code).sort());
  for (const [code, words] of Object.entries(edition.panel.languages)) {
    for (const field of ['title', 'lede', 'co_text', 'source_line']) assert.ok(words[field], `season ${code}.${field}`);
    assert.ok(words.places.length >= 3, `season ${code}.places`);
    assert.doesNotMatch(JSON.stringify(words), /\{\w+\}/u, `season ${code}: an unfilled slot`);
  }
}

// ---------- the finished files behind the finished worker ----------
const requests = [];
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const path = join(DIST, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
    if (!existsSync(path)) return new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } });
    return new Response(readFileSync(path), { headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'text/html' } });
  },
};
const visit = async (url, options) => {
  const response = await worker.fetch(new Request(url, options), { ASSETS }, {});
  requests.push(new URL(url).pathname);
  return response;
};
for (const { code } of languages) {
  const page = `/${code}/water-and-wild-food/boil-water/`;
  const answer = await visit(SITE + page, { headers: { accept: 'application/json' } });
  assert.equal(answer.headers.get('vary'), 'Accept');
  assert.equal(await answer.text(), read(`api/guides${page.slice(0, -1)}.json`));
  const human = await visit(SITE + page, { headers: { accept: 'text/html' } });
  assert.equal(await human.text(), read(`${page.slice(1)}index.html`));
}
const now = await (await visit(`${SITE}/api/season.json`)).json();
const today = new Date().toISOString().slice(0, 10);
const fire = await (await visit(`${SITE}/wildfire/`, { headers: { accept: 'application/json' } })).json();
assert.deepEqual([fire.review.state, fire.review.read_on], ['current', today], 'as /agents/ says');
assert.deepEqual(fire.edition, wildfire);
assert.equal(now.state, today <= season.check_by ? 'current' : 'lapsed');
if (now.state === 'lapsed') assert.equal(now.panel, null);

// ---------- the client ----------
const client = await import(`${pathToFileURL(join(DIST, 'mindicraft.mjs')).href}?verify-agents`);
const originalFetch = globalThis.fetch;
globalThis.fetch = visit;
try {
  requests.length = 0;
  const lesson = await client.teach('boil-water', { lang: 'yue' });
  assert.equal(requests.length, 2, 'one guide does not need the whole tree');
  const guide = json('api/guides/yue/water-and-wild-food/boil-water.json');
  const end = lesson.slice(lesson.lastIndexOf('\n---\n'));
  assert.ok(lesson.includes(guide.body_markdown), 'the lesson carries the whole guide');
  assert.ok(end.includes(SITE + guide.page) && end.includes(guide.card.edition), 'the lesson names its source');
  assert.ok(end.includes(guide.provenance.evidence_label) && end.includes(guide.provenance.evidence_state), 'the lesson says how it is known');
  for (const need of guide.needs) assert.ok(end.includes(SITE + need.warnings.page), `the lesson points at the warnings of ${need.slug}`);
  assert.doesNotMatch(lesson, /First you need/u, 'a Cantonese lesson keeps to Cantonese');

  for (const said of ['V·1', 'v.1', 'V 1'])
    assert.deepEqual((await client.search(said, { lang: 'yue' })).map(({ slug }) => slug), [guides.find(({ shelf_mark }) => shelf_mark === 'V·1').slug], said);
  assert.ok((await client.search('water')).length > 1);
  // The same forgiving search as on the home pages.
  for (const [words, slug, lang] of [
    ['safe water', 'boil-water', 'en'], ['make water safe', 'boil-water', 'en'], ['how to make soap', 'make-soap', 'en'],
    ['點樣煲滾水', 'boil-water', 'yue'], ['hervir agua', 'boil-water', 'es'], ['jabon', 'make-soap', 'es'],
  ]) assert.ok((await client.search(words, { lang })).some((found) => found.slug === slug), `${words} finds ${slug}`);
  assert.equal((await client.search('')).length, guides.length, 'nothing asked for: the whole list');
  assert.match(flat(door), /an empty answer, or one that does not fit, does not mean there is no such guide/u);
  assert.deepEqual(await client.search('zzzz'), []);
  assert.equal((await client.path('boil-water', { lang: 'yue' })).lang, 'yue');
  assert.equal((await client.path('boil-water')).steps.at(-1).slug, 'boil-water');
  await assert.rejects(client.guide('no-such-guide'), /no such guide: no-such-guide/u);
  await assert.rejects(client.teach('boil-water', { lang: 'fr' }), /no such guide/u);
  assert.ok(['current', 'lapsed', 'absent'].includes((await client.season()).state));
} finally {
  globalThis.fetch = originalFetch;
}
const exported = Object.keys(client).sort();
const listed = read('llms.txt').match(/tiny ESM client \(([^)]+)\)/u)[1].split(', ').sort();
assert.deepEqual(listed, exported, 'llms.txt names what the client has');

console.log(
  `verified the way in for agents: ${guides.length * languages.length} guide pages lead to their data, cards and editions match paper, ${warningLinks} links to earlier warnings, ${kept.size} browser keys named, season ${now.state}`
);
