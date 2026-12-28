// The learning System's browser layer, run in the stand-in page: what a reader
// sees when a request fails, and when the browser keeps nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import * as engine from '../guide/learning-system.mjs';
import { standInPage } from './stand-in-page.mjs';

const read = (name) => readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8');
const languages = JSON.parse(read('langs.json')).languages;
const tree = JSON.parse(read('tree.json'));
const MODE = 'mindicraft.learning-mode/1';
// As the browser runs it, but for the import, which is handed in.
const client = read('learning-ui.mjs').replace(/import (\{[^}]+\}) from '\.\/learning-system\.mjs';/u, 'const $1 = LEARNING_SYSTEM;');
assert.doesNotMatch(client, /^import /mu);
const settled = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((done) => setImmediate(done));
};

const PAGES = {
  system: (words) => `<script id="learning-words" type="application/json">${JSON.stringify(words)}</script><main><div id="learning-system-dashboard"><p>quiet</p></div></main>`,
  home: () => '<main><section class="hero"></section></main>',
};
async function open(kind, { mode, code = 'en', fails = () => false, ...options } = {}) {
  const { strings } = languages.find((language) => language.code === code);
  const words = { ...strings.learningSystem, difficultyWords: strings.difficultyWords };
  const files = { [`/learning-words/${code}.json`]: words, '/api/tree.json': tree, [`/api/search/${code}.json`]: [] };
  const storage = options.storage === undefined ? new Map(mode ? [[MODE, mode]] : []) : options.storage;
  const asked = [];
  const page = standInPage(
    `<html lang="${code}"><body data-learning-page="${kind}"><a data-system-door href="/${code}/system/"><span data-system-door-words>${words.quietNav}</span></a>${PAGES[kind](words)}</body></html>`,
    {
      LEARNING_SYSTEM: engine,
      storage,
      fetch: async (path) => {
        asked.push(path);
        if (fails(path)) throw new TypeError('Failed to fetch');
        return Response.json(files[path]);
      },
    }
  );
  page.run(client);
  await settled();
  const { document } = page;
  return {
    ...page,
    words,
    storage,
    asked,
    door: () => document.querySelector('[data-system-door-words]').textContent,
    strips: () => document.querySelectorAll('.learning-strip').length,
    said: () => document.getElementById('learning-system-dashboard').textContent,
    press: async (words) => {
      document.querySelectorAll('button').find(({ textContent }) => textContent === words).click();
      await settled();
    },
  };
}

test('an awake System whose data did not arrive looks again when the connection or the reader comes back', async () => {
  for (const [lost, back] of [['/api/tree.json', 'online'], ['/learning-words/en.json', 'pageshow']]) {
    let down = true;
    const page = await open('home', { mode: 'play', fails: (path) => down && path === lost });
    assert.deepEqual([page.strips(), page.door()], [0, page.words.quietNav], lost);
    page.fire(back);
    await settled();
    assert.equal(page.strips(), 0, 'still down');
    down = false;
    page.fire(back);
    await settled();
    assert.equal(page.strips(), 1, `${lost}, then ${back}`);
    assert.match(page.door(), /· E ·/u);
    const asked = page.asked.length;
    for (const event of ['online', 'pageshow']) page.fire(event);
    await settled();
    assert.deepEqual([page.asked.length, page.strips()], [asked, 1], 'once it is here, nothing more is asked for');
  }
});

test('the System page says that it could not load, and then loads', async () => {
  let down = true;
  const page = await open('system', { fails: (path) => down && path === '/api/tree.json' });
  assert.equal(page.said(), page.words.loadFailed);
  down = false;
  page.fire('online');
  await settled();
  assert.ok(page.said().includes(page.words.wake) && !page.said().includes(page.words.loadFailed));
});

test('a browser that keeps nothing says so where the learner is, and aloud', async () => {
  for (const { code } of languages) {
    const page = await open('system', { storage: null, code });
    const { choiceNotKept, wake, quiet } = page.words;
    assert.ok(!page.said().includes(choiceNotKept), `${code}: nothing was chosen yet`);
    await page.press(wake);
    const note = page.document.querySelector('.system-window .system-not-kept');
    assert.equal(note?.textContent, choiceNotKept, code);
    assert.equal(page.document.getElementById('learning-announcer').textContent, choiceNotKept, code);
    assert.equal(page.said().split(choiceNotKept).length - 1, 1, `${code}: once is enough`);
    await page.press(quiet);
    assert.equal(page.said().split(choiceNotKept).length - 1, 1, `${code}: quiet is not kept either`);
  }
});

test('a browser that keeps the choice says nothing of it', async () => {
  const page = await open('system');
  await page.press(page.words.wake);
  assert.equal(page.storage.get(MODE), 'play');
  assert.equal(page.document.querySelector('.system-not-kept'), null);
  assert.ok(!page.said().includes(page.words.choiceNotKept));
});
