import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { marked } from '../guide/node_modules/marked/lib/marked.esm.js';
import { countItems, numberSteps, splitFieldCard } from '../guide/field-card.mjs';

const at = (path) => new URL(`../guide/${path}`, import.meta.url);
const tree = JSON.parse(readFileSync(at('tree.json'), 'utf8'));
const { languages } = JSON.parse(readFileSync(at('langs.json'), 'utf8'));
const guides = tree.domains.flatMap((domain) =>
  domain.guides.map((guide) => ({ ...guide, domain: domain.key }))
);
const read = (code, domain, slug) => {
  const file = at(`content/${code}/${domain}/${slug}.md`);
  if (!existsSync(file)) return null;
  const [, front, body] = readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = Object.fromEntries(
    front.split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()])
  );
  return { meta, body };
};
const LINK = /\[([^\]]+)\]\((\/[^)\s]*)\)/gu;

const WELCOME = 'welcome-a-stranger';
const welcome = guides.find((guide) => guide.slug === WELCOME);

test('a link from one guide to another opens a real guide in the same language', () => {
  let found = 0;
  for (const { code } of languages)
    for (const { domain, slug } of guides) {
      const doc = read(code, domain, slug);
      if (!doc) continue;
      for (const [, text, href] of doc.body.matchAll(LINK)) {
        const where = `${code}/${domain}/${slug} -> ${href}`;
        const parts = href.split('#')[0].split('/').filter(Boolean);
        if (!languages.some((language) => language.code === parts[0])) continue; // another shelf, such as /wildfire/
        assert.equal(parts[0], code, `${where}: leaves the reader's language`);
        if (parts.length < 3) continue;
        assert.ok(href.split('#')[0].endsWith('/'), `${where}: needs its closing slash`);
        const target = guides.find((guide) => guide.domain === parts[1] && guide.slug === parts[2]);
        assert.ok(target, `${where}: no such guide`);
        if (slug === WELCOME || target.slug === WELCOME) {
          const title = (read(code, target.domain, target.slug) || read('en', target.domain, target.slug)).meta.title;
          assert.equal(text, title, `${where}: the link names the guide it opens`);
        }
        found += 1;
      }
    }
  assert.ok(found >= 4 * languages.length, 'the welcome guide and its neighbours are linked in every language');
});

test('the welcome guide is one card with two sides, the same in every language', () => {
  // Which side a step belongs to is said in its own bold opening, because the
  // glance prints that opening alone.
  const sides = {
    en: { Host: 'host', Guest: 'guest', Both: 'both' },
    zh: { 待客: 'host', 做客: 'guest', 主客都要: 'both' },
    yue: { 主人家: 'host', 人客: 'guest', 兩邊都要: 'both' },
    es: { 'Si recibes': 'host', 'Si llegas': 'guest', 'Los dos': 'both' },
  };
  const shapes = languages.map(({ code, strings }) => {
    const doc = read(code, welcome.domain, WELCOME);
    assert.ok(doc, `${code}: translated`);
    assert.equal(doc.meta.difficulty, welcome.difficulty);
    assert.equal(doc.meta.needs, `[${welcome.needs.join(', ')}]`);
    const card = splitFieldCard(doc.body, strings.fieldCard.headings);
    assert.ok(card, `${code}: lays out as a card`);
    const part = (kind) => card.front.find((section) => section.kind === kind).markdown;
    const steps = numberSteps(marked.parse(part('steps')));
    assert.ok(steps.leads, `${code}: every step opens with bold`);
    assert.ok(steps.leads.every(({ whole }) => whole), `${code}: every bold opening is a whole sentence`);
    assert.doesNotMatch(marked.parse(doc.body), /\*\*/u, `${code}: no literal asterisks`);
    return {
      sides: steps.leads.map(({ html }) => sides[code][html.split(/[:：]/u)[0]]),
      need: countItems(part('need')),
      watch: countItems(part('watch')),
      back: card.back.map(({ markdown }) => countItems(markdown)),
      links: [...doc.body.matchAll(LINK)].map(([, , href]) => href.replace(`/${code}/`, '/')),
    };
  });
  for (const shape of shapes) assert.deepEqual(shape, shapes[0]);
  assert.ok(shapes[0].sides.includes('host') && shapes[0].sides.includes('guest') && !shapes[0].sides.includes(undefined));
});
