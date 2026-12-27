import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { SEARCH_SOURCE, foldText, makeSearch, searchTerms } from '../guide/search.mjs';

const at = (path) => fileURLToPath(new URL(`../guide/${path}`, import.meta.url));
const json = (path) => JSON.parse(readFileSync(at(path), 'utf8'));
const tree = json('tree.json');
const codes = json('langs.json').languages.map(({ code }) => code);
const { guides: words } = json('search-words.json');
const guides = tree.domains.flatMap((domain) => domain.guides.map((guide) => ({ ...guide, domain: domain.key })));

// The same text the build puts on each home page.
const shelf = (code) =>
  guides.map((guide, i) => {
    const path = at(`content/${code}/${guide.domain}/${guide.slug}.md`);
    const front = existsSync(path) ? readFileSync(path, 'utf8').split('\n---')[0] : '';
    const field = (name) => front.match(new RegExp(`^${name}: (.*)$`, 'mu'))?.[1] || guide[name];
    return {
      slug: guide.slug,
      mark: `i.${i + 1}`,
      text: foldText(`${field('title')} ${field('summary')} ${words[guide.slug]?.[code] || ''}`),
    };
  });
const shelves = Object.fromEntries(codes.map((code) => [code, shelf(code)]));
const finds = Object.fromEntries(codes.map((code) => [code, makeSearch(shelves[code], code)]));
const slugs = (code, query) => finds[code](query).hits.map((i) => shelves[code][i].slug);

test('word order, capitals, accents and punctuation do not matter', () => {
  assert.deepEqual(slugs('en', 'water clean'), slugs('en', 'Clean  WATER!'));
  assert.ok(slugs('en', 'water clean').includes('boil-water'));
  assert.deepEqual(slugs('es', 'jabon'), slugs('es', 'Jabón'));
  assert.ok(slugs('es', 'jabon').includes('make-soap'));
  assert.equal(foldText('  ¿Cómo   hago JABÓN? '), 'como hago jabon');
});

test('small words and endings do not hide a guide', () => {
  assert.deepEqual(searchTerms('how do I make a fire?', 'en'), ['fire']);
  for (const query of ['fire', 'fires', 'how to make a fire']) assert.ok(slugs('en', query).includes('bow-drill'), query);
  assert.deepEqual(searchTerms('怎么生火', 'zh'), ['生火']);
  assert.deepEqual(searchTerms('點樣生火', 'yue'), ['生火']);
  assert.deepEqual(searchTerms('cómo hacer fuego', 'es'), ['fuego']);
});

test('everyday words lead to the guide', () => {
  for (const [code, query, slug] of [
    ['en', 'toilet', 'dig-a-latrine'],
    ['en', 'cough', 'stop-sickness-spreading'],
    ['en', 'tomatoes', 'save-seeds'],
    ['zh', '厕所', 'dig-a-latrine'],
    ['yue', '廁所', 'dig-a-latrine'],
    ['es', 'baño', 'dig-a-latrine'],
  ])
    assert.ok(slugs(code, query).includes(slug), `${code}: ${query} finds ${slug}`);
  for (const query of ['blackout', 'power cut']) assert.ok(slugs('en', query).length > 0, query);
});

test('Chinese needs no spaces', () => {
  const cards = [
    { text: '发烧和拉肚子怎么照顾', mark: 'i.1' },
    { text: '给孩子喝的水', mark: 'i.2' },
  ];
  const find = makeSearch(cards, 'zh');
  assert.deepEqual(find('孩子发烧'), { hits: [0, 1], close: true });
  assert.deepEqual(find('孩子喝水').hits, [1]);
  assert.deepEqual(find('发烧怎么办'), { hits: [0], close: false });
});

test('a shelf mark finds its one guide', () => {
  const cards = [
    { text: 'iv', mark: 'iv.3' },
    { text: 'xiv', mark: 'xiv.3' },
  ];
  const find = makeSearch(cards, 'en');
  for (const query of ['IV·3', 'iv.3', 'iv 3', 'IV-3']) assert.deepEqual(find(query), { hits: [0], close: false }, query);
  assert.deepEqual(find('ix 9').hits, []);
});

test('an empty box shows everything; a miss says so; a near miss says it is only near', () => {
  for (const query of ['', '   ', '?!', 'how', 'the']) assert.equal(finds.en(query), null, JSON.stringify(query));
  assert.deepEqual(finds.en('wifi'), { hits: [], close: false });
  const near = finds.en('toilet spaceship');
  assert.equal(near.close, true);
  assert.ok(near.hits.length > 0 && near.hits.length < 5);
});

test('every guide can be found by its own title in every language', () => {
  for (const code of codes)
    shelves[code].forEach((card) => {
      const title = card.text.split(' ').slice(0, 4).join(' ');
      assert.ok(slugs(code, title).includes(card.slug), `${code}: ${title}`);
    });
});

test('search words name real guides and speak all four languages', () => {
  const known = new Set(guides.map(({ slug }) => slug));
  for (const [slug, entry] of Object.entries(words)) {
    assert.ok(known.has(slug), `${slug} is in the tree`);
    assert.deepEqual(Object.keys(entry), codes, `${slug}: one line for each language`);
  }
});

test('the source sent to the page is the source tested here', () => {
  const run = new Function(`${SEARCH_SOURCE}\nreturn makeSearch;`)();
  const find = run(shelves.en, 'en');
  for (const query of ['water clean', 'toilet', 'i 3', ''])
    assert.deepEqual(find(query), finds.en(query));
  assert.doesNotMatch(SEARCH_SOURCE, /<\/|fetch|localStorage|document|window/u);
});
