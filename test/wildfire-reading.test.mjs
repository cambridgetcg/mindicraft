import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { fillWildfireWords, prepareWildfireHelp } from '../guide/wildfire.mjs';
import { assertWildfireReading, wildfireReading } from '../guide/wildfire-reading.mjs';

const read = (name) => readFileSync(new URL(`../guide/${name}`, import.meta.url), 'utf8');
const edition = JSON.parse(read('wildfire.json'));
for (const entry of edition.sources) entry.observed_at = edition.reviewed_at;
const prepared = prepareWildfireHelp(edition, {
  sourceBytes: JSON.stringify(edition),
  today: edition.reviewed_at,
});

// A plain page and two plain texts with the right words. The page that build.mjs
// makes is compared in the build and again in verify-wildfire-build.mjs.
const escapeHtml = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const reading = wildfireReading(prepared);
const words = (piece) => fillWildfireWords(edition, String(piece));
const tag = ({ mark }) => {
  if (mark === 'folded') return '<details class="x"></details>\n';
  const [, kind, value] = mark.match(/^(to|place|named by) (.*)$/u);
  const name = { to: 'href', place: 'id', 'named by': 'aria-labelledby' }[kind];
  return `<a ${name}="${escapeHtml(value)}"></a>\n`;
};
const [title, site, search, sharedTitle, shared, ...rest] = reading.html;
const files = {
  html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)} · ${site}</title>
<meta name="description" content="${escapeHtml(search)}">
<meta property="og:title" content="${escapeHtml(sharedTitle)}">
<meta property="og:description" content="${escapeHtml(shared)}">
</head>
<body>
<main>
${rest.map((piece) => (piece.mark ? tag(piece) : `<p>${escapeHtml(words(piece))}</p>\n`)).join('')}</main>
</body>
</html>`,
  leaveNow: reading.leaveNow.map(words).join('\n'),
  quick: reading.quick.map(words).join('\n'),
};
const check = (changed) => assertWildfireReading(prepared, { ...files, ...changed });
const refuses = (name, from, to, reason = /wildfire-reading: .*differs from the signed file/u) => {
  assert.ok(files[name].includes(from), from);
  assert.throws(() => check({ [name]: files[name].replace(from, to) }), reason, `${from} -> ${to}`);
};

test('files with the signed words in the signed order pass, however their lines are broken', () => {
  assert.doesNotThrow(() => check({}));
  assert.doesNotThrow(() => check({ quick: files.quick.replaceAll(' ', '\n') }));
});

test('changed, added, and missing words stop the build', () => {
  refuses('html', 'Take shelter now.', 'Drive out anyway.');
  refuses('html', '<p>Cannot get out.</p>', '<p>Wait here.</p>');
  refuses('html', '<p>Take shelter now.</p>', '<p>Take shelter now.</p><p>Or drive.</p>');
  refuses('html', '<p>Take shelter now.</p>\n', '');
  refuses('html', '</main>', '<p>Drive out.</p></main>', /goes on after the signed words/u);
  refuses('leaveNow', 'Follow local alerts', 'Ignore local alerts');
  refuses('leaveNow', 'Do not take shortcuts', 'Take shortcuts');
  refuses('quick', 'Boiling does not remove', 'Boiling does remove');
  assert.throws(() => check({ quick: `${files.quick}\n911` }), /goes on after the signed words/u);
  assert.throws(() => check({ quick: files.quick.slice(0, -200) }), /found: {2}\(the end\)|differs/u);
});

test('words that only search engines, link previews, or screen readers show count too', () => {
  refuses('html', `<title>${escapeHtml(title)}`, '<title>Stay home');
  refuses('html', escapeHtml(search), 'Fires are harmless.');
  refuses('html', escapeHtml(shared), 'Fires are harmless.');
  refuses('html', '</head>', '<meta name="twitter:description" content="Drive out"></head>');
  refuses('html', '<p>Take shelter now.</p>', '<p aria-label="Drive out">Take shelter now.</p>');
  for (const attribute of ['title="Drive out"', 'alt="Drive out"', 'style="color:white"']) {
    refuses('html', '<p>Take shelter now.</p>', `<p ${attribute}>Take shelter now.</p>`, /is not expected on the page/u);
  }
  for (const [from, to] of [
    ['<p>Take shelter now.</p>', '<p hidden>Take shelter now.</p>'],
    ['<p>Take shelter now.</p>', '<!-- <p>Take shelter now.</p> -->'],
    ['</main>', '<script>document.write("Drive out")</script></main>'],
    ['</main>', '<img alt="Drive out"></main>'],
    ['Take shelter now.', '&#68;rive out.'],
  ]) {
    refuses('html', from, to, /cannot read/u);
  }
  refuses('html', '<main>', '<main hidden>', /must have one plain <main>/u);
  refuses('html', '<p>Take shelter now.</p>', '<details class="x"><p>Take shelter now.</p></details>');
});

test('order counts: steps, countries, links, and numbers stay with their own words', () => {
  refuses('html', 'href="#leave-now-take-shelter"', 'href="#leave-now-official-route"');
  refuses('html', 'href="#leave-now-cannot-leave"', 'href="#leave-now"');
  refuses('html', 'id="leave-now-take-shelter"', 'id="leave-now-shelter"');
  refuses('html', 'href="tel:112"', 'href="tel:911"');
  refuses('html', 'href="https://www.gov.uk/alerts"', 'href="https://www.gov.uk/alerts-old"');
  const swap = (text, a, b) => text.replace(a, '@@').replace(b, a).replace('@@', b);
  for (const [name, a, b] of [
    ['html', '<p>Cannot get out.</p>', '<p>In a car or on foot.</p>'],
    ['html', 'href="tel:000"', 'href="tel:111"'],
    ['html', '<p>112</p>', '<p>999</p>'],
    ['leaveNow', 'Triple Zero (000)', '\n111'],
    ['leaveNow', 'Go to step 5.', 'Go to step 6.'],
    ['quick', edition.paths[0].steps[4].text, edition.paths[0].steps[5].text],
  ]) {
    assert.ok(files[name].includes(a) && files[name].includes(b), `${a} / ${b}`);
    assert.throws(() => check({ [name]: swap(files[name], a, b) }), /differs from the signed file/u, `${a} / ${b}`);
  }
});

test('the comparison has no words of its own, and the build does it last', () => {
  // Give one signed line other words: every piece that stood for it must follow.
  const other = structuredClone(edition);
  other.page_words.labels.carry_card = 'Other words';
  const changed = wildfireReading({ ...prepared, source: other });
  assert.ok(changed.html.includes('Other words'));
  assert.ok(!changed.html.includes(edition.page_words.labels.carry_card));

  // What the signed file does not hold cannot be expected either.
  delete other.page_words.labels.carry_card;
  assert.throws(() => wildfireReading({ ...prepared, source: other }), /not in the signed file/u);

  const build = read('build.mjs');
  const last = build.indexOf('\nassertWildfireReading(WILDFIRE, {');
  assert.ok(last > 0);
  assert.doesNotMatch(build.slice(last), /\b(?:write|writeJson|writeFileSync|cpSync)\(/u);
});
