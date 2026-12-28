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

test('guides that keep a hot fire going warn of its gas, and say what to do, on the front of the card', () => {
  const gas = { en: /carbon monoxide/i, zh: /一氧化碳/, yue: /一氧化碳/, es: /monóxido de carbono/i };
  // Any one sign is enough. Then somebody moves everyone into clean air, for the
  // one who is poisoned may not be able to walk, and gets medical help now, not
  // later: a gas nobody can smell is no use as a warning without what to do.
  const any = {
    en: /\bor (dizz|sleepy|strange sleepiness|a strange dullness)|either one/,
    zh: /或者(犯困|发晕|困得反常|莫名其妙)|恶心或犯困/,
    yue: /或者(眼瞓|頭暈|莫名其妙)/,
    es: /\bo (le da sueño|sueño|un sueño raro|un mareo|se marea|una torpeza)|cualquiera de los dos/,
  };
  const act = {
    en: /(move everyone into (fresh|clean) air at once|everyone into clean air at once|(get )?everyone outside (now|at once)).*medical help/,
    zh: /(马上把所有人都带(到空气(新鲜|干净)的地方|出屋)|所有人马上到外面去，走不动的就抬出去).*并赶紧就医/,
    yue: /即刻(帶晒所有人(去(空氣新鮮|有乾淨空氣)嘅地方|出屋)|全部人出去外面，行唔到嘅就抬出去).*盡快求醫/,
    es: /(lleva a todos de inmediato al aire (fresco|limpio)|todos al aire limpio de inmediato|todos afuera ya|saca a todos afuera de inmediato).*atención médica/,
  };
  const weaker = {
    en: /everyone (moves|walks)/,
    zh: /再去看医生|所有人(马上|立刻)(到空气|走|出)/,
    yue: /再去睇醫生|全部人(行|出晒)/,
    es: /todos (salgan|se van)/,
  };
  for (const path of [
    'a-home-that-lasts/indoor-hearth',
    'metal/forge-basics',
    'metal/harden-and-temper',
    'metal/make-iron-tools',
    'clay-and-kilns/build-kiln',
    'clay-and-kilns/clay-oven',
    'clay-and-kilns/make-bricks',
    'clay-and-kilns/pit-fire-pottery',
    'everyday-chemistry/burn-lime',
    'everyday-chemistry/melt-glass',
    'fire/bow-drill',
    'fire/cook-on-fire',
    'fire/fire-pit-and-lay',
    'fire/gather-tinder',
    'fire/keep-fire-alive',
    'fire/make-charcoal',
    'fire/pit-oven',
    'fire/spark-fire',
    'metal/bloomery-furnace',
    'metal/smelt-copper',
    'metal/smelt-iron',
    'water-and-wild-food/boil-water',
  ])
    for (const language of languages) {
      const line = front(language, path, 'watch').split('\n').find((text) => gas[language.code].test(text));
      assert.ok(line, `${language.code} ${path}`);
      assert.match(line, any[language.code], `${language.code} ${path}: one sign is enough`);
      assert.match(line, act[language.code], `${language.code} ${path}: says what to do`);
      assert.doesNotMatch(line, weaker[language.code], `${language.code} ${path}: nobody is told to walk, or to go later`);
    }
});

test('help-a-birth never has the womb rubbed while a baby is still inside', () => {
  const order = {
    en: [/heavy bleeding, before or after/, /While a baby is still inside, never rub or press her belly/, /on her left side/, /Once no baby is left inside/, /rub the womb hard/, /baby to the breast/],
    zh: [/大出血，产前产后都算/, /肚子里还有孩子，绝不能揉她的肚子，也绝不能压/, /朝左侧躺/, /肚子里确实没有孩子了/, /把子宫用力揉硬/, /让孩子吸奶/],
    yue: [/流血好犀利，生之前生之後都算/, /入面仲有BB，千祈唔好揉佢個肚，亦都唔好㩒/, /向左邊側身/, /入面真係冇BB喇/, /大力揉個子宮/, /BB擺上胸食奶/],
    es: [/sangrado abundante, antes o después/, /Si todavía hay un bebé adentro, nunca le frotes ni le aprietes la barriga/, /sobre su lado izquierdo/, /Cuando ya no quede ningún bebé adentro/, /frótale fuerte el útero/, /pon al bebé al pecho/],
  };
  const second = { en: /second baby is still inside, do not rub/, zh: /里面还有一个孩子，绝不要揉/, yue: /仲有第二個BB，就唔好揉/, es: /segundo bebé adentro, no frotes/ };
  for (const language of languages) {
    const line = front(language, 'staying-well/help-a-birth', 'watch').split('\n').find((text) => order[language.code][0].test(text));
    const places = order[language.code].map((words) => line.search(words));
    assert.ok(places.every((place) => place >= 0), `${language.code}: a part is missing (${places})`);
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${language.code}: the warning comes before the rubbing`);
    assert.match(front(language, 'staying-well/help-a-birth', 'steps'), second[language.code], `${language.code}: step 12 checks for a second baby`);
  }
});

test('help-a-birth has one rule for rubbing: no baby left inside, whether the afterbirth is out or not', () => {
  const steps = {
    en: [/never rub or press her belly while a baby is still inside her/, /Once no baby is left inside, this changes\. If she bleeds heavily then, rubbing her belly is what can save her life/, /If no baby is left inside and she bleeds heavily, rub her womb at once, as shown below, even if the afterbirth is not out yet/],
    zh: [/孩子还在她肚子里的时候，绝不能揉她的肚子，也绝不能压/, /肚子里确实没有孩子了，就不一样了。那时候她要是大出血，揉她的肚子就是能救她命的事/, /要是里面确实没有孩子了，她又在大出血，就马上照下面说的揉子宫，胎盘还没出来也要揉/],
    yue: [/千祈唔好喺BB仲喺佢身體入面嗰陣揉佢個肚，亦都唔好㩒/, /入面真係冇BB喇，就唔同講法。嗰陣佢如果流血好犀利，揉佢個肚就係可以救佢命嗰樣嘢/, /如果入面真係冇BB，而佢流血好犀利，就即刻照下面講嘅揉個子宮，胎盤未出都要揉/],
    es: [/nunca le frotes ni le aprietes la barriga mientras todavía haya un bebé adentro/, /Cuando ya no quede ningún bebé adentro, esto cambia\. Si entonces tiene un sangrado abundante, frotarle la barriga es lo que puede salvarle la vida/, /Si ya no queda ningún bebé adentro y tiene un sangrado abundante, frótale el útero de inmediato, como se explica abajo, aunque la placenta no haya salido todavía/],
  };
  const watch = { en: /rubbing the womb to stop the bleeding \*\*once no baby is left inside\*\*/, zh: /\*\*肚子里确实没有孩子了\*\*之后，为了止血去揉子宫/, yue: /\*\*入面真係冇BB\*\*之後，為咗止血揉個子宮/, es: /frotar el útero para parar el sangrado \*\*cuando ya no queda ningún bebé adentro\*\*/ };
  // The older rule, that rubbing has to wait until the womb is empty.
  const older = { en: /empty\*{0,2} womb|womb is empty/, zh: /子宫(是不是空|确实空)|空了的/, yue: /子宮(係咪|真係)空|空咗嘅/, es: /útero (ya esté |está |\*\*)vac[ií]o/ };
  for (const language of languages) {
    const text = front(language, 'staying-well/help-a-birth', 'steps');
    for (const words of steps[language.code]) assert.match(text, words, language.code);
    const warnings = front(language, 'staying-well/help-a-birth', 'watch');
    assert.match(warnings, watch[language.code], language.code);
    assert.doesNotMatch(text + warnings, older[language.code], `${language.code}: rubbing does not wait for the afterbirth`);
  }
});

test('any one sign is enough to take a burn to a doctor', () => {
  const any = { en: /a burn with any one of these:/, zh: /烧伤，下面只要占一条：/, yue: /燒傷，下面有一樣就算：/, es: /una quemadura con cualquiera de estas cosas:/ };
  for (const language of languages)
    assert.match(front(language, 'staying-well/when-to-get-help', 'steps'), any[language.code], language.code);
});

test('the tight band goes 5 to 7 cm from the wound, on the side nearer the body, never on a joint', () => {
  const band = {
    en: /5 to 7 centimeters above the wound, on the side nearer the body, and never over a joint/,
    zh: /伤口靠近身体的那一边，离伤口 5 到 7 厘米，绝不能缠在关节上/,
    yue: /離傷口 5 至 7 厘米、近身體嗰邊，千祈唔好紮喺關節上面/,
    es: /de 5 a 7 centímetros más arriba de la herida, del lado del cuerpo, y nunca sobre una articulación/,
  };
  for (const language of languages)
    assert.match(front(language, 'staying-well/treat-cuts', 'steps'), band[language.code], language.code);
});
