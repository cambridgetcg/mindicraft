import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { HAZARD_ORDER, HELP_PARTS, HELP_REVIEW_SCOPE, HOME_PLACES, homeFirst, prepareDisasters, readSignature } from '../guide/disasters.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const tree = JSON.parse(readFileSync(join(GUIDE, 'tree.json'), 'utf8'));
const slugs = new Set(tree.domains.flatMap((domain) => domain.guides.map((guide) => guide.slug)));
const four = (words) => ({ en: words, zh: words, yue: words, es: words });
const sources = [{ work: 'office', at: 'page 1', quote: 'move to higher ground now' }];
const step = (words) => ({ text: four(words), sources });
const edition = () => JSON.parse(JSON.stringify({
  schema_version: 'mindicraft.disasters/1', checked_at: '2026-12-28', reviewed_at: '2026-12-28', next_review_due: '2027-06-28',
  works: { office: { title: 'Advice', creator: 'An office', year: '2026', kind: 'guidance', language: 'en', rights: 'free to read, all rights reserved', rights_basis: 'stated', page_url: 'https://example.org/a', text_url: 'https://example.org/a' } },
  hazards: HAZARD_ORDER.map((id) => ({
    id, title: four(id), first: four('Do this first.'), guides: ['boil-water'], by_place: [], differs: [],
    ...Object.fromEntries(Object.entries(HELP_PARTS).map(([part, [least]]) => [part, Array.from({ length: least }, (_, i) => step(`${part} ${i}`))])),
  })),
  regions: [{ id: 'japan', name: four('Japan'), emergency: [], text_or_deaf: null, warnings: [], official: [] }, { id: 'hong-kong', name: four('Hong Kong'), emergency: [{ number: '999', for: four('all'), sources }], text_or_deaf: null, warnings: [{ name: 'T8', means: four('gale'), do: four('stay in'), sources }], official: [{ label: 'Observatory', url: 'https://www.hko.gov.hk/', purpose: four('warnings') }] }],
}));
const refuses = (change, pattern) => {
  const bad = edition();
  change(bad);
  assert.throws(() => prepareDisasters(bad, { slugs }), pattern);
};

test('a whole edition is accepted and counted', () => {
  const { counts } = prepareDisasters(edition(), { slugs });
  assert.equal(counts.hazards, HAZARD_ORDER.length);
  assert.equal(counts.works, 1);
});

test('no step stands without an official sentence, and none for the trapped or the helper may be missing', () => {
  refuses((s) => { s.hazards[0].now[0].sources = []; }, /needs 1 to 8/u);
  refuses((s) => { s.hazards[0].trapped = []; }, /trapped needs 1 to 4/u);
  refuses((s) => { s.hazards[0].helping = []; }, /helping needs 1 to 3/u);
  refuses((s) => { s.hazards[0].now[0].sources[0] = { work: 'rumour', at: 'x', quote: 'y' }; }, /unknown work/u);
});

test('every language, every hazard, a real number and a near review date are required', () => {
  refuses((s) => { delete s.hazards[3].now[0].text.yue; }, /missing yue/u);
  refuses((s) => { s.hazards.pop(); }, /hazards must be, in order/u);
  refuses((s) => { s.regions[1].emergency[0].number = 'call us'; }, /not a phone number/u);
  refuses((s) => { s.next_review_due = '2028-01-01'; }, /within 184 days/u);
});

test('where official advice differs, a choice sits on one real step and names real places', () => {
  const choice = () => ({
    part: 'now', step: 0, about: four('Which way'), elsewhere: { says: four('Go up.'), sources },
    rows: ['hong-kong', 'japan'].map((place) => ({ place, who: four('An office'), says: four('Go.'), sources })),
  });
  const good = edition();
  good.hazards[0].by_place = [choice()];
  assert.equal(prepareDisasters(good, { slugs }).counts.choices, 1);
  refuses((s) => { s.hazards[0].by_place = [{ ...choice(), step: 9 }]; }, /belongs to no step/u);
  refuses((s) => { s.hazards[0].by_place = [choice(), choice()]; }, /second choice on one step/u);
  refuses((s) => { s.hazards[0].by_place = [choice()]; s.hazards[0].by_place[0].rows[0].place = 'atlantis'; }, /unknown place/u);
  refuses((s) => { s.hazards[0].by_place = [choice()]; s.hazards[0].by_place[0].rows[1].place = 'hong-kong'; }, /twice/u);
  refuses((s) => { s.hazards[0].by_place = [choice()]; s.hazards[0].by_place[0].rows[0].sources = []; }, /needs 1 to 8/u);
});

test('each edition reads its own places first, and nobody is left out', () => {
  const rows = ['japan', 'mexico', 'hong-kong', 'united-kingdom', 'spain', 'mainland-china'];
  const first = (code) => homeFirst(code, rows, (row) => row);
  assert.deepEqual(first('yue').own, ['hong-kong']);
  assert.deepEqual(first('zh').own, ['mainland-china', 'hong-kong']);
  assert.deepEqual(first('es').own, ['spain', 'mexico']);
  assert.deepEqual(first('en').own, ['united-kingdom', 'hong-kong']);
  for (const code of Object.keys(HOME_PLACES)) assert.deepEqual(Object.values(first(code)).flat().sort(), [...rows].sort());
});

test('unsigned is left out; signed and then changed, or run out, stops the build', () => {
  const source = edition();
  const digest = 'sha256:abc';
  const receipt = { schema_version: 'mindicraft.disasters-review/1', reviewed_at: '2026-12-28', next_review_due: '2027-06-28', scope: HELP_REVIEW_SCOPE, sha256: digest };
  assert.equal(readSignature(null, { digest, source, today: '2026-12-29' }), null);
  assert.deepEqual(readSignature(receipt, { digest, source, today: '2026-12-29' }), { reviewed_at: '2026-12-28', next_review_due: '2027-06-28' });
  assert.throws(() => readSignature(receipt, { digest: 'sha256:other', source, today: '2026-12-29' }), /changed after it was signed/u);
  assert.throws(() => readSignature(receipt, { digest, source, today: '2027-06-29' }), /review expired/u);
});

test('the edition in the repository, when there is one, holds the rules', { skip: !existsSync(join(GUIDE, 'disasters.json')) }, () => {
  const bytes = readFileSync(join(GUIDE, 'disasters.json'));
  prepareDisasters(JSON.parse(bytes.toString('utf8')), { slugs });
  assert.match(`sha256:${createHash('sha256').update(bytes).digest('hex')}`, /^sha256:[0-9a-f]{64}$/u);
});
