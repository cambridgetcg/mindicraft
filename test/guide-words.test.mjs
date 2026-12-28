import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// "How to use this guide" explains what a reader sees at the top of a page, so
// it has to use the words the page shows. Those words live in langs.json.
const at = (path) => new URL(`../guide/${path}`, import.meta.url);
const { languages } = JSON.parse(readFileSync(at('langs.json'), 'utf8'));
const tree = JSON.parse(readFileSync(at('tree.json'), 'utf8'));
const text = (code, path) => readFileSync(at(`content/${code}/${path}.md`), 'utf8');
const body = (code) => text(code, 'begin/read-this-guide').replace(/^---\n[\s\S]*?\n---\n/, '');
const titleOf = (code, path) => text(code, path).match(/^title: (.*)$/m)[1];

test('How to use this guide names every label the way the page does', () => {
  for (const { code, strings } of languages) {
    const [step] = body(code).match(/^2\. [\s\S]*?(?=^3\. )/m);
    for (const label of [strings.evidenceAsserted, strings.youNeedFirst, strings.fieldCard.glance, strings.fieldCard.print])
      assert.ok(step.includes(`   - **${label}**`), `${code}: step 2 has no line for "${label}"`);
    assert.ok(step.includes(strings.evidenceTested), `${code}: "${strings.evidenceTested}"`);
    assert.ok(step.includes(strings.fieldCard.headings.watch), `${code}: where the printed card ends`);

    const words = ['easy', 'steady', 'hard', 'mastery'].map((level) => strings.difficultyWords[level]);
    const levels = step.split('\n').find((line) => line.includes(words[3]));
    const quoted = [...levels.replace(/\*\*.*?\*\*/u, '').matchAll(/["“「*](.+?)["”」*]/gu)].map(([, word]) => word);
    assert.deepEqual(quoted, words, `${code}: the four levels, in order`);
  }
});

test('and it goes on using them wherever it sends the reader back to a label', () => {
  const quote = { en: ['"', '"'], zh: ['“', '”'], yue: ['「', '」'], es: ['"', '"'] };
  for (const { code, strings } of languages) {
    const [open, close] = quote[code];
    const rest = body(code).replace(/^2\. [\s\S]*?(?=^3\. )/m, '');
    const said = `${open}${strings.youNeedFirst}${close}`;
    assert.equal(rest.split(said).length - 1, 3, `${code}: ${said} in step 3, in the warnings and at the end`);
    assert.ok(rest.includes(`${open}${strings.unlocks}${close}`), `${code}: ${strings.unlocks}`);
    for (const path of ['begin/stay-calm-take-stock', 'begin/rule-of-threes'])
      assert.ok(rest.includes(titleOf(code, path)), `${code}: names ${path} by its title`);
  }
});

test('and never by the names only the files use', () => {
  for (const { code } of languages) {
    assert.doesNotMatch(body(code), /needs list|\b(steady|mastery)\b|\*\*(summary|difficulty|time|needs)\b/, code);
    if (code !== 'en') assert.doesNotMatch(body(code), /\b(needs|summary|difficulty|time|easy|hard)\b/, code);
  }
});

test('its example of a shelf mark is a guide that exists', () => {
  assert.ok(tree.domains[8].guides[2], 'IX·3');
  for (const { code } of languages) assert.match(body(code), /IX·3/, code);
});
