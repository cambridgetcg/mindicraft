// The lines in the water, food, animal and shelter guides that keep people
// alive. Each must stand on the front of the field card, in every language,
// because the front is what people print and carry. A failure here means a
// warning was moved, softened or lost: read the guide before changing the test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { marked } from '../guide/node_modules/marked/lib/marked.esm.js';
import { numberSteps, splitFieldCard } from '../guide/field-card.mjs';

const read = (path) => readFileSync(new URL(`../guide/${path}`, import.meta.url), 'utf8');
const { languages } = JSON.parse(read('langs.json'));
const tree = JSON.parse(read('tree.json'));
const textOf = (html) => html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

function card(code, guide) {
  const { headings } = languages.find((language) => language.code === code).strings.fieldCard;
  const body = read(`content/${code}/${guide}.md`).match(/^---\n[\s\S]*?\n---\n?([\s\S]*)$/)[1];
  const { intro, front } = splitFieldCard(body, headings);
  const section = (kind) => marked.parse(front.find((s) => s.kind === kind).markdown);
  return {
    front: textOf(marked.parse(intro) + front.map((s) => marked.parse(s.markdown)).join('')),
    warnings: section('watch').split('<li>').slice(1).map(textOf),
    leads: numberSteps(section('steps')).leads?.map(({ html }) => textOf(html)),
  };
}

// [what must be on the front, guide, { language: every pattern that must match }]
const ON_THE_FRONT = [
  ['coals and stoves indoors give off carbon monoxide', 'water-and-wild-food/boil-water', {
    en: [/Never burn charcoal/, /indoors or in a tent/, /carbon monoxide/, /everyone outside/],
    zh: [/绝不要在屋里或帐篷里生炭火/, /一氧化碳/, /所有人马上到外面去/],
    yue: [/千祈唔好喺屋入面或者帳篷入面生炭火/, /一氧化碳/, /全部人出去外面/],
    es: [/Nunca quemes carbón/, /dentro de casa ni en una carpa o tienda de campaña/, /monóxido de carbono/, /saca a todos afuera/],
  }],
  ['no fire inside a debris hut', 'first-night/debris-hut', {
    en: [/No fire, stove, or candle inside/, /carbon monoxide/],
    zh: [/里面绝不能生火/, /一氧化碳/],
    yue: [/入面千祈唔好生火/, /一氧化碳/],
    es: [/Nada de fuego, estufa ni vela adentro/, /monóxido de carbono/],
  }],
  ['cooking does not remove shellfish poison', 'water-and-wild-food/small-sure-protein', {
    en: [/Cooking does not destroy it/, /the water can be clear/, /Tingling lips or tongue/],
    zh: [/这种毒煮不掉/, /水也可能是清的/, /嘴唇或舌头发麻/],
    yue: [/煮極都消滅唔到呢種毒/, /啲水都可以好清/, /嘴唇或者條脷痺/],
    es: [/Cocinarlos no lo destruye/, /el agua puede estar clara/, /hormigueo en los labios o la lengua/],
  }],
  ['suspected poisoning: no vomiting, no food, no drink', 'water-and-wild-food/forage-safely', {
    en: [/Do not make them vomit/, /nothing to eat or drink/],
    zh: [/别催吐/, /别给吃的，也别给喝的/],
    yue: [/唔好扣喉/, /唔好俾嘢佢食，亦唔好俾嘢佢飲/],
    es: [/No la hagas vomitar/, /nada de comer ni de beber/],
  }],
  ['drying does not kill worms; meat is boiled first', 'keeping-food/dry-food', {
    en: [/Drying does not kill the worms/, /boil the meat strips for five minutes/, /6 mm/],
    zh: [/晒干杀不死肉和鱼里的寄生虫/, /再滚五分钟/, /6 毫米/],
    yue: [/曬乾殺唔死肉同魚入面嘅寄生蟲/, /再滾五分鐘/, /6 毫米/],
    es: [/Secar no mata los parásitos/, /hierve las tiras de carne cinco minutos/, /6 mm/],
  }],
  ['salt and smoke do not kill worms; meat is boiled first', 'keeping-food/smoke-food', {
    en: [/Salt and smoke do not kill the worms/, /Boil the meat for five minutes/, /6 mm/],
    zh: [/盐和烟杀不死肉和鱼里的寄生虫/, /再滚五分钟/, /6 毫米/],
    yue: [/鹽同煙殺唔死肉同魚入面嘅寄生蟲/, /再滾五分鐘/, /6 毫米/],
    es: [/La sal y el humo no matan los parásitos/, /Hierve la carne cinco minutos/, /6 mm/],
  }],
  ['homemade vinegar does not preserve food', 'keeping-food/make-vinegar', {
    en: [/Do not use homemade vinegar to preserve food/, /5% acidity/],
    zh: [/别用自己酿的醋来保存食物/, /酸度 5%/],
    yue: [/唔好用自己整嘅醋嚟保存食物/, /酸度 5%/],
    es: [/No uses vinagre casero para conservar comida/, /5% de acidez/],
  }],
  ['a rabies bite: wash 15 minutes, care at once', 'keeping-animals/animal-health', {
    en: [/rabies/, /soap and water for 15 minutes/, /medical care at once/],
    zh: [/狂犬病/, /肥皂和水冲洗伤口 15 分钟/, /赶紧就医/],
    yue: [/狂犬病/, /番梘同水沖洗傷口 15 分鐘/, /盡快求醫/],
    es: [/rabia/, /agua y jabón durante 15 minutos/, /atención médica de inmediato/],
  }],
  ['pregnant people keep away from birthing goats', 'keeping-animals/keep-goats', {
    en: [/Anyone pregnant must stay away from the birth/],
    zh: [/孕妇要离产羔的地方/],
    yue: [/懷孕嘅人要遠離生緊仔嘅羊/],
    es: [/Cualquier persona embarazada debe mantenerse lejos del parto/],
  }],
];

for (const [what, guide, patterns] of ON_THE_FRONT)
  test(`on the front in every language: ${what}`, () => {
    for (const { code } of languages) {
      const { front } = card(code, guide);
      assert.ok(patterns[code], `${code}: no pattern for ${guide}`);
      for (const pattern of patterns[code]) assert.match(front, pattern, `${code} ${guide}`);
    }
  });

test('boil-water: the headline alone gives both times, and the carbon monoxide warning comes first', () => {
  const minutes = { en: /one full minute.*three minutes/, zh: /整整一分钟.*三分钟/, yue: /足足一分鐘.*三分鐘/, es: /un minuto entero.*tres minutos/ };
  for (const { code } of languages) {
    const { leads, warnings } = card(code, 'water-and-wild-food/boil-water');
    assert.match(leads[3], minutes[code], code);
    // Spanish writes four-digit numbers without a comma, which there can mean a decimal.
    assert.match(leads[3], code === 'es' ? /2000.*6500/ : /2,000.*6,500/, code);
    assert.match(warnings[0], /carbon monoxide|一氧化碳|monóxido de carbono/, code);
  }
});

test('raw milk: the three guides agree that boiling once, and not souring, makes it safe', () => {
  const boil = { en: /boil/i, zh: /煮/, yue: /煲/, es: /hervor/i };
  const notSafe = {
    en: /does not make raw milk safe/, zh: /不能让生奶变安全/, yue: /唔會令生奶變安全/, es: /no vuelve segura la leche cruda/,
  };
  const animalHealth = {
    en: /Boil raw milk once before anyone drinks it/, zh: /生奶要煮开一次，人才能喝/,
    yue: /生奶要煲滾一次先好飲/, es: /Dale un hervor a la leche cruda antes de que alguien la beba/,
  };
  const pregnancy = { en: /pregnant/, zh: /孕妇/, yue: /孕婦/, es: /embarazada/ };
  for (const { code } of languages) {
    const milk = card(code, 'keeping-animals/milk-an-animal');
    assert.match(milk.leads[7], boil[code], `${code}: the milking headline says to boil`);
    assert.match(milk.front, notSafe[code], code);
    const cheese = card(code, 'keeping-animals/butter-and-cheese');
    assert.match(cheese.leads[1], boil[code], `${code}: the cream headline says to boil`);
    assert.match(cheese.leads[6], boil[code], `${code}: the cheese headline says to boil`);
    assert.match(cheese.warnings[0], pregnancy[code], code);
    assert.match(card(code, 'keeping-animals/animal-health').front, animalHealth[code], code);
  }
});

test('the vinegar and cheese summaries match tree.json, and promise nothing the guides take back', () => {
  const takenBack = { 'make-vinegar': /keeping food|preserv/, 'butter-and-cheese': /let milk sour/ };
  for (const domain of tree.domains)
    for (const { slug, summary } of domain.guides.filter((guide) => takenBack[guide.slug])) {
      assert.equal(read(`content/en/${domain.key}/${slug}.md`).match(/^summary: (.*)$/m)[1], summary, slug);
      assert.doesNotMatch(summary, takenBack[slug], slug);
    }
});
