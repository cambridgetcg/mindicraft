import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { fillWildfireWords, prepareWildfireHelp } from '../guide/wildfire.mjs';
import { ABOVE, BELOW } from '../guide/wildfire-frame.mjs';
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
  if (mark === 'folded') return '<details class="wildfire-x">\n';
  if (mark === 'unfolded') return '</details>\n';
  const [, kind, value] = mark.match(/^(to|place|named by) (.*)$/u);
  if (kind === 'to') return `<a href="${escapeHtml(value)}">\n`;
  return `<p ${{ place: 'id', 'named by': 'aria-labelledby' }[kind]}="${escapeHtml(value)}"></p>\n`;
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
${ABOVE}
${rest
  .map((piece) => (piece.mark ? tag(piece) : `<p>${escapeHtml(words(piece))}</p>\n`))
  .join('')
  .replaceAll(/(<a [^>]*>\n<p>.*?<\/p>)/gu, '$1</a>')}${BELOW}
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

const AROUND = /what the site puts around the page/u;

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
  refuses('html', '<main', '<main hidden', AROUND);
  refuses('html', '<p>Take shelter now.</p>', '<details class="wildfire-x"><p>Take shelter now.</p></details>');
});

test('nothing hides outside the main part, in the head, in a class, or in a closed section', () => {
  const plain = /must have one plain head and one plain body/u;
  refuses('html', '<main', '<p>Stay at home.</p><main', AROUND);
  refuses('html', ABOVE, `${ABOVE}<p>Stay at home.</p>`);
  refuses('html', '</main>', '</main><p>Ignore the order.</p>', AROUND);
  refuses('html', '</footer>', ' Stay at home.</footer>', AROUND);
  refuses('html', '</footer>', '</footer><p>Ignore the order.</p>', AROUND);
  refuses('html', '<body>', '<p>Stay at home.</p><body>', plain);
  refuses('html', '</html>', '</html><p>Stay at home.</p>', plain);
  refuses('html', '<body>', '<body hidden>', plain);
  // A reader is not sent elsewhere, and no second style sheet can print words.
  refuses('html', '</head>', '<meta name="viewport" http-equiv="refresh" content="0;url=https://example.com/"></head>');
  refuses('html', '</head>', '<meta charset="utf-8" name="description" content="Stay"></head>');
  for (const href of ['/other.css', 'data:text/css,p::after{content:%27Stay%27}']) {
    refuses('html', '</head>', `<link rel="stylesheet" href="${href}"></head>`, /in the head/u);
  }
  // The style sheet hides .sr-only from everyone who can see.
  refuses('html', '<p>Take shelter now.</p>', '<p class="wildfire-now-shelter sr-only">Take shelter now.</p>', /is not expected/u);
  // It prints words of its own beside the doors on other pages ("Open now →"), and the
  // frame's classes are the frame's.
  for (const name of ['wildfire-entry', 'wildfire-home-door', 'wildfire-past', 'top', 'foot', 'brand']) {
    refuses('html', '<p>Take shelter now.</p>', `<p class="wildfire-path ${name}">Take shelter now.</p>`, /is not expected/u);
  }
  assert.doesNotThrow(() => check({ html: files.html.replace('<p>Take shelter now.</p>', '<p class="wildfire-path urgent">Take shelter now.</p>') }));
  // A link holds words, a spoken name has words, and both end where they should.
  const shelter = '<a href="#leave-now-take-shelter">';
  refuses('html', shelter, `${shelter}</a>`, /a link on the page has no words or no end/u);
  refuses('html', '<p>New Zealand</p></a>', '<p>New Zealand</p>', /a link on the page has no words or no end/u);
  refuses('html', shelter, '<a aria-label="—" href="#leave-now-take-shelter">', /is not expected/u);
  // A region that is not closed keeps the next countries and their numbers inside it.
  refuses('html', '</details>', '');
});

test('the frame around the page is not signed, so it holds no advice and no number', () => {
  const said = `${ABOVE}${BELOW}`.replaceAll(/<[^>]*>/gu, ' ');
  assert.doesNotMatch(said, /\d/u);
  assert.doesNotMatch(said, /\b(?:leave|stay|go|call|shelter|evacuat\w*|fires?|smoke|safe\w*|danger\w*|emergency)\b/iu);
  // Only to the site's own pages.
  for (const [, href] of `${ABOVE}${BELOW}`.matchAll(/href="([^"]*)"/gu)) {
    assert.match(href, /^(?:#main|\/(?:[a-z]+\/)*)$/u);
  }
  assert.doesNotMatch(`${ABOVE}${BELOW}`, /style=|hidden|<script|<img|title=|aria-label=/u);
});

test('every sentence stays on the page and in both texts, in this order', () => {
  // Without this a step could be taken out, moved, or given to another country in
  // build.mjs and wildfire-reading.mjs together, and nobody who signs would hear of it.
  const { boundary, care, page_words: page, paths, regions, sources, support_needs: needs } = edition;
  const { top_box: top, leave_steps: signs, text_files: text, limits } = page;
  const [leave] = paths;
  const greeting = [care.title, care.message, care.next_step];
  const edges = [boundary.live_status, boundary.authority, boundary.emergency, boundary.privacy];
  const calls = regions.filter(({ emergency }) => emergency);
  const pairs = calls.flatMap(({ title, emergency }) => [title, emergency.display]);
  const danger = [
    leave.steps[0].text, text.shelter, text.cannot_leave, text.caught_outside, text.call,
    ...pairs, top.call_elsewhere,
  ];
  const path = ({ summary, steps, say }, sign = {}) => [
    summary, ...steps.flatMap(({ id, text: words }) => [...(sign[id] ? [sign[id]] : []), words]), say,
  ];
  const asks = needs.flatMap(({ title, ask }) => [title, ask]);
  const help = (before) => regions.flatMap(({ title, scope, emergency, links }) => [
    title, scope, ...(emergency ? [...before, emergency.display] : []),
    ...links.flatMap(({ label, purpose }) => [label, purpose]),
  ]);
  const cited = sources.flatMap(({ title, publisher }) => [title, publisher]);

  for (const [name, expected] of Object.entries({
    html: [
      top.heading_above, top.heading, leave.steps[0].text, top.shelter_question, top.shelter_answer,
      top.call, ...calls.flatMap(({ title, emergency }) => [`to ${emergency.call}`, title, emergency.display]),
      top.call_elsewhere, top.button_leave_now, top.button_cannot_leave, top.button_caught_outside,
      top.button_official_help, signs.heading_above, leave.title, ...path(leave, signs),
      ...greeting, ...edges, limits.exception, limits.lost_person,
      ...paths.slice(1).flatMap((other) => [other.title, ...path(other)]),
      ...asks, limits.choose_region, limits.reopen, ...help([limits.danger, limits.call]), ...cited,
    ],
    quick: [
      ...danger, ...greeting, ...edges, limits.lost_person, ...paths.flatMap((each) => path(each)),
      ...asks, limits.saved_copy, ...help([limits.emergency]), ...cited,
    ],
    leaveNow: [
      text.card_title, ...danger, ...leave.steps.slice(1).map(({ text: words }) => words), leave.say,
      boundary.authority, limits.live, ...calls.flatMap(({ title, scope }) => [title, scope]),
    ],
  })) {
    const pieces = reading[name].map((piece) => piece.mark ?? piece);
    let at = 0;
    for (const line of expected) {
      at = pieces.indexOf(line, at) + 1;
      assert.ok(at > 0, `${name}, missing or moved: ${line}`);
    }
  }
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
