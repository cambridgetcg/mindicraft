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

test('the tight band is for a limb that still pours however hard you press, and then at once, not after ten minutes', () => {
  const when = {
    en: /only for an arm or leg that still pours blood however hard you press\. Then put it on at once, and do not wait out the ten minutes of step 3/,
    zh: /只有胳膊或腿，而且怎么用力压，血还是往外涌，才用这一招。到了这一步就马上绑，别等第 3 步那十分钟/,
    yue: /淨係隻手或者隻腳點大力撳都仲湧血，先好用呢招。到咗呢步就即刻紮，唔好等第 3 步嗰十分鐘/,
    es: /solo para un brazo o una pierna que sigue soltando sangre a chorros por más fuerte que presiones\. Entonces pónsela de inmediato, sin esperar los diez minutos del paso 3/,
  };
  const time = { en: /Note the time, don't loosen it/, zh: /记下时间，不要松开/, yue: /記低幾點開始紮，唔好鬆開/, es: /Anota la hora, no lo aflojes/ };
  // Blood that pours is a danger sign by itself, wherever the ten minutes are named.
  const pours = { en: /pours or spurts/, zh: /血往外涌或往外喷/, yue: /啲血湧出嚟或者噴出嚟/, es: /brota o sale a chorros/ };
  const there = {
    en: /An arm or leg that still pours blood however hard you press needs a tight band at once/,
    zh: /胳膊或腿上的伤，怎么用力压，血还是往外涌，就马上用布条绑紧/,
    yue: /如果傷咗手或者腳，點大力撳都仲湧血，就即刻用布條紮實/,
    es: /Un brazo o una pierna que sigue soltando sangre a chorros por más fuerte que presiones necesita de inmediato una tira bien apretada/,
  };
  const ten = { en: /ten full minutes/, zh: /整整十分钟/, yue: /足足十分鐘/, es: /diez minutos completos/ };
  for (const language of languages) {
    const { code } = language;
    const steps = front(language, 'staying-well/treat-cuts', 'steps').split(/^(?=\d\. )/m);
    const [second, third] = ['2. ', '3. '].map((number) => steps.find((step) => step.startsWith(number)));
    assert.match(second, when[code], `${code}: under the step about blood that pours`);
    assert.match(second, time[code], code);
    assert.doesNotMatch(third, time[code], `${code}: not under the ten minutes`);
    const signs = front(language, 'staying-well/when-to-get-help', 'steps').split('\n').find((line) => ten[code].test(line));
    const warning = front(language, 'staying-well/treat-cuts', 'watch').split('\n').find((line) => ten[code].test(line));
    assert.match(signs, there[code], `${code}: when-to-get-help`);
    for (const line of [signs, warning]) assert.ok(line.search(pours[code]) >= 0 && line.search(pours[code]) < line.search(ten[code]), `${code}: pouring blood is named before the ten minutes`);
  }
});

// Held face down with the head low, five blows, five pushes on the chest, and
// never the belly. Both thumbs is what the Resuscitation Council UK and the
// European Resuscitation Council say in their 2025 guidelines, the heel of one
// hand what the American Heart Association says. All three left two fingers.
test('a choking baby is held head low, and gets five blows and five pushes on the chest, never the belly', () => {
  const baby = {
    en: [/Choking, a baby under one year, cannot cry or cough/, /face down along your forearm/, /head lower than the body and held in your hand/, /five firm blows between the shoulder blades/, /face up on your lap/, /five times in the middle of the chest/, /both thumbs, your hands around the chest, or with the heel of one hand/, /five and five, until it clears/, /Never press a baby's belly/],
    zh: [/不满一岁的婴儿噎住了，哭不出声，也咳不出来/, /脸朝下趴在你的小臂上/, /头要比身子低，用手把头托稳/, /两块肩胛骨中间拍五下/, /脸朝上放在你腿上/, /胸口正中又快又有力地按五下/, /两手环抱他的胸，用两个大拇指按；或者用一只手的掌根按/, /轮流做，直到东西出来/, /绝不能压婴儿的肚子/],
    yue: [/一歲以下嘅BB哽親，喊唔出聲又咳唔出/, /面向下放喺你前臂上面/, /個頭要低過個身，用手托實個頭/, /兩塊肩胛骨中間拍五下/, /面向上放喺你大髀上面/, /心口正中又快又夠力咁㩒五下/, /兩隻手圍住佢個胸，用兩隻手指公㩒；或者用一隻手嘅掌根㩒/, /輪住做，做到嗰嚿嘢出返嚟為止/, /千祈唔好㩒BB個肚/],
    es: [/Se atraganta un bebé de menos de un año, y no puede llorar ni toser/, /boca abajo a lo largo de tu antebrazo/, /la cabeza más baja que el cuerpo y sostenida con tu mano/, /Cinco golpes firmes entre los omóplatos/, /boca arriba sobre tus piernas/, /cinco empujones secos en el centro del pecho/, /los dos pulgares, rodeándole el pecho con las manos, o con el talón de una mano/, /cinco y cinco, hasta que salga/, /Nunca le aprietes la barriga a un bebé/],
  };
  const limp = {
    en: [/goes limp while choking/, /Push a baby's chest as above, with both thumbs or the heel of one hand/, /two small breaths after every thirty pushes/],
    zh: [/噎着噎着，人软了下去/, /婴儿的胸口照上面说的按，用两个大拇指或者一只手的掌根/, /每按三十下，就轻轻吹两口气/],
    yue: [/哽哽下，成個人軟晒/, /BB個心口就照上面講嘅㩒，用兩隻手指公或者一隻手嘅掌根/, /每㩒三十下，就輕輕吹兩啖氣/],
    es: [/se queda flojo mientras se atraganta/, /A un bebé, empújale el pecho como arriba, con los dos pulgares o el talón de una mano/, /cada treinta empujones, dos soplos suaves/],
  };
  const fingers = { en: /two fingers/, zh: /两根手指/, yue: /兩隻手指(?!公)/, es: /dos dedos/ };
  for (const language of languages) {
    const { code } = language;
    const lines = front(language, 'staying-well/when-to-get-help', 'steps').split('\n');
    const line = lines.find((text) => baby[code][0].test(text));
    assert.ok(line, `${code}: a line of its own for a baby`);
    const places = baby[code].map((words) => line.search(words));
    assert.ok(places.every((place) => place >= 0), `${code}: a part is missing (${places})`);
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${code}: in the order they are done`);
    const next = lines.find((text) => limp[code][0].test(text));
    for (const words of limp[code]) assert.match(next ?? '', words, code);
    assert.doesNotMatch(lines.join('\n'), fingers[code], `${code}: two fingers do not press deep enough`);
  }
});

// Each part in the order it is done. Resuscitation Council UK 2025, NHS and
// American Red Cross for the arms, the fist, the cough and the doctor; the
// American Heart Association's 2025 algorithm for chest pulls in pregnancy.
const inOrder = (line, parts, what) => {
  assert.ok(line, `${what}: the line is there`);
  const places = parts.map((words) => line.search(words));
  assert.ok(places.every((place) => place >= 0), `${what}: a part is missing (${places})`);
  assert.deepEqual(places, [...places].sort((a, b) => a - b), `${what}: in order`);
};
const signOf = (language, words) => front(language, 'staying-well/when-to-get-help', 'steps').split('\n').find((text) => words.test(text));

test('choking over one year old: arms round them, fist above the navel, and never the belly of a pregnant woman', () => {
  const pulls = {
    en: [/Choking, over one year old, cannot cough or speak/, /Five hard blows between the shoulder blades/, /put your arms around them from behind/, /your fist just above the navel and your other hand over it/, /five sharp pulls in and up/, /five and five, until it clears/, /If she is plainly pregnant, or the belly is too big for your arms, pull straight back on the middle of the chest, never the belly/],
    zh: [/一岁以上的人噎住了，咳不出来，也说不了话/, /两块肩胛骨中间用力拍五下/, /从背后抱住他/, /一只手握成拳头，顶在肚脐上面一点的地方，另一只手包住拳头/, /往里、往上猛拉五下/, /轮流做，直到东西出来/, /看得出怀着孕的，或者肚子太大、你抱不拢的，要在胸口正中直直往后猛拉，绝不能勒肚子/],
    yue: [/一歲以上嘅人哽親，咳唔出又講唔到嘢/, /兩塊肩胛骨中間大力拍背五下/, /由後面攬住佢/, /一隻手揸實拳頭，頂住肚臍上面少少嘅位，另一隻手包住個拳頭/, /大力向入向上抽五下/, /輪住做，做到嗰嚿嘢出返嚟為止/, /睇得出懷咗孕嘅，或者個肚太大、你攬唔晒嘅，要喺心口正中大力直直向後抽，千祈唔好抽個肚/],
    es: [/alguien de más de un año, y no puede toser ni hablar/, /Cinco golpes fuertes entre los omóplatos/, /abrázalo por detrás/, /con el puño justo por encima del ombligo y la otra mano sobre el puño/, /cinco tirones fuertes hacia adentro y hacia arriba/, /cinco y cinco, hasta que salga/, /Si se le nota el embarazo, o si no alcanzas a rodearle la barriga con los brazos, da los tirones rectos hacia atrás, sobre el centro del pecho, nunca sobre la barriga/],
  };
  const first = {
    en: [/Breathing trouble/, /the people there have to act, as below, while someone calls for help/, /still coughs loudly, let them cough, and do not leave them/, /If the cough is weak or silent, do not wait: start the blows below/, /If you had to act, they must see a doctor afterwards, even if the thing has come out/],
    zh: [/呼吸出问题/, /马上照下面的做，同时叫人去打电话求助/, /还能大声咳的，就让他咳，别离开他/, /咳得没力气，或者咳不出声，就别等，马上照下面的拍背/, /用过下面这些办法的，过后就算东西已经出来了，也一定要去看医生/],
    yue: [/唞氣有問題/, /即刻照下面嘅做，同時叫人打電話求救/, /仲咳得大聲嘅，就由得佢咳，唔好行開/, /咳得冇力，或者咳唔出聲，就唔好等，即刻照下面嘅拍背/, /用過下面呢啲方法嘅，之後就算嗰嚿嘢已經出返嚟，都一定要去睇醫生/],
    es: [/Problemas para respirar/, /tienen que actuar, como sigue, mientras alguien llama para pedir ayuda/, /todavía tose con fuerza, déjalo toser y no te apartes de su lado/, /Si la tos es débil o no suena, no esperes: empieza con los golpes/, /Si hubo que actuar, después tiene que verlo un médico, aunque ya haya salido lo que se atoró/],
  };
  for (const language of languages)
    for (const parts of [first[language.code], pulls[language.code]]) inOrder(signOf(language, parts[0]), parts, `${language.code} ${parts[0]}`);
});

test('gasps are not breathing, and before a breath the mouth is looked into and the head goes back', () => {
  const breath = {
    en: [/Does not respond, and is not breathing or only gasps; or goes limp/, /two small breaths after every thirty pushes, just enough to lift the chest/, /Before you blow, look in the mouth and take out only what you can see/, /never feel around blindly with a finger/, /Then tip the head back and lift the chin/, /a baby's only a little, face straight up/, /Blow into a baby's mouth and nose together/, /pinch a child's nose shut/],
    zh: [/叫不醒，也不喘气，或者只是隔一会儿才抽一口气；或者/, /每按三十下，就轻轻吹两口气，看到胸口刚刚起来就够了/, /吹气之前，先看看他嘴里：只拿掉看得见的东西，绝不能用手指盲目去掏/, /再让他的头往后仰，托起下巴/, /婴儿只要稍微仰一点，脸朝正上方/, /用嘴把他的嘴和鼻子一起罩住/, /给小孩吹气，要捏紧他的鼻子/],
    yue: [/嗌極冇反應，又冇呼吸，或者淨係隔一陣先抽一啖氣；或者/, /每㩒三十下，就輕輕吹兩啖氣，見到心口啱啱升起就夠/, /吹氣之前，先睇吓佢個口入面：淨係攞走睇得見嘅嘢，千祈唔好用手指盲咁撩/, /跟住將佢個頭向後仰，托高下巴/, /BB就仰少少，塊面向正上方/, /用個口冚住佢個口同個鼻/, /幫細路吹氣，要捏實佢個鼻/],
    es: [/No responde, y no respira o solo da boqueadas; o se queda flojo/, /cada treinta empujones, dos soplos suaves, lo justo para que suba el pecho/, /Antes de soplar, mírale dentro de la boca y saca solo lo que puedas ver; nunca metas los dedos a ciegas/, /Luego échale la cabeza hacia atrás y levántale el mentón/, /a un bebé, solo un poco, hasta que la cara mire recto hacia arriba/, /sóplale en la boca y la nariz a la vez/, /a un niño, ciérrale la nariz con los dedos/],
  };
  for (const language of languages) inOrder(signOf(language, breath[language.code][0]), breath[language.code], language.code);
});

test('someone who will not wake but breathes lies on their side, in every language', () => {
  const side = {
    en: [/Not truly awake/, /will not wake but breathe normally, lay them on their side, head tipped a little back, and keep watching their breathing/, /After a bad fall or blow, turn them only if they vomit or cannot breathe freely/],
    zh: [/人不真正清醒/, /叫不醒但呼吸正常的，让他侧着躺，头稍微往后仰，一直看着他的呼吸/, /只有在他呕吐或者喘气不顺的时候，才这样翻他/],
    yue: [/人唔係真係醒/, /嗌唔醒但係唞氣正常嘅，就將佢反去側身瞓，個頭向後仰少少，一路睇住佢唞氣/, /淨係喺佢嘔緊或者唞氣唔順嗰陣，先好咁樣反佢/],
    es: [/No estar despierto de verdad/, /respira con normalidad, acuéstalo de lado, con la cabeza un poco hacia atrás, y no dejes de vigilar su respiración/, /gíralo solo si vomita o no puede respirar bien/],
  };
  for (const language of languages) inOrder(signOf(language, side[language.code][0]), side[language.code], language.code);
});

test('the line about blood that pours says to press, and what to do with a thing stuck in it, in every language', () => {
  const press = {
    en: [/Blood that pours or spurts/, /get help now, and keep pressing/, /press on each side, not on it, and do not pull it out/],
    zh: [/血往外涌或往外喷/, /马上求助，一直用力压住伤口，手别松开/, /就压它的两边，别压在它上面，也别拔出来/],
    yue: [/啲血湧出嚟或者噴出嚟/, /即刻搵人幫手，一路撳住，唔好鬆手/, /就撳佢兩邊，唔好撳正佢，亦唔好拔出嚟/],
    es: [/Sangre que brota o sale a chorros/, /pide ayuda ya, sin dejar de presionar/, /presiona a cada lado, no encima, y no lo saques/],
  };
  for (const language of languages) inOrder(signOf(language, press[language.code][0]), press[language.code], language.code);
});
