// Where the book's claims come from: named works, quoted at an address, kept
// apart from what a model knows without a source. Pure rules, no file, clock
// or network work. Sources are checked by hand-run tools/check-sources.py,
// which opens every address and looks for every quotation.

const SCHEMA_VERSION = 'mindicraft.sources/1';
const LANGUAGES = ['en', 'zh', 'yue', 'es'];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
export const SOURCE_KINDS = Object.freeze(['book', 'manual', 'paper', 'guidance', 'reference']);
export const SOURCE_RELATIONS = Object.freeze(['supports', 'history', 'deeper', 'differs']);
export const NOTE_CONFIDENCE = Object.freeze(['high', 'medium', 'low']);

// Where a mistake can hurt someone, an old book is history and never support:
// these guides need a current source for the claim a life depends on.
export const NEEDS_CURRENT = Object.freeze([
  'boil-water', 'filter-water', 'carry-and-store-water', 'forage-safely', 'easy-wild-foods', 'clean-your-catch',
  'dry-food', 'smoke-food', 'ferment-vegetables', 'root-cellar', 'make-soap', 'ash-lye', 'burn-lime',
  'dig-a-latrine', 'treat-cuts', 'burns-breaks-sprains', 'fever-and-belly-care', 'stop-sickness-spreading',
  'care-for-teeth', 'when-to-get-help', 'help-a-birth', 'keep-clean', 'milk-an-animal', 'butter-and-cheese',
  'animal-health', 'smelt-copper', 'dig-a-well', 'indoor-hearth', 'fell-and-split-wood', 'make-charcoal',
]);

const fail = (message) => {
  throw new Error(`sources: ${message}`);
};
const object = (value, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value;
};
const keys = (value, required, optional, label) => {
  object(value, label);
  for (const key of required) if (!(key in value)) fail(`${label} is missing ${key}`);
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) fail(`${label} has unknown field ${key}`);
  }
};
const text = (value, label, max = 700) => {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) fail(`${label} must be trimmed text`);
  if (value.length > max) fail(`${label} is longer than ${max} characters`);
  if (/<[/!a-z]/iu.test(value)) fail(`${label} must be plain text`);
  return value;
};
const address = (value, label) => {
  text(value, label, 600);
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${label} must be a web address`);
  }
  if (url.protocol !== 'https:' || url.username || url.password) fail(`${label} must be plain https`);
};
const inEveryLanguage = (value, label, max) => {
  keys(value, LANGUAGES, [], label);
  for (const code of LANGUAGES) text(value[code], `${label}.${code}`, max);
};

export function prepareSources(source, { slugs }) {
  keys(source, ['schema_version', 'checked_at', 'note_made_by', 'works', 'guides'], [], 'sources');
  if (source.schema_version !== SCHEMA_VERSION) fail('unsupported schema_version');
  if (!DATE.test(source.checked_at)) fail('checked_at must be YYYY-MM-DD');
  text(source.note_made_by, 'note_made_by');

  const usedBy = new Map();
  for (const [id, work] of Object.entries(object(source.works, 'works'))) {
    const label = `work ${id}`;
    if (!SLUG.test(id)) fail(`${label} needs a kebab-case id`);
    keys(
      work,
      ['title', 'creator', 'year', 'kind', 'language', 'rights', 'rights_basis', 'page_url', 'text_url'],
      ['title_en', 'recorded_from'],
      label
    );
    for (const key of ['title', 'creator', 'year', 'language', 'rights', 'rights_basis']) text(work[key], `${label}.${key}`);
    for (const key of ['title_en', 'recorded_from']) if (key in work) text(work[key], `${label}.${key}`);
    if (!SOURCE_KINDS.includes(work.kind)) fail(`${label} has unknown kind ${work.kind}`);
    address(work.page_url, `${label}.page_url`);
    address(work.text_url, `${label}.text_url`);
    usedBy.set(id, []);
  }

  const counts = { guides: 0, works: 0, quotations: 0, plates: 0, notes: 0 };
  for (const [slug, entry] of Object.entries(object(source.guides, 'guides'))) {
    if (!slugs.has(slug)) fail(`unknown guide ${slug}`);
    keys(entry, ['sources'], ['plate', 'note'], slug);
    if (!Array.isArray(entry.sources)) fail(`${slug}.sources must be a list`);
    entry.sources.forEach((item, i) => {
      const label = `${slug}.sources[${i}]`;
      keys(item, ['work', 'at', 'relation', 'claim', 'quote', 'says'], [], label);
      if (!usedBy.has(item.work)) fail(`${label} names an unknown work ${item.work}`);
      if (!SOURCE_RELATIONS.includes(item.relation)) fail(`${label} has unknown relation ${item.relation}`);
      text(item.at, `${label}.at`);
      text(item.claim, `${label}.claim`);
      text(item.quote, `${label}.quote`, 480);
      inEveryLanguage(item.says, `${label}.says`);
      if (!usedBy.get(item.work).includes(slug)) usedBy.get(item.work).push(slug);
      counts.quotations += 1;
    });
    if (NEEDS_CURRENT.includes(slug) && entry.sources.length) {
      const current = entry.sources.some((item) => {
        const work = source.works[item.work];
        return item.relation !== 'history' && ['guidance', 'paper', 'reference', 'manual'].includes(work.kind) && Number(work.year.match(/\d{4}/u)?.[0]) >= 1990;
      });
      if (!current) fail(`${slug} can hurt someone and needs a current source, not only an old one`);
    }
    if (entry.plate) {
      const { plate } = entry;
      keys(plate, ['file', 'width', 'height', 'title', 'creator', 'year', 'rights', 'rights_basis', 'page_url', 'shows'], [], `${slug}.plate`);
      if (!/^[a-z0-9-]+\.webp$/u.test(plate.file)) fail(`${slug}.plate.file must be a local webp`);
      for (const key of ['width', 'height']) if (!Number.isInteger(plate[key]) || plate[key] < 100) fail(`${slug}.plate.${key}`);
      for (const key of ['title', 'creator', 'year', 'rights', 'rights_basis']) text(plate[key], `${slug}.plate.${key}`);
      address(plate.page_url, `${slug}.plate.page_url`);
      inEveryLanguage(plate.shows, `${slug}.plate.shows`);
      counts.plates += 1;
    }
    if (entry.note) {
      keys(entry.note, ['text', 'test', 'confidence'], [], `${slug}.note`);
      inEveryLanguage(entry.note.text, `${slug}.note.text`);
      inEveryLanguage(entry.note.test, `${slug}.note.test`);
      if (!NOTE_CONFIDENCE.includes(entry.note.confidence)) fail(`${slug}.note.confidence`);
      counts.notes += 1;
    }
    if (entry.sources.length) counts.guides += 1;
  }
  for (const [id, users] of usedBy) if (!users.length) fail(`work ${id} is used by no guide`);
  counts.works = usedBy.size;

  // One guide's entry, with each work's own record folded in.
  const forGuide = (slug, code = 'en') => {
    const entry = source.guides[slug];
    if (!entry) return { sources: [], plate: null, model_note: null };
    return {
      sources: entry.sources.map(({ work: id, at, relation, claim, quote, says }) => {
        const work = source.works[id];
        return {
          work: id, title: work.title, ...(work.title_en ? { title_en: work.title_en } : {}),
          creator: work.creator, year: work.year, kind: work.kind, language: work.language,
          at, relation, claim, says: says[code], quote,
          ...(work.recorded_from ? { recorded_from: work.recorded_from } : {}),
          rights: work.rights, url: work.page_url, text_url: work.text_url,
        };
      }),
      plate: entry.plate ? { ...entry.plate, file: `/plates/${entry.plate.file}`, shows: entry.plate.shows[code] } : null,
      model_note: entry.note
        ? {
            text: entry.note.text[code], test: entry.note.test[code], confidence: entry.note.confidence,
            made_by: source.note_made_by, basis: 'model knowledge, no source, untested',
          }
        : null,
    };
  };

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    checkedAt: source.checked_at,
    noteMadeBy: source.note_made_by,
    counts: Object.freeze(counts),
    works: Object.entries(source.works).map(([id, work]) => ({ id, ...work, used_by: usedBy.get(id) })),
    forGuide,
  });
}
