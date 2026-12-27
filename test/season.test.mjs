import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { prepareSeason, seasonWords } from '../guide/season.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8'));
const source = read('season.json');
const tree = read('tree.json');
const languages = read('langs.json').languages.map((language) => language.code);
const slugs = new Set(tree.domains.flatMap((domain) => domain.guides.map((guide) => guide.slug)));
const copy = () => structuredClone(source);
const prepare = (value = copy(), today = source.as_of) => prepareSeason(value, { slugs, languages, today });
// These tests check the rules, not this edition: each breaks one rule in a copy
// of the committed season, counting from its own dates, so a new edition passes
// them unchanged and a careless one does not.
const shift = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

test('the committed season is valid in every language and current on its own date', () => {
  const season = prepare();
  assert.equal(season.current, true);
  assert.deepEqual(Object.keys(season.languages), languages);
  assert.equal(Object.isFrozen(season.languages.en.places[0].sources), true);
});

test('the season comes down the day after its check date, and not before', () => {
  assert.equal(prepare(copy(), source.check_by).current, true);
  assert.equal(prepare(copy(), shift(source.check_by, 1)).current, false);
});

test('a check date cannot be pushed far past the outlook it rests on', () => {
  const value = copy();
  value.outlook.next_update = shift(value.outlook.published, 1);
  value.check_by = shift(value.outlook.published, 45);
  assert.equal(prepare(value).current, true);
  value.check_by = shift(value.outlook.published, 46);
  assert.throws(() => prepare(value), /within 45 days/u);
});

test('a check date cannot fall before the next official update', () => {
  const value = copy();
  value.outlook.published = value.as_of;
  value.outlook.next_update = shift(value.as_of, 10);
  value.check_by = shift(value.as_of, 10);
  assert.equal(prepare(value).current, true);
  value.check_by = shift(value.as_of, 9);
  assert.throws(() => prepare(value), /next official update/u);
});

test('an edition cannot be dated before the outlook it rests on, or checked before it is written', () => {
  const early = copy();
  early.as_of = shift(early.outlook.published, -1);
  assert.throws(() => prepare(early), /as_of cannot come before the outlook/u);
  const backwards = copy();
  backwards.check_by = shift(backwards.as_of, -1);
  assert.throws(() => prepare(backwards), /check_by cannot come before as_of/u);
});

test('every guide named must exist', () => {
  const printed = copy();
  printed.print.push('read-the-tides');
  assert.throws(() => prepare(printed), /unknown guide read-the-tides/u);
  const placed = copy();
  placed.languages.es.places[0].guides = ['boil-water', 'boil-water'];
  assert.throws(() => prepare(placed), /repeats a guide/u);
});

test('every language is present, and only those', () => {
  const missing = copy();
  delete missing.languages.yue;
  assert.throws(() => prepare(missing), /missing yue/u);
  const extra = copy();
  extra.languages.fr = extra.languages.en;
  assert.throws(() => prepare(extra), /unknown field fr/u);
});

test('every claim carries an https source', () => {
  const none = copy();
  none.languages.en.places[0].sources = [];
  assert.throws(() => prepare(none), /1–3 sources/u);
  const plain = copy();
  plain.languages.zh.places[0].sources[0].url = 'http://www.hko.gov.hk/';
  assert.throws(() => prepare(plain), /must use https/u);
});

test('the source line and the stale note keep their dates', () => {
  const value = copy();
  value.languages.es.source_line = value.languages.es.source_line.replace('{check_by}', 'pronto');
  assert.throws(() => prepare(value), /source_line must contain \{check_by\}/u);
  const stale = copy();
  stale.languages.zh.stale = '可能已经过时。';
  assert.throws(() => prepare(stale), /stale must contain \{check_by\}/u);
});

test('dates and the sea number are written the way each reader writes them', () => {
  // Fixed dates and numbers, so the exact wording is checked in any edition.
  const value = copy();
  value.outlook.published = '2026-10-08';
  value.as_of = '2026-10-14';
  value.outlook.next_update = '2026-11-12';
  value.check_by = '2026-11-19';
  value.sea_anomaly_c = 2.1;
  value.sea_relative_c = 1;
  value.sea_anomaly_month = '2026-09';
  const season = prepare(value, '2026-10-14');
  const en = seasonWords(season, 'en');
  assert.equal(en.published, '8 October 2026');
  assert.equal(en.anomaly, '2.1\u00a0°C');
  assert.equal(en.relative, '1.0\u00a0°C');
  assert.equal(en.month, 'September');
  const es = seasonWords(season, 'es');
  assert.equal(es.checkBy, '19 de noviembre de 2026');
  assert.equal(es.anomaly, '2,1\u00a0°C');
  assert.equal(es.relative, '1,0\u00a0°C');
  assert.equal(es.month, 'septiembre');
  const zh = seasonWords(season, 'zh');
  assert.equal(zh.nextUpdate, '2026年11月12日');
  assert.equal(zh.month, '9月');
  const yue = seasonWords(season, 'yue');
  assert.equal(yue.published, '2026年10月8日');
  assert.equal(yue.month, '9月');
});

test('a slot nobody fills is refused, so raw {text} never ships', () => {
  const caption = copy();
  caption.languages.es.diagram.caption += ' {mes}';
  assert.throws(() => prepare(caption), /unknown slot \{mes\}/u);
  for (const field of ['place', 'ahead', 'so_far']) {
    const value = copy();
    const place = value.languages.yue.places[0];
    place[field] = `${place[field] ?? '近況'}{check_by}`;
    assert.throws(() => prepare(value), /unknown slot \{check_by\}/u, field);
  }
});

test('the sea number must be a warm anomaly, as the words say', () => {
  for (const value of [-1.2, 0, Number.NaN, '2.1']) {
    const season = copy();
    season.sea_anomaly_c = value;
    assert.throws(() => prepare(season), /warm anomaly/u, String(value));
  }
});

test('the sea has two numbers, and the caption gives the reader both and their source', () => {
  // NOAA's index can only be the smaller one: the caption says the rest of the
  // tropics are warm too.
  for (const value of [-0.4, 0, source.sea_anomaly_c, source.sea_anomaly_c + 0.1, Number.NaN, '2.3', null]) {
    const season = copy();
    season.sea_relative_c = value;
    assert.throws(() => prepare(season), /sea_relative_c must be above 0 °C and below sea_anomaly_c/u, String(value));
  }
  for (const code of languages) {
    for (const slot of ['{anomaly}', '{relative}', '{source}']) {
      const season = copy();
      const { diagram } = season.languages[code];
      diagram.caption = diagram.caption.replace(slot, '');
      assert.throws(() => prepare(season), { message: `season: languages.${code}.diagram.caption must contain ${slot}` });
    }
  }
  const plain = copy();
  plain.sea_anomaly_url = 'http://wmo.int/';
  assert.throws(() => prepare(plain), /sea_anomaly_url must use https/u);
});

test('what is expected and what has happened are written apart', () => {
  const joined = copy();
  const [place] = joined.languages.en.places;
  delete place.so_far;
  assert.throws(() => prepare(joined), /missing so_far/u);
  // Nothing to report is said with null, never with an empty line.
  place.so_far = null;
  assert.equal(prepare(joined).languages.en.places[0].so_far, null);
  place.so_far = ' ';
  assert.throws(() => prepare(joined), /so_far must be non-empty/u);
  // An outcome alone is not an outlook.
  const outcome = copy();
  outcome.languages.en.places[0].ahead = null;
  assert.throws(() => prepare(outcome), /ahead must be non-empty/u);
  const label = copy();
  delete label.languages.zh.so_far;
  assert.throws(() => prepare(label), /languages\.zh is missing so_far/u);
});

test('a place offers the card its risk calls for', () => {
  const lean = (leans, guides) => {
    const value = copy();
    Object.assign(value.languages.es.places[0], { leans, guides });
    return () => prepare(value);
  };
  // Storing water is no answer to a flood.
  assert.throws(lean(['wet'], ['carry-and-store-water']), /leans wet and must offer spot-danger/u);
  assert.throws(lean(['dry'], ['spot-danger']), /leans dry and must offer carry-and-store-water/u);
  assert.throws(lean(['cold'], []), /leans cold and must offer stay-warm-no-fire/u);
  assert.throws(lean(['wet', 'dry'], ['spot-danger']), /leans dry and must offer carry-and-store-water/u);
  assert.doesNotThrow(lean(['wet', 'dry'], ['spot-danger', 'carry-and-store-water']));
  assert.doesNotThrow(lean(['warm'], []));
  assert.doesNotThrow(lean([], []));
  assert.throws(lean(['windy'], []), /unknown lean windy/u);
  assert.throws(lean(['warm', 'warm'], []), /list without repeats/u);
  assert.throws(lean('warm', []), /list without repeats/u);
  const words = copy();
  delete words.languages.yue.leans.cold;
  assert.throws(() => prepare(words), /leans is missing cold/u);
});
