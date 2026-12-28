// Help for natural disasters: written in advance, quoted step by step, and
// published only after a person has read it. Pure rules: no file, clock or
// network work. disasters-review.json holds what a person has signed.

const SCHEMA_VERSION = 'mindicraft.disasters/1';
const LANGUAGES = ['en', 'zh', 'yue', 'es'];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const MAX_REVIEW_WINDOW_DAYS = 184;
const KINDS = ['guidance', 'reference', 'paper', 'manual'];
// part -> [least, most] steps. "now" is what a person needs with the danger there.
export const HELP_PARTS = Object.freeze({
  now: [3, 6], trapped: [1, 4], helping: [1, 3], signs: [1, 4], never: [1, 4], before: [2, 6], after: [2, 6],
});
export const HAZARD_ORDER = Object.freeze([
  'flood', 'tropical-cyclone', 'thunderstorm', 'landslide', 'earthquake', 'tsunami', 'volcano', 'volcanic-ash',
  'heat', 'cold', 'drought', 'without-power-and-water',
]);
// Where official advice differs, each place reads its own authority first
// (Yu, 28 December 2026). The site never asks where anyone is: a reader picks a
// place, which is an ordinary page of its own, and until then an edition starts
// with the places that read it. Every row carries its place's name.
export const HOME_PLACES = Object.freeze({
  en: ['united-kingdom', 'united-states', 'hong-kong', 'canada', 'australia', 'new-zealand', 'india', 'philippines', 'south-africa'],
  zh: ['mainland-china', 'taiwan', 'hong-kong'],
  yue: ['hong-kong'],
  es: ['spain', 'mexico', 'central-america', 'colombia', 'peru', 'chile'],
});
// Home places first, in the order above; the others keep the order they came in.
export function homeFirst(code, items, placeOf) {
  const home = HOME_PLACES[code] ?? [];
  const own = items.filter((item) => home.includes(placeOf(item))).sort((a, b) => home.indexOf(placeOf(a)) - home.indexOf(placeOf(b)));
  return { own, others: items.filter((item) => !home.includes(placeOf(item))) };
}
// The places a reader can pick: those with a row of their own somewhere.
export function placesOf(source) {
  const spoken = new Set(source.hazards.flatMap(({ by_place }) => by_place.flatMap(({ rows }) => rows.map(({ place }) => place))));
  return source.regions.filter(({ id }) => spoken.has(id));
}

const fail = (message) => {
  throw new Error(`disasters: ${message}`);
};
const keys = (value, required, optional, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  for (const key of required) if (!(key in value)) fail(`${label} is missing ${key}`);
  for (const key of Object.keys(value)) if (!required.includes(key) && !optional.includes(key)) fail(`${label} has unknown field ${key}`);
};
const text = (value, label, max = 620) => {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) fail(`${label} must be trimmed text`);
  if (value.length > max) fail(`${label} is ${value.length} characters, over ${max}`);
  if (/<[/!a-z]/iu.test(value)) fail(`${label} must be plain text`);
};
const four = (value, label, max) => {
  keys(value, LANGUAGES, [], label);
  for (const code of LANGUAGES) text(value[code], `${label}.${code}`, max);
};
const address = (value, label) => {
  text(value, label, 600);
  if (!/^https:\/\/[^\s@]+$/u.test(value)) fail(`${label} must be plain https`);
};
const list = (value, label, [least, most]) => {
  if (!Array.isArray(value) || value.length < least || value.length > most) fail(`${label} needs ${least} to ${most} entries`);
  return value;
};

export function prepareDisasters(source, { slugs }) {
  keys(source, ['schema_version', 'checked_at', 'works', 'hazards', 'regions'], [], 'source');
  if (source.schema_version !== SCHEMA_VERSION) fail('unsupported schema_version');
  if (!DATE.test(source.checked_at)) fail('checked_at must be YYYY-MM-DD');

  const used = new Set();
  for (const [id, work] of Object.entries(source.works)) {
    const label = `work ${id}`;
    if (!SLUG.test(id)) fail(`${label} needs a kebab-case id`);
    keys(work, ['title', 'creator', 'year', 'kind', 'language', 'rights', 'rights_basis', 'page_url', 'text_url'], ['title_en'], label);
    for (const key of ['title', 'creator', 'year', 'language', 'rights', 'rights_basis']) text(work[key], `${label}.${key}`, 700);
    if (!KINDS.includes(work.kind)) fail(`${label} has unknown kind ${work.kind}`);
    address(work.page_url, `${label}.page_url`);
    address(work.text_url, `${label}.text_url`);
  }
  // Nothing stands without an official sentence behind it.
  const sources = (value, label) => {
    for (const [i, item] of list(value, label, [1, 8]).entries()) {
      keys(item, ['work', 'at', 'quote'], [], `${label}[${i}]`);
      if (!source.works[item.work]) fail(`${label}[${i}] names an unknown work ${item.work}`);
      text(item.at, `${label}[${i}].at`);
      text(item.quote, `${label}[${i}].quote`, 480);
      used.add(item.work);
    }
  };
  const step = (item, label) => {
    keys(item, ['text', 'sources'], [], label);
    four(item.text, `${label}.text`);
    sources(item.sources, `${label}.sources`);
  };

  const ids = source.hazards.map((hazard) => hazard.id);
  if (JSON.stringify(ids) !== JSON.stringify(HAZARD_ORDER)) fail(`hazards must be, in order, ${HAZARD_ORDER.join(', ')}`);
  const regionIds = new Set(source.regions.map(({ id }) => id));
  for (const id of ids) if (regionIds.has(id)) fail(`${id} is both a disaster and a place, and they share addresses`);
  let steps = 0;
  let choices = 0;
  for (const hazard of source.hazards) {
    keys(hazard, ['id', 'title', 'first', 'guides', 'by_place', 'differs', ...Object.keys(HELP_PARTS)], [], hazard.id);
    four(hazard.title, `${hazard.id}.title`, 130);
    four(hazard.first, `${hazard.id}.first`, 230);
    for (const [part, bounds] of Object.entries(HELP_PARTS)) {
      list(hazard[part], `${hazard.id}.${part}`, bounds).forEach((item, i) => step(item, `${hazard.id}.${part}[${i}]`));
      steps += hazard[part].length;
    }
    const asked = new Set();
    for (const [i, choice] of list(hazard.by_place, `${hazard.id}.by_place`, [0, 6]).entries()) {
      const label = `${hazard.id}.by_place[${i}]`;
      keys(choice, ['part', 'step', 'about', 'rows', 'elsewhere'], [], label);
      four(choice.about, `${label}.about`, 130);
      if (!(choice.part in HELP_PARTS) || !hazard[choice.part][choice.step]) fail(`${label} belongs to no step`);
      if (asked.has(`${choice.part} ${choice.step}`)) fail(`${label} is the second choice on one step`);
      asked.add(`${choice.part} ${choice.step}`);
      const places = new Set();
      for (const [j, row] of list(choice.rows, `${label}.rows`, [2, 18]).entries()) {
        keys(row, ['place', 'who', 'says', 'sources'], [], `${label}.rows[${j}]`);
        if (!regionIds.has(row.place) || row.place === 'elsewhere') fail(`${label}.rows[${j}] names an unknown place ${row.place}`);
        if (places.has(row.place)) fail(`${label} names ${row.place} twice`);
        places.add(row.place);
        four(row.who, `${label}.rows[${j}].who`, 170);
        four(row.says, `${label}.rows[${j}].says`, 500);
        sources(row.sources, `${label}.rows[${j}].sources`);
      }
      keys(choice.elsewhere, ['says', 'sources'], [], `${label}.elsewhere`);
      four(choice.elsewhere.says, `${label}.elsewhere.says`, 430);
      sources(choice.elsewhere.sources, `${label}.elsewhere.sources`);
      choices += 1;
    }
    list(hazard.differs, `${hazard.id}.differs`, [0, 12]).forEach((item, i) => four(item, `${hazard.id}.differs[${i}]`, 960));
    for (const slug of list(hazard.guides, `${hazard.id}.guides`, [0, 6])) if (!slugs.has(slug)) fail(`${hazard.id} names an unknown guide ${slug}`);
  }

  const places = new Set();
  for (const region of source.regions) {
    const label = `region ${region.id}`;
    keys(region, ['id', 'name', 'emergency', 'text_or_deaf', 'warnings', 'official'], ['text_or_deaf_sources'], label);
    if (!SLUG.test(region.id) || places.has(region.id)) fail(`${label} needs its own kebab-case id`);
    places.add(region.id);
    four(region.name, `${label}.name`, 80);
    for (const [i, line] of list(region.emergency, `${label}.emergency`, [0, 14]).entries()) {
      keys(line, ['number', 'for', 'sources'], [], `${label}.emergency[${i}]`);
      if (!/^\+?[0-9][0-9 ]{1,14}$/u.test(line.number)) fail(`${label}.emergency[${i}].number is not a phone number`);
      four(line.for, `${label}.emergency[${i}].for`, 200);
      sources(line.sources, `${label}.emergency[${i}].sources`);
    }
    if (region.text_or_deaf) four(region.text_or_deaf, `${label}.text_or_deaf`, 500);
    if (region.text_or_deaf_sources) sources(region.text_or_deaf_sources, `${label}.text_or_deaf_sources`);
    for (const [i, warning] of list(region.warnings, `${label}.warnings`, [0, 14]).entries()) {
      keys(warning, ['name', 'means', 'do', 'sources'], [], `${label}.warnings[${i}]`);
      text(warning.name, `${label}.warnings[${i}].name`, 160);
      four(warning.means, `${label}.warnings[${i}].means`, 500);
      four(warning.do, `${label}.warnings[${i}].do`, 500);
      sources(warning.sources, `${label}.warnings[${i}].sources`);
    }
    for (const [i, door] of list(region.official, `${label}.official`, [0, 6]).entries()) {
      keys(door, ['label', 'url', 'purpose'], [], `${label}.official[${i}]`);
      text(door.label, `${label}.official[${i}].label`, 160);
      address(door.url, `${label}.official[${i}].url`);
      four(door.purpose, `${label}.official[${i}].purpose`, 300);
    }
  }
  for (const id of Object.keys(source.works)) if (!used.has(id)) fail(`work ${id} is used nowhere`);

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    source,
    counts: Object.freeze({ hazards: ids.length, steps, choices, regions: source.regions.length, works: used.size }),
  });
}

// ---------- the signature ----------
// The pages say that a person read them, so a person signs what they read: one
// disaster in one language at a time, and 'places' for the emergency numbers
// and warnings of that language. What is not signed is left out of the site.
// What was changed after signing, or has run out, stops the build.

export const HELP_REVIEW_SCOPE =
  'A person read these exact words in this language and accepted them for publication. Any change to them must be read and signed again.';

const inLanguages = (value, codes) => {
  if (Array.isArray(value)) return value.map((item) => inLanguages(item, codes));
  if (!value || typeof value !== 'object') return value;
  const keysOf = Object.keys(value);
  const words = keysOf.length === LANGUAGES.length && LANGUAGES.every((code) => code in value);
  return Object.fromEntries((words ? codes : keysOf).map((key) => [key, inLanguages(value[key], codes)]));
};
const worksIn = (value, found = new Set()) => {
  if (Array.isArray(value)) value.forEach((item) => worksIn(item, found));
  else if (value && typeof value === 'object') {
    if (typeof value.work === 'string') found.add(value.work);
    Object.values(value).forEach((item) => worksIn(item, found));
  }
  return found;
};
const withWorks = (source, part) => ({ part, works: Object.fromEntries([...worksIn(part)].sort().map((id) => [id, source.works[id]])) });

// Everything a reader of this language sees of one part, as one string to hash.
export function partText(source, id, code) {
  const part = id === 'places' ? source.regions : source.hazards.find((hazard) => hazard.id === id);
  if (!part || !LANGUAGES.includes(code)) fail(`there is no part ${id}/${code} to sign`);
  return JSON.stringify(withWorks(source, inLanguages(part, [code])));
}

// receipt: { schema_version, scope, read: { 'flood/yue': { sha256, reviewed_at, next_review_due } } }
export function readSignatures(receipt, { source, today, hash }) {
  const signed = new Map();
  if (!receipt) return signed;
  keys(receipt, ['schema_version', 'scope', 'read'], [], 'receipt');
  if (receipt.schema_version !== 'mindicraft.disasters-review/2') fail('unsupported receipt');
  if (receipt.scope !== HELP_REVIEW_SCOPE) fail('the receipt must keep its scope');
  for (const [part, line] of Object.entries(receipt.read)) {
    keys(line, ['sha256', 'reviewed_at', 'next_review_due'], [], `receipt ${part}`);
    const [id, code] = part.split('/');
    if (line.sha256 !== hash(partText(source, id, code))) fail(`${part} changed after it was signed; a person must read and sign it again`);
    for (const key of ['reviewed_at', 'next_review_due']) if (!DATE.test(line[key])) fail(`${part}: ${key} must be YYYY-MM-DD`);
    const window = (Date.parse(line.next_review_due) - Date.parse(line.reviewed_at)) / 86_400_000;
    if (!(window > 0 && window <= MAX_REVIEW_WINDOW_DAYS)) fail(`${part}: the next review must fall within ${MAX_REVIEW_WINDOW_DAYS} days`);
    if (today > line.next_review_due) fail(`${part}: review expired on ${line.next_review_due}; read it again and sign`);
    signed.set(part, Object.freeze({ reviewed_at: line.reviewed_at, next_review_due: line.next_review_due }));
  }
  for (const part of signed.keys()) {
    const code = part.split('/')[1];
    if (!signed.has(`places/${code}`)) fail(`${part} is signed, but its emergency numbers are not: sign places/${code} too`);
  }
  return signed;
}

// What may be shown in one language: the signed disasters, or all in a draft.
export function editionFor(source, code, signed, draft = false) {
  const hazards = source.hazards.filter(({ id }) => draft || signed.has(`${id}/${code}`));
  return Object.freeze({ ...source, hazards });
}

// The same for tools: only signed words, in only the languages they were signed in.
export function publishedEdition(source, signed) {
  const codesOf = (id) => LANGUAGES.filter((code) => signed.has(`${id}/${code}`));
  const hazards = source.hazards.filter(({ id }) => codesOf(id).length).map((hazard) => inLanguages(hazard, codesOf(hazard.id)));
  const regions = codesOf('places').length ? inLanguages(source.regions, codesOf('places')) : [];
  const { works } = withWorks(source, { hazards, regions });
  return { schema_version: source.schema_version, checked_at: source.checked_at, works, hazards, regions };
}
