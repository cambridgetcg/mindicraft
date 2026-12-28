// What a reader meets on the wildfire page and in its two text files, in order.
//
// build.mjs writes those files. This module says what they must read, from the
// signed wildfire.json alone, and compares. So a word that is added, changed, moved,
// or left out in build.mjs stops the build, and so does a link that leads elsewhere.
//
// This file must hold no words of its own. That is checked too: every piece below
// has to be a sentence from the signed file, a place, a link, or a small list number.

import { fillWildfireWords } from './wildfire.mjs';
import { ABOVE, BELOW } from './wildfire-frame.mjs';

const fail = (message) => {
  throw new Error(`wildfire-reading: ${message}`);
};

// Links and places are kept apart from words by a sign that no signed text may hold.
const SIGN = '\u0001';
const to = (href) => ({ mark: `to ${href}` });
const place = (id) => ({ mark: `place ${id}` });
const namedBy = (id) => ({ mark: `named by ${id}` });
// Closed until the reader opens it, as each region is, and where that part ends.
const folded = { mark: 'folded' };
const unfolded = { mark: 'unfolded' };
const written = ({ mark }) => `${SIGN}${mark}${SIGN}`;

/** The three files as lists of pieces: words, list numbers, links, and places. */
export function wildfireReading({ source: edition, sourceDigest }) {
  const { boundary, care, paths, regions, sources } = edition;
  const {
    top_box: top,
    leave_steps: signs,
    text_files: text,
    limits,
    tool_links: files,
    labels,
    card_links: cardLinks,
    card_notes: cardNotes,
  } = edition.page_words;
  const [leave, ...otherPaths] = paths;
  const [elsewhere, ...countries] = regions;
  const number = (id) => sources.findIndex((source) => source.id === id) + 1;
  const page = (id) => sources[number(id) - 1];
  const cited = (ids) => [
    labels.cited,
    labels.cited,
    ...ids.flatMap((id) => [
      to(page(id).url),
      labels.source,
      number(id),
      page(id).title,
      number(id),
    ]),
  ];

  const html = [
    // The title and the descriptions that search engines and shared links show
    edition.title,
    labels.site_name,
    labels.search_description,
    edition.title,
    labels.share_description,

    // The box at the top
    namedBy('wildfire-now-title'),
    top.heading_above,
    place('wildfire-now-title'),
    top.heading,
    leave.steps[0].text,
    to('#leave-now-take-shelter'),
    top.shelter_question,
    top.shelter_answer,
    top.call,
    ...countries.flatMap(({ title, emergency }) => [to(emergency.call), title, emergency.display]),
    top.call_elsewhere,
    to('#leave-now'),
    top.button_leave_now,
    to('#leave-now-cannot-leave'),
    top.button_cannot_leave,
    to('#leave-now-caught-outside'),
    top.button_caught_outside,
    to('#official-help'),
    top.button_official_help,

    // The leave-now steps
    place(leave.id),
    signs.heading_above,
    leave.title,
    leave.summary,
    ...leave.steps.flatMap((step) => [
      place(`${leave.id}-${step.id}`),
      ...(signs[step.id] ? [signs[step.id]] : []),
      step.text,
    ]),
    labels.say,
    leave.say,
    ...leave.steps.flatMap((step, index) => [labels.step, index + 1, ...cited(step.source_ids)]),

    // The greeting, and what the page does not know
    labels.greeting_above,
    edition.title,
    care.title,
    care.message,
    care.next_step,
    namedBy('wildfire-boundary-title'),
    place('wildfire-boundary-title'),
    labels.limits_heading,
    boundary.live_status,
    boundary.authority,
    boundary.emergency,
    boundary.privacy,
    limits.exception,
    limits.lost_person,

    // Which path to read, then the paths
    labels.choices_spoken,
    labels.choices_heading,
    ...paths.flatMap((path) => [to(`#${path.id}`), path.title, path.summary]),
    ...otherPaths.flatMap((path) => [
      place(path.id),
      labels.path_above,
      path.title,
      path.summary,
      ...path.steps.flatMap((step) => [
        place(`${path.id}-${step.id}`),
        step.text,
        ...cited(step.source_ids),
      ]),
      labels.say,
      path.say,
    ]),

    place('practical-help'),
    labels.needs_heading,
    labels.needs_note,
    ...edition.support_needs.flatMap((need) => [need.title, need.ask, ...cited(need.source_ids)]),

    // Official help by region
    place('official-help'),
    labels.official_heading,
    limits.choose_region,
    limits.reopen,
    ...regions.flatMap(({ id, title, scope, emergency, links }) => [
      folded,
      place(`region-${id}`),
      title,
      scope,
      ...(emergency
        ? [
            limits.danger,
            to(emergency.call),
            limits.call,
            emergency.display,
            ...cited([emergency.source_id]),
          ]
        : []),
      ...links.flatMap((link) => [
        to(page(link.source_id).url),
        link.label,
        link.purpose,
        labels.official_site,
        labels.checked,
        page(link.source_id).observed_at,
      ]),
      unfolded,
    ]),

    // Sources, and copies to carry
    place('sources'),
    labels.review_heading,
    labels.review_dates,
    ...sources.flatMap((source) => [
      place(`source-${source.id}`),
      to(source.url),
      source.title,
      source.publisher,
      source.region,
      labels.checked,
      source.observed_at,
    ]),
    labels.carry_heading,
    to(files.leave_now_text),
    labels.carry_card,
    to(files.full_offline_text),
    labels.carry_full,
    to('/api/wildfire/index.json'),
    labels.carry_json,
    to(edition.correction),
    labels.carry_correction,
    edition.rights.reuse,
    sourceDigest,
  ];

  const danger = [
    1,
    leave.steps[0].text,
    text.shelter,
    text.cannot_leave,
    text.caught_outside,
    text.call,
    ...countries.flatMap(({ title, emergency }) => [title, emergency.display]),
    top.call_elsewhere,
  ];

  const leaveNow = [
    text.card_title,
    ...danger,
    ...leave.steps.slice(1).flatMap((step, index) => [index + 2, step.text]),
    labels.say,
    leave.say,
    labels.text_official,
    boundary.authority,
    limits.live,
    ...countries.flatMap(({ id, title, scope, links }) => {
      const link = links.find((entry) => entry.source_id === cardLinks[id]);
      const note = cardNotes.includes(id) ? [link.purpose] : [];
      return [title, scope, link.label, ...note, page(link.source_id).url];
    }),
    elsewhere.title,
    labels.text_society,
    page('ifrc-directory').url,
    labels.text_dates,
    labels.text_full_guide,
  ];

  const quick = [
    edition.title.toUpperCase(),
    text.danger_title,
    ...danger,
    text.steps_below,
    labels.text_reviewed,
    edition.reviewed_at,
    labels.text_review_again,
    edition.next_review_due,
    labels.text_edition,
    sourceDigest,
    care.title,
    care.message,
    care.next_step,
    labels.text_boundary,
    boundary.live_status,
    boundary.authority,
    boundary.emergency,
    boundary.privacy,
    limits.lost_person,
    ...paths.flatMap((path, pathIndex) => [
      pathIndex + 1,
      path.title.toUpperCase(),
      path.summary,
      ...path.steps.flatMap((step, index) => [
        index + 1,
        step.text,
        labels.cited,
        ...step.source_ids.map((id) => page(id).url),
      ]),
      labels.say,
      path.say,
    ]),
    labels.needs_heading.toUpperCase(),
    ...edition.support_needs.flatMap((need) => [need.title, need.ask]),
    labels.text_regions,
    limits.saved_copy,
    ...regions.flatMap(({ title, scope, emergency, links }) => [
      title,
      scope,
      ...(emergency ? [limits.emergency, emergency.display] : []),
      ...links.flatMap((link) => [link.label, link.purpose, page(link.source_id).url]),
    ]),
    labels.cited.toUpperCase(),
    ...sources.flatMap((source, index) => [
      index + 1,
      source.title,
      source.publisher,
      source.url,
      labels.text_checked,
      source.observed_at,
    ]),
    labels.text_correction,
    edition.correction,
    labels.text_page,
    labels.text_json,
  ];

  const readings = { html, leaveNow, quick };
  assertNoWordsOfItsOwn(readings, edition, sourceDigest);
  return readings;
}

const stringsIn = (value) => {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : [];
};

function assertNoWordsOfItsOwn(readings, edition, sourceDigest) {
  const strings = stringsIn(edition);
  const signed = new Set([...strings, ...strings.map((words) => words.toUpperCase()), sourceDigest]);
  for (const [name, pieces] of Object.entries(readings)) {
    const marks = pieces.map((piece) => piece?.mark);
    for (const piece of pieces) {
      if (typeof piece === 'number') {
        // Smaller than any emergency number, so that none can pass for a list number.
        if (!(piece >= 1 && piece < 100)) fail(`${name}: ${piece} is not a list number`);
      } else if (piece?.mark?.startsWith('to #')) {
        const target = place(piece.mark.slice('to #'.length)).mark;
        if (marks.filter((mark) => mark === target).length !== 1) {
          fail(`${name}: ${piece.mark} must lead to one place`);
        }
      } else if (!piece?.mark && !signed.has(piece)) {
        fail(`${name}: these words are not in the signed file: ${piece}`);
      }
    }
  }
}

const TAGS = new Set(
  'a article aside br code details div footer h1 h2 h3 header li main nav ol p section small span strong summary ul'
    .split(' ')
);
// A style can hide what a class names, or print words of its own beside it, so no class
// from elsewhere in the site: not from the frame, not from the doors on other pages, and
// not the one that xenia-worker.js puts on its notice after the review date.
const CLASSES = /^(?:(?:wildfire-(?!entry|home-door|past)[a-z-]+|urgent)(?: |$))+$/u;
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };
const decode = (value) =>
  value.replace(
    /&(?:\w+;)?/gu,
    (entity) => ENTITIES[entity] ?? fail(`cannot read ${entity} on the page`)
  );
// A tag with quoted attributes, or text. Anything else that starts with "<" (a script,
// a comment, a bare "hidden") cannot be read, and what cannot be read is refused.
const HTML = /<\/?([a-z][a-z0-9]*)((?:\s+[a-z:-]+="[^"]*")*)\s*>|([^<]+)|</gu;
// The whole file. Nothing may stand before the head, after the body, or between them.
const PAGE =
  /^<!doctype html>\s*<html lang="en">\s*<head>(.*)<\/head>\s*<body>(.*)<\/body>\s*<\/html>\s*$/su;

const attributesOf = (text = '') =>
  [...text.matchAll(/([a-z:-]+)="([^"]*)"/gu)].map(([, name, value]) => [name, value]);
// What the head says about the file itself, and not to a reader. Whole tags, because a
// tag that only starts like one of these can send a reader elsewhere or load more words.
const FILE_NOTES = [
  /^<meta charset="utf-8">$/u,
  /^<meta name="viewport" content="width=device-width, initial-scale=1">$/u,
  /^<meta property="og:url" content="https:\/\/mindicraft\.com\/wildfire\/">$/u,
  /^<meta property="og:type" content="article">$/u,
  /^<link rel="canonical" href="https:\/\/mindicraft\.com\/wildfire\/">$/u,
  /^<link rel="stylesheet" href="\/style\.css(?:\?v=[0-9a-f]+)?">$/u,
  /^<link rel="icon" href="data:image\/svg\+xml,[^"]*">$/u,
];

/** Everything a page says or links to, in order, seen or read aloud. */
function readPage(html) {
  const [, head, framed] = PAGE.exec(html) ?? fail('the page must have one plain head and one plain body');
  const page = framed.trim();
  if (!page.startsWith(ABOVE) || !page.endsWith(BELOW)) {
    fail('what the site puts around the page is not what wildfire-frame.mjs holds');
  }
  const body = page.slice(ABOVE.length, -BELOW.length);
  const said = [];
  for (const [whole, tag, attributes, words] of head.matchAll(HTML)) {
    if (words) said.push(decode(words));
    else if (FILE_NOTES.some((note) => note.test(whole))) continue;
    else if (tag === 'meta') {
      const { content = whole } = Object.fromEntries(attributesOf(attributes));
      said.push(`${decode(content)}\n`);
    } else if (tag !== 'title') fail(`cannot read ${whole} in the head`);
  }
  // A link without words cannot be tapped, and one that never ends takes the next words in.
  for (const link of body.split(/<a\s[^>]*>/u).slice(1)) {
    const [inside, after] = link.split('</a>');
    if (after === undefined || !/[\p{L}\p{N}]/u.test(inside.replaceAll(/<[^>]*>/gu, ''))) {
      fail(`a link on the page has no words or no end: ${link.slice(0, 60)}`);
    }
  }
  for (const [whole, tag, attributes, words] of body.matchAll(HTML)) {
    if (words) said.push(decode(words));
    else if (!TAGS.has(tag)) fail(`cannot read ${whole} on the page`);
    else if (tag === 'details') said.push(written(whole.startsWith('</') ? unfolded : folded));
    for (const [name, value] of attributesOf(attributes)) {
      if (name === 'href') said.push(written(to(decode(value))));
      else if (name === 'id') said.push(written(place(value)));
      else if (name === 'aria-labelledby') said.push(written(namedBy(value)));
      // Spoken in place of the words that are seen, so a dash alone would silence them.
      else if (name === 'aria-label' && /\p{L}/u.test(value)) said.push(`\n${decode(value)}\n`);
      else if (name !== 'class' || !CLASSES.test(value)) {
        fail(`${name}="${value}" is not expected on the page`);
      }
    }
  }
  return said.join('');
}

// Between two pieces only spaces and these signs may stand: no letter and no digit.
const BETWEEN = /[\s.:|·—()[\]-]/u;

function compare(name, said, pieces, edition) {
  const text = said.replace(/\s+/gu, ' ');
  let at = 0;
  const found = () => text.slice(at, at + 90).replaceAll(SIGN, ' ') || '(the end)';
  for (const piece of pieces) {
    const expected = piece.mark ? written(piece) : fillWildfireWords(edition, String(piece));
    while (!text.startsWith(expected, at)) {
      if (!BETWEEN.test(text[at] ?? '')) {
        fail(`${name} differs from the signed file.\n  signed: ${piece.mark ?? expected}\n  found:  ${found()}`);
      }
      at += 1;
    }
    at += expected.length;
  }
  while (BETWEEN.test(text[at] ?? '')) at += 1;
  if (at < text.length) fail(`${name} goes on after the signed words.\n  found:  ${found()}`);
}

/** Stop unless the three files read exactly as the signed edition says, in its order. */
export function assertWildfireReading(prepared, { html, leaveNow, quick }) {
  const expected = wildfireReading(prepared);
  const { source } = prepared;
  compare('the wildfire page', readPage(html), expected.html, source);
  compare('leave-now.txt', leaveNow, expected.leaveNow, source);
  compare('quick.txt', quick, expected.quick, source);
}
