import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { marked } from '../guide/node_modules/marked/lib/marked.esm.js';
import { numberSteps, splitFieldCard } from '../guide/field-card.mjs';

// Warnings that must read the same wherever a reader meets them. Each one was
// once missing, or different, in some guide or some language.
const guideUrl = (path) => new URL(`../guide/${path}`, import.meta.url);
const languages = JSON.parse(readFileSync(guideUrl('langs.json'), 'utf8')).languages;
const cardOf = (language, path) => {
  const raw = readFileSync(guideUrl(`content/${language.code}/${path}.md`), 'utf8');
  return splitFieldCard(raw.replace(/^---\n[\s\S]*?\n---\n/, ''), language.strings.fieldCard.headings);
};
const front = (language, path, kind) => cardOf(language, path).front.find((s) => s.kind === kind).markdown;
const leadsOf = (language, path) => numberSteps(marked.parse(front(language, path, 'steps'))).leads;

test('guides opened in a hurry list their steps at a glance in every language', () => {
  for (const path of [
    'staying-well/treat-cuts',
    'staying-well/when-to-get-help',
    'staying-well/burns-breaks-sprains',
    'staying-well/help-a-birth',
    'staying-well/dig-a-latrine',
    'fire/fire-pit-and-lay',
    'everyday-chemistry/ash-lye',
    'clay-and-kilns/cook-in-pots',
  ])
    for (const language of languages) assert.ok(leadsOf(language, path), `${language.code} ${path} shows no glance`);
});

test('treat-cuts leads with pressure beside a stuck object, then help, then ten minutes', () => {
  const order = {
    en: [/^Press hard.*stuck.*each side, not on it/, /pours or spurts, get help now/, /ten full minutes/],
    zh: [/用力压住.*扎着东西.*两边/, /马上求助/, /十分钟/],
    yue: [/大力撳住.*插住.*兩邊/, /即刻搵人幫手/, /十分鐘/],
    es: [/^Presiona fuerte.*clavado.*a cada lado, no encima/, /a chorros, pide ayuda ya/, /diez minutos completos/],
  };
  for (const language of languages) {
    const leads = leadsOf(language, 'staying-well/treat-cuts');
    assert.ok(leads.every((lead) => lead.whole), `${language.code}: a treat-cuts headline is cut short`);
    order[language.code].forEach((words, i) => assert.match(leads[i].html, words));
  }
});

test('when-to-get-help says to call the emergency number in the step headline', () => {
  const words = { en: /call the local emergency number/, zh: /打当地的急救电话/, yue: /打當地嘅緊急電話/, es: /llama de inmediato al número de emergencias/ };
  for (const language of languages)
    assert.match(leadsOf(language, 'staying-well/when-to-get-help')[2].html, words[language.code]);
});

test('lye and lime get the same rinse in every guide that can splash them', () => {
  const eye = { en: /thirty minutes/, zh: /三十分钟/, yue: /三十分鐘/, es: /treinta minutos/ };
  const skin = { en: /about an hour/, zh: /大约一个小时/, yue: /大約一個鐘/, es: /más o menos una hora/ };
  for (const path of [
    'everyday-chemistry/ash-lye',
    'everyday-chemistry/burn-lime',
    'everyday-chemistry/lime-mortar',
    'everyday-chemistry/make-soap',
    'everyday-chemistry/melt-glass',
    'everyday-chemistry/tan-hides',
    'counting-and-writing/make-paper',
  ])
    for (const language of languages) {
      const watch = front(language, path, 'watch');
      assert.match(watch, eye[language.code], `${language.code} ${path}: eyes`);
      assert.match(watch, skin[language.code], `${language.code} ${path}: skin`);
    }
});

test('guides that keep a hot fire going warn of its gas on the front of the card', () => {
  const gas = { en: /carbon monoxide/i, zh: /一氧化碳/, yue: /一氧化碳/, es: /monóxido de carbono/i };
  for (const path of [
    'a-home-that-lasts/indoor-hearth',
    'metal/forge-basics',
    'metal/harden-and-temper',
    'metal/make-iron-tools',
    'clay-and-kilns/build-kiln',
    'clay-and-kilns/clay-oven',
    'clay-and-kilns/make-bricks',
    'clay-and-kilns/pit-fire-pottery',
  ])
    for (const language of languages)
      assert.match(front(language, path, 'watch'), gas[language.code], `${language.code} ${path}`);
});
