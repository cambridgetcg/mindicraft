import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NEEDS_CURRENT, prepareSources } from '../guide/sources.mjs';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const tree = JSON.parse(readFileSync(join(GUIDE, 'tree.json'), 'utf8'));
const slugs = new Set(tree.domains.flatMap((domain) => domain.guides.map((guide) => guide.slug)));
const four = (words) => ({ en: words, zh: words, yue: words, es: words });
const edition = () => ({
  schema_version: 'mindicraft.sources/1',
  checked_at: '2026-12-28',
  note_made_by: 'a model',
  works: {
    'old-book': {
      title: 'An Old Book', creator: 'Someone', year: '1906', kind: 'book', language: 'en', rights: 'public domain',
      rights_basis: 'published 1906', page_url: 'https://example.org/book', text_url: 'https://example.org/book.txt',
    },
    'new-advice': {
      title: 'Advice', creator: 'An office', year: '2024', kind: 'guidance', language: 'en', rights: 'free to read, all rights reserved',
      rights_basis: 'stated on the page', page_url: 'https://example.org/advice', text_url: 'https://example.org/advice',
    },
  },
  guides: {
    'boil-water': {
      sources: [
        { work: 'old-book', at: 'ch. 1', relation: 'history', claim: 'boiling', quote: 'boil it well before you drink it', says: four('Boil it.') },
        { work: 'new-advice', at: 'step 2', relation: 'supports', claim: 'one minute', quote: 'a rolling boil for one minute', says: four('One minute.') },
      ],
      note: { text: four('An idea.'), test: four('Try it.'), confidence: 'low' },
    },
  },
});
const refuses = (change, pattern) => {
  const bad = edition();
  change(bad);
  assert.throws(() => prepareSources(bad, { slugs }), pattern);
};

test('the published edition of the sources holds its own rules', () => {
  const published = prepareSources(JSON.parse(readFileSync(join(GUIDE, 'sources.json'), 'utf8')), { slugs });
  for (const slug of NEEDS_CURRENT) assert.ok(slugs.has(slug), `${slug} is a guide`);
  assert.ok(published.counts.guides <= slugs.size);
});

test('a guide gets its sources whole, and the note apart from them', () => {
  const prepared = prepareSources(edition(), { slugs });
  const { sources, model_note: note, plate } = prepared.forGuide('boil-water', 'es');
  assert.equal(sources.length, 2);
  assert.equal(sources[1].title, 'Advice');
  assert.equal(note.basis, 'model knowledge, no source, untested');
  assert.equal(plate, null);
  assert.ok(sources.every((source) => source.quote && source.url && source.rights));
  assert.deepEqual(prepared.forGuide('spark-fire'), { sources: [], plate: null, model_note: null });
  assert.deepEqual(prepared.works[0].used_by, ['boil-water']);
});

test('where a mistake can hurt, an old book alone is refused', () => {
  refuses((s) => { s.guides['boil-water'].sources.pop(); delete s.works['new-advice']; }, /needs a current source/u);
  refuses((s) => { s.guides['boil-water'].sources[1].relation = 'history'; }, /needs a current source/u);
});

test('unknown guides, works, relations and fields are refused', () => {
  refuses((s) => { s.guides['make-gold'] = { sources: [] }; }, /unknown guide/u);
  refuses((s) => { s.guides['boil-water'].sources[0].work = 'no-book'; }, /unknown work/u);
  refuses((s) => { s.guides['boil-water'].sources[0].relation = 'proves'; }, /unknown relation/u);
  refuses((s) => { s.works['old-book'].score = 9; }, /unknown field/u);
  refuses((s) => { s.works['unused'] = { ...s.works['old-book'] }; }, /used by no guide/u);
});

test('every language, plain text and plain https are required', () => {
  refuses((s) => { delete s.guides['boil-water'].sources[0].says.yue; }, /missing yue/u);
  refuses((s) => { s.guides['boil-water'].sources[0].quote = '<b>boil</b>'; }, /plain text/u);
  refuses((s) => { s.works['old-book'].page_url = 'http://example.org/'; }, /plain https/u);
});
