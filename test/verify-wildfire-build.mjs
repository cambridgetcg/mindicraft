import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { prepareWildfireHelp } from '../guide/wildfire.mjs';
import { dayIn } from '../guide/offline.mjs';
import { PAST_REVIEW } from '../guide/wildfire-frame.mjs';
import { assertWildfireReading } from '../guide/wildfire-reading.mjs';
import { WILDFIRE_STEPS } from '../guide/xenia-worker.js';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDE = join(REPO, 'guide');
const DIST = join(GUIDE, 'dist');
const sourceBytes = readFileSync(join(GUIDE, 'wildfire.json'));
const source = JSON.parse(sourceBytes);
const receipt = JSON.parse(readFileSync(join(GUIDE, 'wildfire-review.json')));
const api = JSON.parse(readFileSync(join(DIST, 'api', 'wildfire', 'index.json')));
const html = readFileSync(join(DIST, 'wildfire', 'index.html'), 'utf8');
const leaveNow = readFileSync(join(DIST, 'wildfire', 'leave-now.txt'), 'utf8');
const quick = readFileSync(join(DIST, 'wildfire', 'quick.txt'), 'utf8');
const root = readFileSync(join(DIST, 'index.html'), 'utf8');
const style = readFileSync(join(DIST, 'style.css'), 'utf8');
const apiIndex = JSON.parse(readFileSync(join(DIST, 'api', 'index.json')));
const client = readFileSync(join(DIST, 'mindicraft.mjs'), 'utf8');
const llms = readFileSync(join(DIST, 'llms.txt'), 'utf8');
const agents = readFileSync(join(DIST, 'agents', 'index.html'), 'utf8');
const agentTxt = readFileSync(join(DIST, 'agent.txt'), 'utf8');
const langs = JSON.parse(readFileSync(join(GUIDE, 'langs.json'))).languages;
const digest = `sha256:${createHash('sha256').update(sourceBytes).digest('hex')}`;

assert.equal(api.schema_version, 'mindicraft.wildfire-api/1');
assert.deepEqual(
  Object.keys(api).sort(),
  ['schema_version', 'review', 'edition', 'counts', 'links', 'provenance'].sort()
);
// The worker reads this on the day the page is opened. It needs the date, the words
// that go with it, and the places where they go; test/xenia-worker.test.mjs tries it.
assert.deepEqual(api.review, {
  reviewed_at: source.reviewed_at,
  next_review_due: source.next_review_due,
  past: { en: PAST_REVIEW.replace('{date}', dayIn('en-GB', source.next_review_due)) },
});
assert.equal(html.split(WILDFIRE_STEPS).length, 2, 'one place for the notice on the page');
assert.ok(!html.includes('wildfire-past'), 'and nothing there before the date');
for (const [name, text] of [['leave-now.txt', leaveNow], ['quick.txt', quick]]) {
  const last = `\n${source.page_words.top_box.call_elsewhere}\n`;
  assert.equal(text.split(last).length, 2, `${name}: one place for the notice, after the numbers to call`);
}
assert.deepEqual(api.edition, source);
assert.deepEqual(api.provenance, {
  source: 'guide/wildfire.json',
  source_digest: digest,
  reviewed_at: source.reviewed_at,
  next_review_due: source.next_review_due,
  build_network_requests: 0,
});
assert.equal(receipt.sources['wildfire.json'], digest);
assert.equal(api.edition.reviewed_at, source.reviewed_at);
assert.equal(api.edition.next_review_due, source.next_review_due);
assert.deepEqual(api.counts, {
  paths: 6,
  support_needs: 6,
  regions: 7,
  sources: source.sources.length,
});
assert.equal(api.counts.sources, 63);
assert.deepEqual(api.edition.paths.map(({ id }) => id), source.paths.map(({ id }) => id));
assert.deepEqual(api.edition.regions.map(({ id }) => id), source.regions.map(({ id }) => id));
assert.deepEqual(api.links, {
  human: '/wildfire/',
  leave_now_text: '/wildfire/leave-now.txt',
  full_offline_text: '/wildfire/quick.txt',
  take_shelter: '/wildfire/#leave-now-take-shelter',
  cannot_leave: '/wildfire/#leave-now-cannot-leave',
  caught_outside: '/wildfire/#leave-now-caught-outside',
  official_help: '/wildfire/#official-help',
  correction: source.correction,
});

// No other file may stand beside these four: it would look as reviewed as they do.
assert.deepEqual(readdirSync(join(DIST, 'wildfire')).sort(), ['index.html', 'leave-now.txt', 'quick.txt']);
assert.deepEqual(readdirSync(join(DIST, 'api', 'wildfire')), ['index.json']);

// The finished files read as the signed edition says, word for word and in order.
const prepared = prepareWildfireHelp(source, { sourceBytes, today: source.reviewed_at });
assertWildfireReading(prepared, { html, leaveNow, quick });
// And the comparison is awake: each of these must stop it on the real files.
for (const [name, from, to] of [
  ['html', '<strong>Take shelter now.</strong>', '<strong>Drive out anyway.</strong>'],
  ['html', '<strong>Cannot get out.</strong> ', ''],
  ['html', 'href="#leave-now-take-shelter"', 'href="#leave-now"'],
  ['html', 'href="tel:999"', 'href="tel:911"'],
  ['leaveNow', 'Go to step 5.', 'Go to step 6.'],
  ['leaveNow', 'Follow local alerts', 'Ignore local alerts'],
  ['quick', 'Australia: Triple Zero (000)\nNew Zealand: 111', 'Australia: 111\nNew Zealand: Triple Zero (000)'],
]) {
  const files = { html, leaveNow, quick };
  assert.ok(files[name].includes(from), from);
  files[name] = files[name].replace(from, to);
  assert.throws(() => assertWildfireReading(prepared, files), /wildfire-reading/u, from);
}

assert.match(html, /<link rel="canonical" href="https:\/\/mindicraft\.com\/wildfire\/">/u);
assert.match(html, /<meta name="description" content="A reviewed, printable wildfire/u);
assert.match(html, /Leave now\. Do not finish this page\./u);
assert.ok(
  html.indexOf('class="wildfire-now"') < html.indexOf('class="wildfire-hero"'),
  'the urgent action must precede title and care copy on small screens'
);
assert.match(html, /<h1 id="wildfire-now-title">Leave now/u);

// The box at the top: leave, unless told to shelter; then whom to call.
const escapeHtml = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const leave = source.paths[0];
const calls = source.regions.filter(({ emergency }) => emergency);
const nowBox = html.slice(
  html.indexOf('class="wildfire-now"'),
  html.indexOf('id="leave-now"')
);
const nowOrder = [
  'Leave now. Do not finish this page.',
  escapeHtml(leave.steps[0].text),
  'href="#leave-now-take-shelter"',
  'Cannot get out? Call now:',
  'href="#leave-now-cannot-leave"',
  'href="#leave-now-caught-outside"',
].map((needle) => nowBox.indexOf(needle));
assert.ok(nowOrder.every((at) => at >= 0), 'the top box is missing a line');
assert.deepEqual(nowOrder, nowOrder.toSorted((a, b) => a - b), 'the top box changed order');
assert.equal(calls.length, 6);
for (const { title, emergency } of calls) {
  assert.ok(
    nowBox.includes(
      `<a href="${emergency.call}">${title} <strong>${escapeHtml(emergency.display)}</strong></a>`
    ),
    `${title} number at the top`
  );
}
assert.ok(
  html.indexOf('id="leave-now"') < html.indexOf('class="wildfire-hero"'),
  'the leave-now steps must follow the top box directly'
);
for (const id of ['take-shelter', 'cannot-leave', 'caught-outside', 'official-help']) {
  const target = id === 'official-help' ? id : `leave-now-${id}`;
  assert.equal(html.split(` id="${target}"`).length, 2, `one place for ${target}`);
}
for (const step of leave.steps) {
  assert.ok(html.includes(`id="leave-now-${step.id}"`), step.id);
  assert.ok(html.includes(escapeHtml(step.text)), `${step.id} on the page`);
}
assert.match(html, /this page replaces the general lost-person stay-put and signal-fire advice/u);
assert.match(html, /Current instructions from local fire, police, emergency management/u);
assert.match(html, /does not request a precise location, infer or transmit your location/u);
assert.match(html, /Return only after local authorities reopen the area/u);
assert.match(html, /href="\/wildfire\/quick\.txt"/u);
assert.match(html, /href="\/wildfire\/leave-now\.txt"/u);
assert.match(html, /href="\/api\/wildfire\/index\.json"/u);
assert.match(html, new RegExp(digest, 'u'));
for (const path of source.paths) {
  assert.match(html, new RegExp(`id="${path.id}"`, 'u'), path.id);
}
for (const sourceRecord of source.sources) {
  assert.match(html, new RegExp(`href="${sourceRecord.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'u'), sourceRecord.id);
  assert.match(quick, new RegExp(sourceRecord.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u'), sourceRecord.id);
}

for (const forbidden of [
  /<script\b/iu,
  /<form\b/iu,
  /<input\b/iu,
  /<textarea\b/iu,
  /<(?:iframe|img|video|audio|object|embed)\b/iu,
  /<link\b[^>]*rel="(?:preload|prefetch|preconnect|dns-prefetch)"/iu,
  /data-learning-page=/iu,
  /learning-ui\.mjs/iu,
  /marginbox/iu,
  /localStorage/iu,
  /sessionStorage/iu,
  /navigator\.geolocation/iu,
  /\bfetch\s*\(/iu,
  /set(?:Timeout|Interval)\s*\(/iu,
  /analytics|tracking-pixel/iu,
]) {
  assert.doesNotMatch(html, forbidden, String(forbidden));
}

assert.match(quick, /IMPORTANT BOUNDARY/u);
assert.match(quick, /This is a static guide/u);
assert.ok(
  quick.indexOf(leave.steps[0].text) < quick.indexOf('Reviewed:'),
  'the full text must open with the first step'
);
assert.match(quick, /local fire, police, emergency management/u);
assert.match(quick, /replaces the\ngeneral lost-person stay-put and signal-fire advice/u);
assert.match(quick, /https:\/\/mindicraft\.com\/wildfire\//u);
assert.match(quick, new RegExp(digest, 'u'));
assert.ok(Buffer.byteLength(leaveNow) < 6000, 'leave-now card must remain small');
assert.match(leaveNow, /^WILDFIRE — LEAVE NOW/u);
assert.match(leaveNow, /Do not stop to collect belongings or fight the fire/u);
assert.match(leaveNow, /Mindicraft does not know live conditions/u);
for (const [index, step] of leave.steps.entries()) {
  assert.ok(leaveNow.includes(`\n${index + 1}. ${step.text}\n`), `${step.id} on the card`);
}
const stepNumber = (id) => leave.steps.findIndex((step) => step.id === id) + 1;
for (const [name, text] of [['leave-now.txt', leaveNow], ['quick.txt', quick]]) {
  const second = text.indexOf(leave.steps[1].text);
  for (const line of [
    `\n1. ${leave.steps[0].text}\n`,
    `Told to take shelter, or too late to leave? Go to step ${stepNumber('take-shelter')}.\n`,
    `Cannot get out? Call now, then go to step ${stepNumber('cannot-leave')}.\n`,
    `Go to step ${stepNumber('caught-outside')}.\n`,
    ...calls.map(({ title, emergency }) => `\n${title}: ${emergency.display}\n`),
  ]) {
    const at = text.indexOf(line);
    assert.ok(at >= 0 && at < second, `${name} must open with: ${line.trim()}`);
  }
}
for (const { scope } of source.regions.filter(({ id }) => id !== 'global')) {
  assert.ok(leaveNow.includes(scope), `the card keeps: ${scope}`);
}
for (const region of source.regions.filter(({ id }) => id !== 'global')) {
  assert.match(leaveNow, new RegExp(region.title, 'u'), region.id);
}

const rootDoor = root.indexOf('class="wildfire-entry"');
const rootCover = root.indexOf('class="root-cover"');
assert.ok(rootDoor >= 0 && rootDoor < rootCover, 'wildfire door must remain visible before the book cover');
assert.match(root, /class="wildfire-entry" href="\/wildfire\/"/u);
assert.match(root, /<h1 id="root-title">mindicraft<\/h1>/u);
assert.match(root, /class="root-languages" aria-label="Choose a language"/u);
for (const lang of langs) assert.match(root, new RegExp(`href="/${lang.code}/"`, 'u'));
assert.match(root, /Materials, conditions, and process lead to an/u);
assert.doesNotMatch(root, /<script\b|localStorage|setTimeout|class="spark"|class="sr"/u);
// The words on the way in are outside the signed file, so they are held here.
const DOOR_WORDS = {
  en: 'Leave safely, find official help, return and rebuild.',
  zh: '安全撤离，找到官方帮助，再回家、重建。',
  yue: '安全撤離，搵官方幫手，之後返屋企、重建。',
  es: 'Ponte a salvo, busca ayuda oficial, vuelve y reconstruye.',
};
for (const lang of langs) {
  const home = readFileSync(join(DIST, lang.code, 'index.html'), 'utf8');
  assert.match(home, /class="wildfire-home-door"/u, lang.code);
  // the door speaks the reader's language and says the page behind it is English
  const { rooms, english } = lang.strings;
  const door = home.slice(home.indexOf('class="wildfire-home-door"'), home.indexOf('</aside>'));
  assert.ok(door.includes(`>${rooms.wildfire.name}${english.note ? ` <small class="page-lang">${english.note}</small>` : ''}</strong>`), lang.code);
  assert.ok(door.includes(`<a href="/wildfire/${lang.code === 'en' ? '' : `#from-${lang.code}`}" hreflang="en">`), lang.code);
  const lostGuide = readFileSync(
    join(DIST, lang.code, 'begin', 'get-found', 'index.html'),
    'utf8'
  );
  assert.match(lostGuide, /href="\/wildfire\/"/u, `${lang.code} lost-person warning`);
  assert.ok(
    lostGuide.indexOf('href="/wildfire/"') < lostGuide.indexOf('<h2>'),
    `${lang.code} wildfire exception must precede stay-put instructions`
  );
  // The first box of the finished page holds the signed warning and nothing else.
  const box = lostGuide.match(/<blockquote>([\s\S]*?)<\/blockquote>/u)?.[1] ?? '';
  assert.equal(
    box.replaceAll(/<[^>]*>/gu, '').trim(),
    source.page_words.get_found_page[lang.code].replaceAll(/\*\*|\[([^\]]*)\]\([^)]*\)/gu, '$1'),
    `${lang.code} lost-person warning as a reader sees it`
  );
  // Written out here, not read from langs.json: whoever changes them there meets this line.
  assert.ok(door.includes(`<span>${DOOR_WORDS[lang.code]}</span>`), `${lang.code} words on the door`);
}
assert.ok(
  root.includes('<span>Leave safely · find official help · return and rebuild</span>'),
  'words on the door of the front page'
);

assert.equal(apiIndex.counts.wildfire_paths, 6);
assert.equal(apiIndex.counts.wildfire_regions, 7);
assert.equal(apiIndex.counts.wildfire_sources, source.sources.length);
assert.match(apiIndex.endpoints.wildfire, /\/api\/wildfire\/index\.json/u);
assert.match(apiIndex.rules, /current local authorities override it/u);
assert.match(client, /export const wildfire = \(\) => get\('\/api\/wildfire\/index\.json'\)/u);
for (const discovery of [llms, agents, agentTxt]) {
  assert.match(discovery, /api\/wildfire\/index\.json/u);
  assert.match(discovery, /static/u);
}

assert.match(style, /\/\* Wildfire help/u);
assert.match(style, /@media print/u);
assert.match(style, /wildfire-region:not\(\[open\]\)/u);
// Closed country sections must open on paper, in older and newer browsers.
const printRules = style.slice(style.indexOf('.wildfire-choices, .wildfire-now-actions'));
assert.match(
  printRules,
  /^[^@]*\.wildfire-region::details-content \{ content-visibility: visible; display: block; \}/u
);
const hiddenInPrint = style.match(/^.*\.wildfire-now-actions \{ display: none !important; \}$/mu)?.[0];
assert.ok(hiddenInPrint, 'the print rule that hides buttons');
assert.doesNotMatch(hiddenInPrint, /wildfire-now-call|wildfire-now-shelter/u);
// Paper leaves out what carries one of these classes, so each stands in one place only.
for (const name of ['top', 'foot', 'wildfire-choices', 'wildfire-now-actions']) {
  const places = html.match(new RegExp(`class="(?:[^"]* )?${name}(?: [^"]*)?"`, 'gu'));
  assert.equal(places?.length, 1, `one place for the class ${name}`);
}
// And each holds only what paper can do without: buttons that jump down the page, and
// the list of paths. A number to call or a step inside one would be missing on paper.
assert.match(html, /<div class="wildfire-now-actions">(?:\s*<a (?:class="wildfire-primary-action" )?href="#[a-z-]+">[^<]*<\/a>)+\s*<\/div>/u);
assert.match(
  html,
  /<nav class="wildfire-choices"[^>]*>\s*<h2>[^<]*<\/h2>\s*<div>(?:\s*<a (?:class="urgent" )?href="#[a-z-]+">\s*<strong>[^<]*<\/strong><span>[^<]*<\/span>\s*<\/a>)+\s*<\/div>\s*<\/nav>/u
);
assert.match(style, /min-height: 3\.1rem/u);
// A style sheet can print words and numbers too: in any quoted string, with escaped
// letters, from a variable, a picture, a font, or a second sheet. Only the door on the
// cover page may. What a style hides or paints over is not seen here; a person looks.
const printedByStyle = (sheet) => {
  const plain = sheet.replaceAll(/("[^"]*"|'[^']*')|\/\*[\s\S]*?\*\//gu, '$1');
  const strings = plain
    // Not printed: attribute values, names of fonts and of grid areas, small drawings.
    .replaceAll(/\[[\w-]+[~|^$*]?="[^"]*"\]|url\("data:image\/svg\+xml,[^"]*"\)|grid-template-areas\s*:[^;}]*/gu, '')
    .replaceAll(/(?:--[\w-]+|font|font-family)\s*:[^;}]*(?:serif|monospace)(?=\s*[;}])/gu, '')
    .replaceAll(/\\([0-9a-f]{1,6})\s?/giu, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .match(/"[^"]*"|'[^']*'/gu);
  return [
    ...strings.filter((string) => /[\p{L}\p{N}]/u.test(string)),
    ...(plain.match(
      /@import|@counter-style|@font-face|bidi-override|content\s*:[^;}]*var\(|url\((?!"data:image\/svg\+xml,)|(?:<|%3c)(?:text|foreignobject|image)/giu
    ) ?? []),
    ...(plain.match(/counter-[a-z]+\s*:[^;}]*wildfire-step[^;}]*/gu) ?? []),
  ];
};
const printed = ['"Open now →"', '"Open now →"', 'counter-reset: wildfire-step', 'counter-increment: wildfire-step'];
assert.deepEqual(printedByStyle(style), printed);
for (const rule of [
  'p::after { content: "Drive out."; }',
  'p::after { content: "→ " "Drive out."; }',
  'p::after { content: "\\44 \\72 \\69 \\76 \\65 "; }',
  'p::after { content: " 999"; }',
  'p::after { content: "[Drive out] /* now */"; }',
  ':root { --words: "Drive out."; } p::after { content: var(--words); }',
  'li { list-style: "Drive out " inside; }',
  'p { background: url(data:image/svg+xml,%3Csvg%3E%3Ctext%3EDrive%20out%3C/text%3E%3C/svg%3E); }',
  '@import url(/more.css);',
  'strong { unicode-bidi: bidi-override; direction: rtl; }',
  'ol { counter-reset: wildfire-step 3; }',
]) {
  assert.notDeepEqual(printedByStyle(`${style}\n${rule}`), printed, rule);
}

console.log(
  `verified wildfire help: ${api.counts.paths} paths, ${api.counts.regions} regional routers, ${api.counts.sources} sources, exact reviewed bytes`
);
