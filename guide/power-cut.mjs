// Power cut at home: one emergency page in four languages, outside the tree.
//
// guide/power-cut.json holds the words and guide/power-cut-review.json says
// which exact bytes a person signed, and until when. openPowerCut() compares
// the two on the day of the build. Without a signature that fits, it answers
// "closed" and why, and the build leaves the page, its data and every link to
// it out. It never throws: a power-cut page that is not ready must not stop
// wildfire help or the rest of the book.

import { createHash } from 'node:crypto';

import { POWER_CUT_MARK } from './xenia-worker.js';

export const POWER_CUT_FILES = Object.freeze({ source: 'power-cut.json', receipt: 'power-cut-review.json' });
export const POWER_CUT_LANGUAGES = Object.freeze(['en', 'zh', 'yue', 'es']);
export const POWER_CUT_SOURCE_AGE_DAYS = 31;
export const POWER_CUT_REVIEW = Object.freeze({
  schema_version: 'mindicraft.power-cut-review/1',
  scope:
    'A person read these exact power-cut source bytes and signed them. Without a signature that fits and has not run out, the book is built without this page, its data and every link to it.',
});
const SCHEMA_VERSION = 'mindicraft.power-cut/1';
const MAX_SOURCE_BYTES = 192 * 1024;
const MAX_REVIEW_WINDOW_DAYS = 62;
const DAY_MS = 86_400_000;
const SAFE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const PAGE_DATE = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u;
const LOCAL_NAMES = ['zh', 'yue'];
// The longest line. Spanish needs more letters for the same orders.
const LONGEST = { en: 420, zh: 420, yue: 420, es: 520 };

const fail = (message) => {
  throw new Error(message);
};

// ---------- what the edition must keep ----------
// The receipt already pins every byte. These rules are for whoever edits the
// words next: they stop a change that would take the safety out of them.

// The four boxes and the parts stay in this order, and so do their lines.
const BOXES = {
  ill: ['signs', 'door', 'cannot-move', 'cold-outside'],
  gas: ['who', 'air'],
  machine: ['say'],
  cable: ['tower', 'hurt', 'car', 'who'],
};
// "Never use a barbecue …" is printed after this line of the first box.
const NEVER_AFTER = 'signs';
// From the day after the review ran out a notice stands after this box, not above
// it: getting out, and what never to use indoors, stay on the first screen of a
// small phone.
const NOTICE_AFTER = 'ill';
// Cold, heat and fumes look alike: in both parts the line about fumes comes
// before every line that would keep an ill person indoors.
const PARTS = {
  'first-minutes': ['hot-things-off', 'unplug', 'one-lamp', 'neighbours-light', 'switch-box', 'write-time', 'tell-company', 'home-phone', 'phone-low-power'],
  'first-hours': ['keep-shut', 'fridge-food', 'freezer-food', 'never-taste', 'cook-outdoors', 'generator', 'fill-bottles', 'boil-water', 'light', 'baby-milk', 'alone', 'check-neighbours'],
  cold: ['one-room', 'layers', 'no-burning', 'indoor-fire', 'baby-sleep', 'baby-sofa', 'fumes-first', 'too-cold', 'too-cold-wait', 'go-where-power'],
  heat: ['coolest-room', 'drink', 'fumes-first', 'too-hot', 'heatstroke', 'heatstroke-wait', 'go-where-cool'],
  'phone-car': ['save-phone', 'no-signal', 'news', 'car-charge', 'car-air', 'car-snow'],
  medicine: ['oxygen', 'other-machine', 'dialysis', 'fridge-medicine', 'ask-pharmacist', 'lift', 'stairlift'],
  'power-back': ['warmth-first', 'others-wait', 'burning-smell', 'fire', 'machine-settings', 'food-check'],
};
const SAY = ['monoxide', 'gas', 'machine', 'cable'];
const PLACES = [
  'great-britain', 'northern-ireland', 'ireland', 'united-states', 'canada', 'australia', 'new-zealand',
  'singapore', 'hong-kong', 'macau', 'taiwan', 'mainland-china', 'spain', 'mexico',
];
const WORDS = [
  'call', 'elsewhere', 'all_numbers', 'on_this_page', 'say', 'numbers', 'numbers_note', 'danger', 'power', 'gas',
  'poison', 'read_on', 'sources_here', 'step', 'sources', 'opened', 'page_date', 'no_page_date', 'by_tool', 'reviewed', 'past',
  'carry', 'plain_text', 'data', 'mistake',
];
const SLOTS = { step: ['{n}'], opened: ['{date}'], page_date: ['{date}'], reviewed: ['{reviewed}', '{due}'], past: ['{due}'] };
const USES = ['danger', 'power', 'gas', 'poison'];
const READ = ['page', 'page-lines-joined', 'reading-tool', 'person'];
const DATED_BY = ['page', 'review-line', 'file', 'address', 'none'];
export const POWER_CUT_CONFIRMERS = Object.freeze(['clinician', 'electrician', 'gas-engineer']);

// Words a life may hang on, in each language. A line may say more, never less.
const MUST_SAY = {
  'boxes.ill.now': {
    en: ['Get everyone outside now', 'from outside', 'Do not go back in'],
    zh: ['所有人马上到屋外', '到了外面再打急救电话', '不要再进屋'],
    yue: ['所有人即刻出去屋外', '去到外面先打緊急電話', '唔好返入去'],
    es: ['Salgan todos al aire libre ahora', 'desde fuera', 'No vuelvan a entrar'],
  },
  'boxes.ill.signs': {
    en: ['someone you cannot wake', 'carbon monoxide'],
    zh: ['有人叫不醒', '一氧化碳'],
    yue: ['有人叫唔醒', '一氧化碳'],
    es: ['alguien que no despierta', 'monóxido de carbono'],
  },
  'boxes.ill.cannot-move': {
    en: ['open doors and windows', 'get out yourself', 'tell the emergency number where they are'],
    zh: ['打开门窗', '自己马上出去', '打急救电话', '在屋里什么位置'],
    yue: ['打開門窗', '自己即刻出去', '打緊急電話', '喺屋入面邊度'],
    es: ['abre puertas y ventanas', 'sal tú', 'di a emergencias dónde está'],
  },
  'boxes.ill.cold-outside': {
    en: ['neighbour’s home', 'not from yours'],
    zh: ['邻居家', '不要留在自己家'],
    yue: ['鄰居屋企', '唔好留喺自己屋企'],
    es: ['la casa de un vecino', 'no desde la tuya'],
  },
  'boxes.gas.now': {
    en: ['No flame', 'Do not touch any switch', 'Get everyone outside', 'call from there'],
    zh: ['不要有明火', '不要碰任何开关', '所有人先到屋外', '再在那里打电话'],
    yue: ['唔好有明火', '唔好掂任何開關', '所有人出去屋外', '去到外面先打電話'],
    es: ['Nada de fuego', 'No toques ningún interruptor', 'Salgan todos', 'llama desde fuera'],
  },
  'boxes.machine.now': {
    en: ['backup now', 'emergency number at once', 'No backup, or it fails: call now'],
    zh: ['马上换上备用', '立刻打急救电话', '现在就打'],
    yue: ['即刻轉用後備', '即刻打緊急電話', '而家就打'],
    es: ['respaldo ahora', 'Llama a emergencias enseguida', 'llama ya'],
  },
  'boxes.cable.now': {
    en: ['at least 10 metres (35 feet)', 'as live'],
    zh: ['至少 10 米（35 英尺）', '当它带电'],
    yue: ['最少 10 米（35 呎）', '當佢有電'],
    es: ['10 metros como mínimo (35 pies)', 'como si tuviera corriente'],
  },
  'boxes.cable.tower': {
    en: ['at least 30 metres (100 feet)'],
    zh: ['至少离它 30 米（100 英尺）'],
    yue: ['離開佢最少 30 米（100 呎）'],
    es: ['30 metros como mínimo (100 pies)'],
  },
  'boxes.cable.hurt': {
    en: ['do not touch them or go near'],
    zh: ['不要碰他，也不要靠近'],
    yue: ['唔好掂佢，亦唔好行近'],
    es: ['no toques a esa persona ni te acerques'],
  },
  'boxes.cable.car': {
    en: ['stay in the car', 'only if the car is on fire'],
    zh: ['留在车里', '只有车着火才下车'],
    yue: ['留喺車入面', '架車着火先好落車'],
    es: ['quédate dentro', 'Sal solo si el coche arde'],
  },
  never_indoors: {
    en: ['Never use', 'An open window does not make it safe'],
    zh: ['绝对不能', '开着窗也不安全'],
    yue: ['絕對唔可以', '開咗窗都唔安全'],
    es: ['Nunca uses', 'Abrir una ventana no lo hace seguro'],
  },
  boundary: { en: ['no live information'], zh: ['没有实时信息'], yue: ['冇即時消息'], es: ['no tiene información en tiempo real'] },
  'sections.cold.no-burning': { en: ['Do not heat'], zh: ['不要用'], yue: ['唔好用'], es: ['No calientes'] },
  'sections.cold.indoor-fire': { en: ['working chimney'], zh: ['烟囱通畅'], yue: ['煙囪通暢'], es: ['chimenea con buen tiro'] },
  'sections.cold.baby-sleep': {
    en: ['Never a hot water bottle in the cot', 'never the cot next to a heater or fire'],
    zh: ['绝对不要放热水袋', '绝对不要挨着取暖器或炉火'],
    yue: ['絕對唔好放熱水袋', '絕對唔好貼近暖爐或者火'],
    es: ['Nunca pongas una bolsa de agua caliente en la cuna', 'ni la cuna al lado de un calefactor'],
  },
  'sections.cold.baby-sofa': { en: ['Never fall asleep'], zh: ['绝对不要'], yue: ['絕對唔好'], es: ['Nunca te quedes dormido'] },
  // An ill person near anything that burns goes out before anything else is done.
  // The fuels are named, the same ones in every language, and an electric heater is
  // not one: someone badly chilled in an all-electric home must not be sent out into
  // the cold. But fumes can come from next door, so an alarm, or several people ill
  // at once, sends everyone out whatever heats the home.
  'sections.cold.fumes-first': {
    en: ['a fire, a generator, an engine', 'anything that burns gas, oil, paraffin, kerosene, wood, coal or charcoal', 'fumes first', 'everyone outside now', 'Call the emergency number from there or a neighbour’s home', 'do not go back in', 'Electric heaters make no fumes, but if an alarm sounds or several are ill, get out'],
    zh: ['烧过火，开过发电机、发动机', '任何烧燃气、煤油、柴油、木柴、煤或木炭的东西', '先当作一氧化碳中毒', '所有人马上到屋外去', '在外面或邻居家打急救电话', '不要再进屋', '电取暖器不会产生一氧化碳，但只要报警器响了，或者几个人同时不舒服，就马上出去'],
    yue: ['燒過火，開過發電機、引擎', '任何燒煤氣、天然氣、石油氣、火水、柴油、木柴、煤或者炭嘅嘢', '先當係一氧化碳中毒', '所有人即刻出去屋外', '喺外面或者鄰居屋企打緊急電話', '唔好返入去', '電暖爐唔會產生一氧化碳，但係只要警報器響，或者幾個人一齊唔舒服，就即刻出去'],
    es: ['un fuego, un generador, un motor', 'cualquier cosa que queme gas, gasóleo (diésel), queroseno, leña o carbón', 'primero en el monóxido de carbono', 'todos al aire libre ya', 'Llama a emergencias desde fuera o desde la casa de un vecino', 'no vuelvan a entrar', 'no producen monóxido, pero si suena una alarma o hay varios enfermos, salgan'],
  },
  'sections.cold.too-cold': {
    en: ['call the emergency number now', 'anything that burns gas, oil, paraffin, kerosene, wood, coal or charcoal', 'get everyone outside first and call from there or from a neighbour’s home'],
    zh: ['马上打急救电话', '任何烧燃气、煤油、柴油、木柴、煤或木炭的东西', '所有人先到屋外，再在外面或邻居家打电话'],
    yue: ['即刻打緊急電話', '任何燒煤氣、天然氣、石油氣、火水、柴油、木柴、煤或者炭嘅嘢', '所有人出去屋外先，去到外面或者鄰居屋企再打電話'],
    es: ['Llama ya a emergencias', 'cualquier cosa que queme gas, gasóleo (diésel), queroseno, leña o carbón', 'salgan todos primero y llama desde fuera o desde la casa de un vecino'],
  },
  'sections.cold.too-cold-wait': {
    en: ['not in a home that may have fumes', 'face clear', 'only if fully awake'],
    zh: ['可能有一氧化碳，就不要在家里等', '脸要露出来', '人完全清醒，才'],
    yue: ['可能有一氧化碳，就唔好喺屋企等', '塊面要露出嚟', '人完全清醒，先好'],
    es: ['no en una casa donde pueda haber monóxido', 'pero no la cara', 'solo si está del todo despierto'],
  },
  'sections.heat.fumes-first': {
    en: ['generator, engine or barbecue', 'anything else is burning', 'fumes first', 'everyone outside now', 'Call the emergency number from there', 'do not go back in'],
    zh: ['发电机、发动机、烧烤炉', '别的东西在烧', '先当作一氧化碳中毒', '所有人马上到屋外去', '打急救电话', '不要再进屋'],
    yue: ['發電機、引擎、燒烤爐', '其他嘢燒緊', '先當係一氧化碳中毒', '所有人即刻出去屋外', '打緊急電話', '唔好返入去'],
    es: ['un generador, un motor o una barbacoa', 'algo ardiendo', 'primero en el monóxido de carbono', 'todos al aire libre ya', 'Llama a emergencias desde fuera', 'no vuelvan a entrar'],
  },
  'sections.heat.too-hot': {
    en: ['no generator or engine nearby and nothing burning'],
    zh: ['附近又没有发电机、发动机，也没有东西在烧'],
    yue: ['附近又冇發電機、引擎，亦冇嘢燒緊'],
    es: ['no hay cerca ningún generador ni motor, ni nada ardiendo'],
  },
  'sections.heat.heatstroke-wait': {
    en: ['not in a home that may have fumes', 'Give no drink'],
    zh: ['可能有一氧化碳，就不要在家里等', '什么都不要喂他喝'],
    yue: ['可能有一氧化碳，就唔好喺屋企等', '乜嘢都唔好餵佢飲'],
    es: ['no en una casa donde pueda haber monóxido', 'No des de beber'],
  },
  'sections.first-hours.generator': {
    en: ['stays outdoors', 'more than 6 metres (20 feet)', 'Never plug it into a wall socket', 'still outdoors', 'cool before you add fuel'],
    zh: ['只能放在户外', '超过 6 米（20 英尺）', '绝对不要把它插到墙上的插座里', '还是要放在户外', '冷却了再加油'],
    yue: ['淨係可以放喺戶外', '超過 6 米（20 呎）', '絕對唔好將佢插入牆身插座', '一樣要擺喺戶外', '涼咗先好加油'],
    es: ['va al aire libre', 'más de 6 metros (20 pies)', 'Nunca lo conectes a un enchufe de la pared', 'siempre al aire libre', 'enfriar antes de echarle combustible'],
  },
  'sections.first-hours.baby-milk': { en: ['formula'], zh: ['婴儿配方奶'], yue: ['嬰兒配方奶'], es: ['fórmula'] },
  'sections.phone-car.car-air': { en: ['Never sleep'], zh: ['绝对不要开着发动机睡觉'], yue: ['絕對唔好開住引擎瞓覺'], es: ['Nunca duermas'] },
  'sections.phone-car.car-charge': {
    en: ['Never in a garage, even with the door open'],
    zh: ['绝对不要在车库里开，车库门开着也不行'],
    yue: ['絕對唔好喺車房入面開，開咗車房門都唔得'],
    es: ['Nunca en un garaje, ni con la puerta abierta'],
  },
  'sections.medicine.oxygen': {
    en: ['backup cylinder', 'breathing gets worse: call the emergency number now', 'No flame', 'no smoking'],
    zh: ['换上备用氧气瓶', '呼吸更困难了：马上打急救电话', '不能有任何明火', '不能抽烟'],
    yue: ['轉用後備氧氣樽', '呼吸辛苦咗：即刻打緊急電話', '唔可以有任何明火', '唔可以食煙'],
    es: ['reserva', 'cuesta más respirar, llama ya a emergencias', 'Que no haya fuego', 'nadie fume'],
  },
  'sections.medicine.dialysis': {
    en: ['only what you have been shown', 'ring your kidney unit now', 'Do not wait until it is missed', 'Short of breath, chest pain, or your heart racing or beating unevenly: call the emergency number now'],
    zh: ['只做别人教过你的操作', '现在就打电话给透析中心', '不要等错过了才打', '喘不上气、胸口痛，或者心慌、心跳不齐：马上打急救电话'],
    yue: ['淨係做人哋教過你嘅操作', '而家就打電話俾洗腎中心', '唔好等到錯過咗先打', '唞唔到氣、胸口痛，或者心跳得好快、好亂：即刻打緊急電話'],
    es: ['haz solo lo que te han enseñado', 'llama ya a tu centro de diálisis', 'No esperes', 'Si te falta el aire, te duele el pecho o notas palpitaciones, llama ya a emergencias'],
  },
  'sections.medicine.fridge-medicine': {
    en: ['Never freeze it', 'Insulin that has frozen may not work: do not use it', 'for more at once'],
    zh: ['不能冷冻', '冻过的胰岛素可能失效：不要用', '马上打电话给药剂师或医生'],
    yue: ['唔可以結冰', '結過冰嘅胰島素可能冇效：唔好用', '即刻打電話俾藥劑師或者醫生'],
    es: ['Que nunca se congelen', 'La insulina que se ha congelado puede no funcionar: no la uses', 'llama enseguida a un farmacéutico'],
  },
  'sections.medicine.ask-pharmacist': {
    en: ['Do not skip a dose', 'do not throw medicine away', 'pharmacist', 'nobody answers: call the emergency number'],
    zh: ['不要自己猜着少用一次药', '不要自己猜着把药扔掉', '药剂师', '又没人接电话：打急救电话'],
    yue: ['唔好靠估就唔食藥、唔打針', '唔好靠估就掉咗啲藥', '藥劑師', '又冇人聽電話：打緊急電話'],
    es: ['No te saltes una dosis ni tires la medicina', 'farmacéutico', 'nadie contesta, llama a emergencias'],
  },
  // Only ordinary appliances wait: nobody may read that an oxygen machine does.
  'sections.power-back.others-wait': { en: ['ordinary appliances'], zh: ['普通电器'], yue: ['普通電器'], es: ['aparatos comunes'] },
  'sections.power-back.fire': {
    en: ['everyone out, stay out'],
    zh: ['所有人马上到屋外去，不要再进屋'],
    yue: ['所有人出去，唔好返轉頭'],
    es: ['salgan todos, no vuelvan a entrar'],
  },
  // Once the review has run out, the four boxes still come first in danger. The
  // plain text has no boxes, so they are called the first four points.
  'words.past': {
    en: ['In danger, follow the first four points on this page and call', 'official pages'],
    zh: ['有危险：照本页开头那四条说的做，打紧急电话', '官方网页'],
    yue: ['有危險：照呢頁開頭嗰四點講嘅做，打緊急電話', '官方網頁'],
    es: ['Si hay peligro, sigue los cuatro primeros puntos de esta página y llama', 'páginas oficiales'],
  },
};
// Left out on purpose: bleach doses differ by country and bottle, food outdoors
// is advised by one government and forbidden by another, and 28 days is one
// country's rule for some insulins.
const NEVER_SAY = {
  en: /bleach|chlorine|food (?:outside|outdoors)|28 days/iu,
  zh: /漂白|含氯|次氯酸|28 天/u,
  yue: /漂白|含氯|次氯酸|28 日/u,
  es: /lej[ií]a|cloro|blanqueador|28 d[ií]as/iu,
};
// Under "Medicine and machines" only one line speaks of throwing away or
// stopping, and it says not to.
const STOP_WORDS = {
  en: /throw|discard|skip|stop (?:taking|using)/iu,
  zh: /扔|丢|停药|漏服|少用/u,
  yue: /掉|停藥|唔食藥|唔打針/u,
  es: /t[ií]r[ae]|desech|saltes|dej[ae]s? de (?:tomar|usar)/iu,
};

// ---------- checks ----------

const keys = (value, wanted, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  for (const key of Object.keys(value)) if (!wanted.includes(key)) fail(`${label} has unknown field ${key}`);
  for (const key of wanted) if (!Object.hasOwn(value, key)) fail(`${label} is missing ${key}`);
};
const plain = (value, label, max = 420) => {
  if (typeof value !== 'string' || !value || value.trim() !== value || value.length > max) fail(`${label} must be 1-${max} characters of plain text`);
  if (/[<>\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)) fail(`${label} contains markup or control text`);
};
const calendarDate = (value, label) => {
  if (typeof value !== 'string' || !DATE.test(value)) fail(`${label} must be YYYY-MM-DD`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(`${label} must be a real calendar date`);
};
const daysBetween = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
const inOrder = (list, wanted, label) => {
  if (!Array.isArray(list) || list.map((entry) => entry?.id).join() !== wanted.join()) fail(`${label} must stay in this order: ${wanted.join(', ')}`);
};
const numbersIn = (text) => (text.match(/\d+/gu) ?? []).sort().join(' ');

// One line in all four languages. The same numbers stand in each of them, so a
// distance or a time cannot change in translation.
const everyLanguage = (value, label, max) => {
  keys(value, POWER_CUT_LANGUAGES, label);
  for (const code of POWER_CUT_LANGUAGES) {
    plain(value[code], `${label}.${code}`, max ?? LONGEST[code]);
    if (NEVER_SAY[code].test(value[code])) fail(`${label}.${code} says something this page leaves out on purpose`);
    if (numbersIn(value[code]) !== numbersIn(value.en)) fail(`${label}.${code} does not carry the same numbers as the English`);
    for (const words of MUST_SAY[label]?.[code] ?? []) if (!value[code].includes(words)) fail(`${label}.${code} must say: ${words}`);
  }
};

function checkSource(source, label) {
  // An office may also be named as it names itself, for the pages in Chinese.
  const local = Object.hasOwn(source, 'publisher_local');
  keys(source, ['id', 'title', 'publisher', ...(local ? ['publisher_local'] : []), 'url', 'page_date', 'page_date_from', 'read', 'observed_at'], label);
  if (!SAFE_ID.test(source.id)) fail(`${label}.id must be a plain slug`);
  plain(source.title, `${label}.title`, 160);
  plain(source.publisher, `${label}.publisher`, 140);
  if (local) {
    keys(source.publisher_local, LOCAL_NAMES, `${label}.publisher_local`);
    for (const code of LOCAL_NAMES) plain(source.publisher_local[code], `${label}.publisher_local.${code}`, 60);
  }
  // Whoever signs sees these two as they stand, so they carry nothing hidden.
  plain(source.url, `${label}.url`, 400);
  if (source.page_date !== null && !PAGE_DATE.test(source.page_date)) fail(`${label}.page_date must be a year, a month or a day`);
  let url;
  try {
    url = new URL(source.url);
  } catch {
    fail(`${label}.url must be a URL`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) fail(`${label}.url must be a clean https address`);
  if ([...url.searchParams.keys()].some((key) => /^utm_|clid$/u.test(key))) fail(`${label}.url carries a tracking code`);
  if (!DATED_BY.includes(source.page_date_from)) fail(`${label}.page_date_from is not known`);
  if ((source.page_date === null) !== (source.page_date_from === 'none')) fail(`${label} must say where its page date comes from`);
  if (source.page_date !== null) calendarDate(`${source.page_date}-01-01`.slice(0, 10), `${label}.page_date`);
  if (!READ.includes(source.read)) fail(`${label}.read is not known`);
  calendarDate(source.observed_at, `${label}.observed_at`);
}

/** Every rule for the words themselves. Says nothing about a signature. */
export function checkPowerCut(edition) {
  keys(
    edition,
    ['schema_version', 'reviewed_at', 'next_review_due', 'title', 'description', 'boxes', 'never_indoors', 'boundary', 'sections', 'say', 'places_first', 'places', 'words', 'sources', 'rights', 'correction'],
    'edition'
  );
  if (edition.schema_version !== SCHEMA_VERSION) fail('unsupported schema_version');
  everyLanguage(edition.title, 'title', 60);
  everyLanguage(edition.description, 'description', 220);
  everyLanguage(edition.boundary, 'boundary');
  plain(edition.rights, 'rights');
  if (edition.correction !== 'https://github.com/cambridgetcg/mindicraft/issues') fail('correction must point to the issue tracker');

  if (!Array.isArray(edition.sources) || !edition.sources.length) fail('sources must be a list');
  edition.sources.forEach((source, i) => checkSource(source, `sources[${i}]`));
  const sourceIds = new Set(edition.sources.map(({ id }) => id));
  if (sourceIds.size !== edition.sources.length) fail('two sources share an id');
  const cited = new Set();
  const cite = (ids, label, { none = false } = {}) => {
    if (!Array.isArray(ids) || (!ids.length && !none) || new Set(ids).size !== ids.length) fail(`${label}.source_ids must name its sources once each`);
    for (const id of ids) {
      if (!sourceIds.has(id)) fail(`${label} names missing source ${id}`);
      cited.add(id);
    }
  };
  const line = (entry, fields, label, textLabel = label, also = []) => {
    keys(entry, [...fields, ...also, 'source_ids', 'confirm_by'], label);
    for (const field of fields) if (field !== 'id') everyLanguage(entry[field], field === 'text' ? textLabel : `${label}.${field}`);
    cite(entry.source_ids, label);
    if (!Array.isArray(entry.confirm_by) || entry.confirm_by.some((who) => !POWER_CUT_CONFIRMERS.includes(who))) fail(`${label}.confirm_by is not known`);
  };

  // Each box is a question, one line to act on, and then short plain lines.
  inOrder(edition.boxes, Object.keys(BOXES), 'boxes');
  for (const box of edition.boxes) {
    line(box, ['id', 'title', 'now'], `boxes.${box.id}`, undefined, ['more']);
    inOrder(box.more, BOXES[box.id], `boxes.${box.id}.more`);
    for (const entry of box.more) {
      keys(entry, ['id', 'text'], `boxes.${box.id}.${entry.id}`);
      everyLanguage(entry.text, `boxes.${box.id}.${entry.id}`);
    }
  }
  line(edition.never_indoors, ['text'], 'never_indoors');
  inOrder(edition.sections, Object.keys(PARTS), 'sections');
  for (const section of edition.sections) {
    const label = `sections.${section.id}`;
    keys(section, ['id', 'title', 'steps'], label);
    everyLanguage(section.title, `${label}.title`, 60);
    inOrder(section.steps, PARTS[section.id], `${label}.steps`);
    for (const step of section.steps) {
      line(step, ['id', 'text'], `${label}.${step.id}`);
      if (section.id === 'medicine' && step.id !== 'ask-pharmacist')
        for (const code of POWER_CUT_LANGUAGES)
          if (STOP_WORDS[code].test(step.text[code])) fail(`${label}.${step.id}.${code} must not tell anyone to stop or throw away a medicine`);
    }
  }
  inOrder(edition.say, SAY, 'say');
  for (const entry of edition.say) {
    keys(entry, ['id', 'text'], `say.${entry.id}`);
    everyLanguage(entry.text, `say.${entry.id}`);
  }

  inOrder(edition.places, PLACES, 'places');
  for (const place of edition.places) {
    const label = `places.${place.id}`;
    keys(place, ['id', 'name', 'short', 'numbers'], label);
    everyLanguage(place.name, `${label}.name`, 60);
    everyLanguage(place.short, `${label}.short`, 60);
    if (!place.numbers.some(({ use, call }) => use === 'danger' && call)) fail(`${label} has no number for danger to life`);
    place.numbers.forEach((number, i) => {
      const at = `${label}.numbers[${i}]`;
      keys(number, ['use', 'label', 'display', 'call', 'source_ids'], at);
      if (!USES.includes(number.use)) fail(`${at}.use is not known`);
      if (number.label !== null) everyLanguage(number.label, `${at}.label`, 80);
      cite(number.source_ids, at, { none: number.display === null });
      // A place without one shared number says whose number to look for.
      if (number.display === null) {
        if (number.label === null || number.call !== null) fail(`${at} without a number must say whose it is`);
        return;
      }
      plain(number.display, `${at}.display`, 20);
      if (!/^\d[\d -]*\d$/u.test(number.display) || number.call !== `tel:${number.display.replace(/\D/gu, '')}`) fail(`${at}.call must ring the number that is shown`);
    });
  }
  keys(edition.places_first, POWER_CUT_LANGUAGES, 'places_first');
  for (const code of POWER_CUT_LANGUAGES) {
    const first = edition.places_first[code];
    if (!Array.isArray(first) || !first.length || new Set(first).size !== first.length || first.some((id) => !PLACES.includes(id))) fail(`places_first.${code} must name places once each`);
  }
  keys(edition.words, WORDS, 'words');
  for (const word of WORDS) {
    everyLanguage(edition.words[word], `words.${word}`);
    for (const code of POWER_CUT_LANGUAGES)
      if ((edition.words[word][code].match(/\{[^}]*\}/gu) ?? []).sort().join() !== (SLOTS[word] ?? []).toSorted().join()) fail(`words.${word}.${code} must keep its slots`);
  }
  for (const id of sourceIds) if (!cited.has(id)) fail(`source ${id} is never cited`);
  return edition;
}

// ---------- the signature ----------

export const digestOf = (bytes) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const receiptFields = ['schema_version', 'reviewed_at', 'next_review_due', 'reviewed_by', 'scope', 'sources'];

/** Throws unless these exact bytes carry a signature that is good on `today`. */
export function assertPowerCutReview(receipt, bytes, { today }) {
  keys(receipt, receiptFields, 'the receipt');
  if (receipt.schema_version !== POWER_CUT_REVIEW.schema_version || receipt.scope !== POWER_CUT_REVIEW.scope) fail('the receipt is not one this build knows');
  keys(receipt.sources, [POWER_CUT_FILES.source], 'the receipt’s sources');
  const pinned = receipt.sources[POWER_CUT_FILES.source];
  if ([receipt.reviewed_at, receipt.next_review_due, receipt.reviewed_by, pinned].some((value) => value === null)) fail('no person has signed it yet');
  calendarDate(today, 'today');
  calendarDate(receipt.reviewed_at, 'reviewed_at');
  calendarDate(receipt.next_review_due, 'next_review_due');
  plain(receipt.reviewed_by, 'reviewed_by', 80);
  const window = daysBetween(receipt.reviewed_at, receipt.next_review_due);
  if (window <= 0 || window > MAX_REVIEW_WINDOW_DAYS) fail(`next_review_due must fall within ${MAX_REVIEW_WINDOW_DAYS} days of the review`);
  if (today < receipt.reviewed_at) fail(`the signature is dated ${receipt.reviewed_at}, which is still to come`);
  if (today > receipt.next_review_due) fail(`the signature ran out on ${receipt.next_review_due}`);
  if (digestOf(bytes) !== pinned) fail(`${POWER_CUT_FILES.source} was changed after it was signed`);
  const edition = JSON.parse(Buffer.from(bytes).toString('utf8'));
  for (const field of ['reviewed_at', 'next_review_due']) if (edition[field] !== receipt[field]) fail(`${field} differs between the page and its signature`);
  for (const { id, observed_at: seen } of edition.sources) {
    if (seen > receipt.reviewed_at) fail(`${id} was opened after the review`);
    if (daysBetween(seen, receipt.reviewed_at) > POWER_CUT_SOURCE_AGE_DAYS) fail(`${id} was not opened within ${POWER_CUT_SOURCE_AGE_DAYS} days of the review`);
  }
}

// ---------- the page ----------

const esc = (text) => String(text).replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
const fill = (template, values) => template.replace(/\{(\w+)\}/gu, (all, key) => values[key] ?? all);
const LOCALES = { en: 'en-GB', zh: 'zh-CN', yue: 'zh-HK', es: 'es' };
// 2017-09 and 2018 are written as a month and a year, as the page itself does.
const dateIn = (code, date) =>
  new Intl.DateTimeFormat(LOCALES[code], {
    year: 'numeric',
    ...(date.length > 4 && { month: 'long' }),
    ...(date.length > 7 && { day: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(`${date}-01-01`.slice(0, 10)));

const pastNotice = (edition, code) => fill(edition.words.past[code], { due: dateIn(code, edition.next_review_due) });

/** The places a language shows first, then all the others. */
const placesFor = (edition, code) => {
  const first = edition.places_first[code].map((id) => edition.places.find((place) => place.id === id));
  return { first, all: [...first, ...edition.places.filter((place) => !first.includes(place))] };
};
// The whole UK shares 999, and the first list says "UK". Gas has two numbers
// there, so the gas list names Great Britain and Northern Ireland apart.
const gasFor = (edition, first) =>
  first
    .flatMap((place) => [place, ...(place.id === 'great-britain' ? edition.places.filter(({ id }) => id === 'northern-ireland') : [])])
    .filter(({ numbers }) => numbers.some(({ use }) => use === 'gas'));
const colon = (code) => (code === 'zh' || code === 'yue' ? '：' : ': ');
const publisherIn = (code, { publisher, publisher_local: local }) => local?.[code] ?? publisher;
const sourceLine = (edition, code, source) => {
  const W = edition.words;
  return [
    publisherIn(code, source),
    source.page_date === null ? W.no_page_date[code] : fill(W.page_date[code], { date: dateIn(code, source.page_date) }),
    fill(W.opened[code], { date: dateIn(code, source.observed_at) }),
    ...(source.read === 'reading-tool' ? [W.by_tool[code]] : []),
  ].join(' · ');
};

function pageBody(edition, code) {
  const W = Object.fromEntries(Object.entries(edition.words).map(([key, value]) => [key, value[code]]));
  const t = (value) => esc(value[code]);
  const byId = new Map(edition.sources.map((source, i) => [source.id, { ...source, number: i + 1 }]));
  const refs = (ids) =>
    ids
      .map((id) => byId.get(id))
      .map((source) => `<a href="${esc(source.url)}" aria-label="${esc(`${source.number}: ${publisherIn(code, source)}, ${source.title}`)}">[${source.number}]</a>`)
      .join(' ');
  const from = (rows) =>
    `<details class="power-cut-from"><summary>${esc(W.sources_here)}</summary><ul>${rows
      .map(([name, ids]) => `<li><span>${name}</span> ${refs(ids)}</li>`)
      .join('')}</ul></details>`;
  const { first, all } = placesFor(edition, code);
  const ring = ({ call, display }, name = '') => `<a href="${esc(call)}">${name}<strong>${esc(display)}</strong></a>`;
  const dangers = (place) => place.numbers.filter(({ use }) => use === 'danger');
  // At the top one number for each place, and two only where the ambulance and
  // the fire service have different ones. Then the gas emergency numbers.
  const topNumbers = first.flatMap((place) => {
    const [one, ...others] = dangers(place);
    const fire = one.label && others.find(({ label }) => label && label.en === 'fire');
    return [one, ...(fire ? [fire] : [])].map((number) => ({ name: place.short, number, say: fire ? number.label : null }));
  });
  const gasNumbers = gasFor(edition, first).flatMap((place) => place.numbers.filter(({ use }) => use === 'gas').map((number) => ({ name: place.name, number, say: null })));
  const rings = (list) => `<ul>${list.map(({ name, number, say }) => `<li>${ring(number, `<span>${t(name)}${say ? ` <small>${t(say)}</small>` : ''}</span> `)}</li>`).join('')}</ul>`;
  // What not to do stands inside the first box, right under what the illness may
  // be: on a small phone it is still on the first screen.
  const never = `<p class="power-cut-never" id="never-indoors">${t(edition.never_indoors.text)}</p>`;
  // Where each number was read. Numbers from the same pages share one line.
  const readOn = ({ numbers }) =>
    Object.values(Object.groupBy(numbers.filter(({ call }) => call), (number) => number.source_ids.join()))
      .map((group) => {
        const [one, ...others] = group[0].source_ids;
        const page = byId.get(one);
        const named = publisherIn(code, page);
        return `<span>${group.map(({ display }) => esc(display)).join(', ')} <a${named === page.publisher ? ' lang="en"' : ''} href="${esc(page.url)}">${esc(named)}</a>${
          others.length ? ` ${refs(others)}` : ''
        }</span>`;
      })
      .join(' · ');
  const places = all
    .map((place) => {
      const uses = [...new Set(place.numbers.map(({ use }) => use))];
      return `<li id="place-${place.id}"><h3>${t(place.name)}</h3>
<dl>${uses
        .map(
          (use) =>
            `<div><dt>${esc(W[use])}</dt>${place.numbers
              .filter((number) => number.use === use)
              .map((number) => `<dd>${number.call ? ring(number) : ''}${number.label ? `${number.call ? ' ' : ''}<span>${t(number.label)}</span>` : ''}</dd>`)
              .join('')}</div>`
        )
        .join('')}</dl>
<p class="power-cut-read">${esc(W.read_on)}${colon(code)}${readOn(place)}</p></li>`;
    })
    .join('\n');

  return `<article class="power-cut">
<h1>${t(edition.title)}</h1>
<div class="power-cut-boxes">
${edition.boxes
  .map(
    (box) => `<section class="power-cut-box" id="${box.id}" aria-labelledby="${box.id}-title">
<h2 id="${box.id}-title">${t(box.title)}</h2>
<p><strong>${t(box.now)}</strong> <a class="power-cut-ring" href="#call-title">${esc(W.call)}</a></p>
${box.more.flatMap(({ id, text }) => [`<p>${t(text)}</p>`, ...(id === NEVER_AFTER ? [never] : [])]).join('\n')}
</section>${box.id === NOTICE_AFTER ? `\n${POWER_CUT_MARK}` : ''}`
  )
  .join('\n')}
</div>
<section class="power-cut-call" aria-labelledby="call-title">
<h2 id="call-title">${esc(W.call)}</h2>
${rings(topNumbers)}
${gasNumbers.length ? `<h3>${esc(W.gas)}</h3>\n${rings(gasNumbers)}\n` : ''}<p>${esc(W.elsewhere)} · <a href="#numbers">${esc(W.all_numbers)}</a></p>
</section>
${from([
  ...edition.boxes.map((box) => [t(box.title), box.source_ids]),
  [t(edition.never_indoors.text), edition.never_indoors.source_ids],
])}
<p class="power-cut-boundary" id="boundary">${t(edition.boundary)}</p>
<nav class="power-cut-parts" aria-label="${esc(W.on_this_page)}"><ul>${[
    ...edition.sections.map(({ id, title }) => [id, title[code]]),
    ['say', W.say],
    ['numbers', W.numbers],
  ]
    .map(([id, title]) => `<li><a href="#${id}">${esc(title)}</a></li>`)
    .join('')}</ul></nav>
${edition.sections
  .map(
    (section) => `<section class="power-cut-part" id="${section.id}" aria-labelledby="${section.id}-title">
<h2 id="${section.id}-title">${t(section.title)}</h2>
<ol>${section.steps.map((step) => `<li id="${section.id}-${step.id}">${t(step.text)}</li>`).join('\n')}</ol>
${from(section.steps.map((step, i) => [esc(fill(W.step, { n: i + 1 })), step.source_ids]))}
</section>`
  )
  .join('\n')}
<section class="power-cut-part power-cut-say" id="say" aria-labelledby="say-title">
<h2 id="say-title">${esc(W.say)}</h2>
${edition.say.map((entry) => `<p>${t(entry.text)}</p>`).join('\n')}
</section>
<section class="power-cut-part power-cut-numbers" id="numbers" aria-labelledby="numbers-title">
<h2 id="numbers-title">${esc(W.numbers)}</h2>
<p>${esc(W.numbers_note)}</p>
<ul>
${places}
</ul>
<p><strong>${esc(W.elsewhere)}</strong></p>
</section>
<footer class="power-cut-end">
<p>${esc(fill(W.reviewed, { reviewed: dateIn(code, edition.reviewed_at), due: dateIn(code, edition.next_review_due) }))}</p>
<h2>${esc(W.carry)}</h2>
<ul><li><a href="/${code}/power-cut/quick.txt">${esc(W.plain_text)}</a></li><li><a href="/api/power-cut/index.json">${esc(W.data)}</a></li><li><a href="${esc(edition.correction)}">${esc(W.mistake)}</a></li></ul>
<details class="power-cut-sources" id="sources"><summary>${esc(W.sources)} (${edition.sources.length})</summary>
<ol>${edition.sources
    .map((source) => `<li id="source-${source.id}"><a href="${esc(source.url)}">${esc(source.title)}</a> <span>${esc(sourceLine(edition, code, source))}</span></li>`)
    .join('\n')}</ol>
</details>
</footer>
</article>`;
}

// The same words without a stylesheet, for saving, sending or printing. The
// four boxes come first here too, and the numbers right after them.
function plainText(edition, code, digest) {
  const W = Object.fromEntries(Object.entries(edition.words).map(([key, value]) => [key, value[code]]));
  const sep = colon(code);
  const { first, all } = placesFor(edition, code);
  const number = ({ display, label }) => [display, label && (display ? `(${label[code]})` : label[code])].filter(Boolean).join(' ');
  const numbersOf = (place, uses) =>
    uses
      .map((use) => [use, place.numbers.filter((entry) => entry.use === use)])
      .filter(([, entries]) => entries.length)
      .map(([use, entries]) => `  ${W[use]}${sep}${entries.map(number).join(', ')}`)
      .join('\n');
  const at = (ids) => ids.map((id) => `[${edition.sources.findIndex((source) => source.id === id) + 1}]`).join('');
  const heading = (text) => `== ${text} ==`;
  const never = `${edition.never_indoors.text[code]} ${at(edition.never_indoors.source_ids)}`;
  const numbersFor = (place, use) => `${place.name[code]}${sep}${place.numbers.filter((entry) => entry.use === use).map(number).join(', ')}`;
  const gas = gasFor(edition, first);
  return `${edition.title[code].toUpperCase()}

${edition.boxes
  .map((box, i) => {
    const more = box.more.flatMap(({ id, text }) => [text[code], ...(id === NEVER_AFTER ? [never] : [])]);
    return `${[`${i + 1}. ${box.title[code]}`, box.now[code], ...more].join('\n')} ${at(box.source_ids)}`;
  })
  .join('\n\n')}

${heading(W.call)}
${first.map((place) => numbersFor(place, 'danger')).join('\n')}
${gas.length ? `${W.gas}\n${gas.map((place) => `  ${numbersFor(place, 'gas')}`).join('\n')}\n` : ''}${W.elsewhere}

${edition.boundary[code]}

${edition.sections
  .map((section) => `${heading(section.title[code])}\n${section.steps.map((step, i) => `${i + 1}. ${step.text[code]} ${at(step.source_ids)}`).join('\n')}`)
  .join('\n\n')}

${heading(W.say)}
${edition.say.map((entry) => entry.text[code]).join('\n')}

${heading(W.numbers)}
${W.numbers_note}
${all.map((place) => `${place.name[code]}\n${numbersOf(place, USES)}\n  ${W.read_on}${sep}${at([...new Set(place.numbers.flatMap((entry) => entry.source_ids))])}`).join('\n')}
${W.elsewhere}

${fill(W.reviewed, { reviewed: dateIn(code, edition.reviewed_at), due: dateIn(code, edition.next_review_due) })}
https://mindicraft.com/${code}/power-cut/

${heading(W.sources)}
${edition.sources.map((source, i) => `[${i + 1}] ${source.title}. ${sourceLine(edition, code, source)}\n${source.url}`).join('\n')}

${digest}
`;
}

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

/**
 * What the build may publish today. `read` gives the bytes of one file in
 * guide/. Everything that could go wrong goes wrong in here, before the first
 * page of the book is written, and closes this shelf only.
 */
export function openPowerCut({ read, today }) {
  try {
    const bytes = read(POWER_CUT_FILES.source);
    assertPowerCutReview(JSON.parse(read(POWER_CUT_FILES.receipt).toString('utf8')), bytes, { today });
    if (bytes.length > MAX_SOURCE_BYTES) fail(`${POWER_CUT_FILES.source} is larger than ${MAX_SOURCE_BYTES} bytes`);
    const edition = deepFreeze(checkPowerCut(JSON.parse(bytes.toString('utf8'))));
    const digest = digestOf(bytes);
    const counts = {
      steps: edition.sections.reduce((sum, { steps }) => sum + steps.length, 0),
      places: edition.places.length,
      numbers: edition.places.reduce((sum, { numbers }) => sum + numbers.filter(({ call }) => call).length, 0),
      sources: edition.sources.length,
    };
    return deepFreeze({
      open: true,
      note: `power-cut: signed on ${edition.reviewed_at}, on the site in ${POWER_CUT_LANGUAGES.length} languages until ${edition.next_review_due}`,
      edition,
      digest,
      counts,
      pages: Object.fromEntries(
        POWER_CUT_LANGUAGES.map((code) => [
          code,
          { title: edition.title[code], description: edition.description[code], body: pageBody(edition, code), text: plainText(edition, code, digest) },
        ])
      ),
      api: {
        schema_version: 'mindicraft.power-cut-api/1',
        // The worker reads this on the day the page is opened. After the last day
        // it puts these words under the first box of the page, and at the top of
        // the plain text.
        review: {
          reviewed_at: edition.reviewed_at,
          next_review_due: edition.next_review_due,
          past: Object.fromEntries(POWER_CUT_LANGUAGES.map((code) => [code, pastNotice(edition, code)])),
        },
        edition,
        counts,
        links: { human: '/{lang}/power-cut/', plain_text: '/{lang}/power-cut/quick.txt', correction: edition.correction },
        provenance: {
          source: `guide/${POWER_CUT_FILES.source}`,
          source_digest: digest,
          build_network_requests: 0,
        },
      },
    });
  } catch (error) {
    const reason = error.code === 'ENOENT' ? `${error.path.split('/').at(-1)} is missing` : error.message.split('\n')[0];
    return Object.freeze({
      open: false,
      reason,
      note: `power-cut: left out of this build, with its data and every link to it: ${reason}`,
    });
  }
}
