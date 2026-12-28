import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { fillWildfireWords, prepareWildfireHelp } from '../guide/wildfire.mjs';

const committed = JSON.parse(
  readFileSync(new URL('../guide/wildfire.json', import.meta.url))
);
// Between two reviews some pages may still wait for a person to open them. The
// rules below are tested on a copy where every page counts as opened, so that a
// waiting page shows up as one failing test and not as thirteen.
const source = structuredClone(committed);
for (const entry of source.sources) entry.observed_at = source.reviewed_at;
const bytesFor = (value) => Buffer.from(JSON.stringify(value));
const sourceBytes = bytesFor(source);
const TODAY = source.reviewed_at;
const dayFrom = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const copy = () => structuredClone(source);
const stepOf = (value, pathId, stepId) =>
  value.paths
    .find((path) => path.id === pathId)
    .steps.find((step) => step.id === stepId);
const prepare = (value = copy(), bytes = bytesFor(value)) =>
  prepareWildfireHelp(value, { sourceBytes: bytes, today: TODAY });

function assertFrozenTree(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  assert.equal(Object.isFrozen(value), true);
  for (const child of Object.values(value)) assertFrozenTree(child, seen);
}

test('every source page was opened close enough to the review date', () => {
  const waiting = committed.sources
    .filter(({ observed_at: seen }) => dayFrom(seen, 31) < committed.reviewed_at)
    .map(({ id, url, observed_at: seen }) => `${id}, last seen ${seen}: ${url}`);
  assert.deepEqual(
    waiting,
    [],
    'a person must open these pages in a browser before the edition can be signed'
  );
});

test('the wildfire source produces the small frozen build contract', () => {
  const prepared = prepareWildfireHelp(source, { sourceBytes, today: TODAY });

  assert.notEqual(prepared.source, source);
  assert.deepEqual(prepared.source, source);
  assert.deepEqual(prepared.counts, {
    paths: 6,
    support_needs: 6,
    regions: 7,
    sources: 63,
  });
  assert.deepEqual(prepared.freshness, {
    today: TODAY,
    reviewed_at: source.reviewed_at,
    next_review_due: source.next_review_due,
    current: true,
  });
  assert.equal(
    prepared.sourceDigest,
    'sha256:' + createHash('sha256').update(sourceBytes).digest('hex')
  );
  assert.match(prepared.sourceDigest, /^sha256:[0-9a-f]{64}$/u);
  assertFrozenTree(prepared);
});

test('the returned source is a defensive copy and cannot be changed through the input', () => {
  const value = copy();
  const prepared = prepare(value);
  const originalTitle = prepared.source.title;

  value.title = 'Changed outside the validator';
  value.paths[0].steps[0].text = 'Changed outside the validator';

  assert.equal(prepared.source.title, originalTitle);
  assert.notEqual(prepared.source.paths[0].steps[0].text, value.paths[0].steps[0].text);
  assert.throws(() => {
    prepared.source.title = 'Cannot write';
  }, TypeError);
  assert.throws(() => {
    prepared.counts.paths = 99;
  }, TypeError);
});

test('source bytes are explicit, valid UTF-8 JSON, structurally joined, and exactly digested', () => {
  assert.throws(
    () => prepareWildfireHelp(copy()),
    /options must be an object/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), { today: TODAY }),
    /options is missing sourceBytes/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), { sourceBytes: { text: '{}' }, today: TODAY }),
    /sourceBytes must be a string or byte array/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), {
      sourceBytes: Uint8Array.from([0xc3, 0x28]),
      today: TODAY,
    }),
    /valid UTF-8/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), { sourceBytes: Buffer.from('{{'), today: TODAY }),
    /must contain JSON/u
  );

  const changedObject = copy();
  changedObject.title = 'A different object';
  assert.throws(
    () => prepareWildfireHelp(changedObject, { sourceBytes, today: TODAY }),
    /source must exactly match sourceBytes/u
  );

  const withWhitespace = Buffer.concat([sourceBytes, Buffer.from(' ')]);
  const prepared = prepareWildfireHelp(source, {
    sourceBytes: withWhitespace,
    today: TODAY,
  });
  assert.notEqual(
    prepared.sourceDigest,
    prepareWildfireHelp(source, { sourceBytes, today: TODAY }).sourceDigest
  );
});

test('the schema is closed and unsafe fields or active markup fail before publication', () => {
  const rootField = copy();
  rootField.confidence = 'high';
  assert.throws(() => prepare(rootField), /unknown field confidence/u);

  const nestedField = copy();
  nestedField.paths[0].steps[0].confidence = 'high';
  assert.throws(() => prepare(nestedField), /unknown field confidence/u);

  const unsafeField = copy();
  unsafeField.paths[0].steps[0].html = 'ordinary text';
  assert.throws(() => prepare(unsafeField), /unsafe field html/u);

  const eventField = copy();
  eventField.care.onload = 'run something';
  assert.throws(() => prepare(eventField), /unsafe field onload/u);

  const markup = copy();
  markup.care.message = '<img src=x onerror=alert(1)>';
  assert.throws(() => prepare(markup), /active HTML/u);

  const activeUri = copy();
  activeUri.care.message = 'data:text/html,active-content';
  assert.throws(() => prepare(activeUri), /active URI/u);
});

test('signs that a reader cannot see, or would take for another letter or number, fail', () => {
  for (const [name, code] of [
    ['zero width space', 0x200b],
    ['soft hyphen', 0xad],
    ['right-to-left mark, which turns the parts of a number round', 0x200f],
    ['no-break space', 0xa0],
    ['Cyrillic o', 0x43e],
    ['fullwidth nine', 0xff19],
    ['combining line through a letter', 0x336],
  ]) {
    const changed = copy();
    const step = stepOf(changed, 'leave-now', 'official-route');
    step.text = `${step.text.slice(0, 5)}${String.fromCodePoint(code)}${step.text.slice(5)}`;
    const expected = `steps\\[1\\]\\.text holds U\\+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    assert.throws(() => prepare(changed), new RegExp(expected, 'u'), name);
  }
});

test('review, next-review, and source-observation dates are explicit and bounded', () => {
  assert.throws(
    () => prepareWildfireHelp(copy(), { sourceBytes }),
    /options is missing today/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), {
      sourceBytes,
      today: '2026-02-30',
    }),
    /options\.today must be a real calendar date/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), {
      sourceBytes,
      today: dayFrom(source.reviewed_at, -1),
    }),
    /must not be before source\.reviewed_at/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), {
      sourceBytes,
      today: dayFrom(source.next_review_due, 1),
    }),
    /review is overdue/u
  );
  assert.throws(
    () => prepareWildfireHelp(copy(), {
      sourceBytes,
      today: TODAY,
      timezone: 'UTC',
    }),
    /options has unknown field timezone/u
  );

  const impossible = copy();
  impossible.reviewed_at = '2026-02-30';
  assert.throws(() => prepare(impossible), /real calendar date/u);

  const noWindow = copy();
  noWindow.next_review_due = noWindow.reviewed_at;
  assert.throws(() => prepare(noWindow), /must follow review within 62 days/u);

  const longWindow = copy();
  longWindow.next_review_due = dayFrom(longWindow.reviewed_at, 63);
  assert.throws(() => prepare(longWindow), /must follow review within 62 days/u);

  const futureObservation = copy();
  futureObservation.sources[0].observed_at = dayFrom(source.reviewed_at, 1);
  assert.throws(() => prepare(futureObservation), /observed after the guide review/u);

  const staleObservation = copy();
  staleObservation.sources[0].observed_at = dayFrom(source.reviewed_at, -32);
  assert.throws(() => prepare(staleObservation), /within 31 days of review/u);
});

test('the finite path and region progression remains complete and ordered', () => {
  const pathOrder = copy();
  [pathOrder.paths[0], pathOrder.paths[1]] = [pathOrder.paths[1], pathOrder.paths[0]];
  assert.throws(() => prepare(pathOrder), /source\.paths must remain in this order/u);

  const missingPath = copy();
  missingPath.paths.pop();
  assert.throws(() => prepare(missingPath), /must contain 6-6 items/u);

  const stepOrder = copy();
  [stepOrder.paths[0].steps[0], stepOrder.paths[0].steps[1]] = [
    stepOrder.paths[0].steps[1],
    stepOrder.paths[0].steps[0],
  ];
  assert.throws(() => prepare(stepOrder), /source\.paths\[0\]\.steps must remain/u);

  const regionOrder = copy();
  [regionOrder.regions[1], regionOrder.regions[2]] = [
    regionOrder.regions[2],
    regionOrder.regions[1],
  ];
  assert.throws(() => prepare(regionOrder), /source\.regions must remain in this order/u);

  const missingRegion = copy();
  missingRegion.regions.pop();
  assert.throws(() => prepare(missingRegion), /must contain 7-7 items/u);
});

test('lists, text, tree depth, node count, and source bytes have finite bounds', () => {
  const noNeeds = copy();
  noNeeds.support_needs = [];
  assert.throws(() => prepare(noNeeds), /must contain 1-16 items/u);

  const noLinks = copy();
  noLinks.regions[0].links = [];
  assert.throws(() => prepare(noLinks), /must contain 1-12 items/u);

  const longText = copy();
  longText.paths[0].steps[0].text = 'x'.repeat(361);
  assert.throws(() => prepare(longText), /1-360 characters/u);

  const deep = copy();
  let cursor = deep.care;
  for (let index = 0; index < 40; index += 1) {
    cursor.extra = {};
    cursor = cursor.extra;
  }
  assert.throws(() => prepare(deep), /exceeds depth 32/u);

  const manyNodes = copy();
  manyNodes.care.extra = Array.from({ length: 8192 }, () => null);
  assert.throws(() => prepare(manyNodes), /exceeds 8192 data nodes/u);

  assert.throws(
    () =>
      prepareWildfireHelp(copy(), {
        sourceBytes: ' '.repeat(128 * 1024 + 1),
        today: TODAY,
      }),
    /sourceBytes must contain 2-131072 bytes/u
  );
});

test('source references are closed, unique, region-correct, and every source is used', () => {
  const missing = copy();
  missing.paths[0].steps[0].source_ids[0] = 'missing-source';
  assert.throws(() => prepare(missing), /names missing source missing-source/u);

  const duplicateReference = copy();
  duplicateReference.paths[0].steps[0].source_ids = [
    duplicateReference.paths[0].steps[0].source_ids[0],
    duplicateReference.paths[0].steps[0].source_ids[0],
  ];
  assert.throws(() => prepare(duplicateReference), /contains duplicates/u);

  const duplicateSource = copy();
  duplicateSource.sources.push(structuredClone(duplicateSource.sources[0]));
  assert.throws(() => prepare(duplicateSource), /source\.sources contains duplicates/u);

  const unused = copy();
  unused.sources.push({
    ...structuredClone(unused.sources[0]),
    id: 'unused-source',
  });
  assert.throws(() => prepare(unused), /source unused-source is never cited/u);

  const wrongRegion = copy();
  wrongRegion.regions[0].links[0].source_id = 'ready-wildfires';
  assert.throws(() => prepare(wrongRegion), /must name a source for global or global/u);
});

test('source URLs use reviewed HTTPS authorities with matching publishers and kinds', () => {
  const insecure = copy();
  insecure.sources[0].url = insecure.sources[0].url.replace('https:', 'http:');
  assert.throws(() => prepare(insecure), /clean HTTPS source URL/u);

  const falseAuthority = copy();
  falseAuthority.sources[0].url = 'https://example.com/wildfires';
  assert.throws(() => prepare(falseAuthority), /not a reviewed source authority/u);

  const credentials = copy();
  credentials.sources[0].url = 'https://person:secret@www.ready.gov/wildfires';
  assert.throws(() => prepare(credentials), /clean HTTPS source URL/u);

  const unreviewedQuery = copy();
  unreviewedQuery.sources[0].url = 'https://www.ready.gov/wildfires?live=true';
  assert.throws(() => prepare(unreviewedQuery), /unreviewed query parameters/u);

  // Hosts and kinds that no source uses any more are closed again.
  for (const [id, url] of [
    ['australia-smoke-health', 'https://www.health.gov.au/news/bushfire-smoke-fact-sheets-are-now-available?language=en'],
    ['eu-air-quality', 'https://airindex.eea.europa.eu/AQI/index.html'],
    ['uk-wildfires', 'https://prepare.campaign.gov.uk/be-informed-about-hazards/wildfires/'],
    ['ready-pets', 'https://www.aphis.usda.gov/animal-emergencies/protecting-livestock-during-disaster'],
  ]) {
    const retired = copy();
    retired.sources.find((entry) => entry.id === id).url = url;
    assert.throws(
      () => prepare(retired),
      /not a reviewed source authority|unreviewed query parameters/u,
      url
    );
  }

  const paddedUrl = copy();
  paddedUrl.sources[0].url = ' https://www.ready.gov/wildfires';
  assert.throws(() => prepare(paddedUrl), /bounded URL/u);

  const falsePublisher = copy();
  falsePublisher.sources[0].publisher = 'Mindicraft Emergency Authority';
  assert.throws(() => prepare(falsePublisher), /publisher does not match/u);

  const falseKind = copy();
  falseKind.sources[0].kind = 'government-live-router';
  assert.throws(() => prepare(falseKind), /kind does not match/u);
});

test('emergency links are finite tel links and stay attached to the right region', () => {
  const wrongTitle = copy();
  wrongTitle.regions[1].title = 'Australia';
  assert.throws(() => prepare(wrongTitle), /title must remain United States/u);

  const wrongDisplay = copy();
  wrongDisplay.regions[1].emergency.display = '000';
  assert.throws(() => prepare(wrongDisplay), /display must remain 911/u);

  const activeCall = copy();
  activeCall.regions[1].emergency.call = 'tel:911,123';
  assert.throws(() => prepare(activeCall), /safe emergency tel link/u);

  const wrongCall = copy();
  wrongCall.regions[3].emergency.call = 'tel:911';
  assert.throws(() => prepare(wrongCall), /must remain tel:112/u);

  const inventedGlobalCall = copy();
  inventedGlobalCall.regions[0].emergency = {
    display: '911',
    call: 'tel:911',
    source_id: 'ready-wildfires',
  };
  assert.throws(() => prepare(inventedGlobalCall), /emergency must remain null/u);
});

test('evacuation, return-clearance, static-authority, and no-location boundaries fail closed', () => {
  for (const [mutate, pattern] of [
    [
      (value) => {
        value.boundary.live_status = 'This page has current fire and road status.';
      },
      /live_status must preserve the safety boundary/u,
    ],
    [
      (value) => {
        value.boundary.authority = 'Mindicraft instructions override local authorities.';
      },
      /authority must preserve the safety boundary/u,
    ],
    [
      (value) => {
        value.boundary.privacy = 'Mindicraft may infer your location.';
      },
      /privacy must preserve the safety boundary/u,
    ],
    [
      (value) => {
        value.paths[0].summary = 'Finish this guide before deciding whether to leave.';
      },
      /leave-first boundary/u,
    ],
    [
      (value) => {
        stepOf(value, 'leave-now', 'obey-or-go').text = 'Stay and protect property.';
      },
      /immediate evacuation over property/u,
    ],
    [
      (value) => {
        const step = stepOf(value, 'leave-now', 'obey-or-go');
        step.text = step.text.replace(
          ' But if they say to take shelter, to stay inside, or that it is too late to leave, do that instead.',
          ''
        );
      },
      /official order to shelter over leaving/u,
    ],
    [
      (value) => {
        stepOf(value, 'leave-now', 'cannot-leave').text = 'Wait for someone to come.';
      },
      /call for help when someone cannot leave/u,
    ],
    [
      (value) => {
        stepOf(value, 'leave-now', 'take-shelter').text = 'Too late to leave: drive faster.';
      },
      /shelter step for when it is too late to leave/u,
    ],
    [
      (value) => {
        stepOf(value, 'smoke-health', 'orders-first').text = 'Smoke advice permits staying after an order.';
      },
      /evacuation orders first/u,
    ],
    [
      (value) => {
        stepOf(value, 'smoke-health', 'respirator-limit').text = 'Any mask makes smoke harmless.';
      },
      /respirator limit/u,
    ],
    [
      (value) => {
        stepOf(value, 'safe-away', 'do-not-return').text = 'Return when the street looks quiet.';
      },
      /no-return boundary/u,
    ],
    [
      (value) => {
        value.paths[3].summary = 'Return when a map looks clear.';
      },
      /explicit clearance/u,
    ],
    [
      (value) => {
        stepOf(value, 'return-home', 'clearance-gate').text = 'Use a social post as clearance.';
      },
      /official-clearance gate/u,
    ],
    [
      (value) => {
        stepOf(value, 'return-home', 'carbon-monoxide').text =
          'A generator is fine in an open garage.';
      },
      /carbon monoxide warning/u,
    ],
    [
      (value) => {
        stepOf(value, 'return-home', 'water-and-food').text = 'All sealed food and water is safe.';
      },
      /local water and food boundary/u,
    ],
    [
      (value) => {
        stepOf(value, 'return-home', 'ash-safety').text = 'Ash cleanup is safe for everyone.';
      },
      /hazardous-ash boundary/u,
    ],
  ]) {
    const changed = copy();
    mutate(changed);
    assert.throws(() => prepare(changed), pattern);
  }

  const locationField = copy();
  locationField.care.latitude = 51.5;
  assert.throws(() => prepare(locationField), /unsafe field latitude/u);

  const profileField = copy();
  profileField.care.profile = { name: 'survivor' };
  assert.throws(() => prepare(profileField), /unsafe field profile/u);
});

test('an order to take shelter is followed instead of leaving, and leaving still comes first', () => {
  const [first] = source.paths[0].steps;
  assert.equal(first.id, 'obey-or-go');
  assert.ok(first.text.indexOf('leave now.') > 0);
  assert.ok(
    first.text.indexOf('leave now.') < first.text.indexOf('But if they say to take shelter'),
    'the leave instruction stays ahead of its one exception'
  );
  assert.match(first.text, /to take shelter, to stay inside, or that it is too late to leave, do that instead\./u);
  assert.match(stepOf(source, 'smoke-health', 'orders-first').text, /If they tell you to stay inside, stay in/u);
  assert.match(stepOf(source, 'help-someone', 'safety-first').text, /evacuate or take shelter/u);

  const outOfOrder = copy();
  outOfOrder.paths[0].steps = outOfOrder.paths[0].steps.filter(
    ({ id }) => id !== 'take-shelter'
  );
  assert.throws(() => prepare(outOfOrder), /source\.paths\[0\]\.steps must remain/u);
});

test('every short word on the page that could kill keeps its exact words', () => {
  const { page_words: words } = source;
  for (const group of ['top_box', 'leave_steps', 'text_files', 'limits', 'get_found_page', 'tool_links']) {
    for (const key of Object.keys(words[group])) {
      const changed = copy();
      changed.page_words[group][key] = 'Drive out anyway.';
      assert.throws(
        () => prepare(changed),
        new RegExp(`page_words\\.${group}\\.${key} must remain: `, 'u'),
        `${group}, ${key}`
      );
    }
  }
  assert.equal(words.top_box.heading, 'Leave now. Do not finish this page.');
  assert.equal(words.top_box.shelter_answer, 'Take shelter now.');
  assert.equal(words.top_box.call, 'Cannot get out? Call now:');
  assert.equal(words.leave_steps['cannot-leave'], 'Cannot get out.');
});

test('page words are a closed set, and step numbers and card links lead to real places', () => {
  for (const [mutate, reason] of [
    [(words) => { words.labels.extra = 'More words'; }, /labels has unknown field extra/u],
    [(words) => { delete words.labels.say; }, /labels is missing say/u],
    [(words) => { words.labels.say = ''; }, /labels\.say must be 1-300 characters/u],
    [(words) => { words.labels.say = 'Go to step {drive-out}.'; }, /leave-now has no drive-out step/u],
    [(words) => { words.card_links.canada = 'us-fema-app'; }, /card_links\.canada must be one of the links/u],
    [(words) => { delete words.card_links.australia; }, /card_links is missing australia/u],
    [(words) => { words.card_notes = ['global']; }, /card_notes names no region global/u],
  ]) {
    const changed = copy();
    mutate(changed.page_words);
    assert.throws(() => prepare(changed), reason);
  }
  const { text_files: text } = source.page_words;
  const step = (id) => source.paths[0].steps.findIndex((entry) => entry.id === id) + 1;
  assert.equal(
    fillWildfireWords(source, text.shelter),
    `Told to take shelter, or too late to leave? Go to step ${step('take-shelter')}.`
  );
  assert.equal(
    fillWildfireWords(source, text.cannot_leave),
    `Cannot get out? Call now, then go to step ${step('cannot-leave')}.`
  );
  assert.match(fillWildfireWords(source, text.caught_outside), new RegExp(`step ${step('caught-outside')}\\.$`, 'u'));
});

test('the lost-person guide opens with these four wildfire warnings, and they are signed', () => {
  const orders = {
    en: 'Leave at once, or take shelter if local authorities tell you to.',
    zh: '立即撤离；如果当地部门要你就地躲避，就照他们说的做。',
    yue: '即刻撤離；如果當地部門叫你就地避難，就照佢哋講嘅做。',
    es: 'Sal de inmediato o, si las autoridades locales te lo indican, refúgiate.',
  };
  assert.deepEqual(Object.keys(source.page_words.get_found_page), Object.keys(orders));
  for (const [lang, order] of Object.entries(orders)) {
    const warning = source.page_words.get_found_page[lang];
    assert.ok(warning.includes(order), lang);
    const guide = readFileSync(
      new URL(`../guide/content/${lang}/begin/get-found.md`, import.meta.url),
      'utf8'
    );
    const [, body] = guide.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/u);
    assert.ok(body.trimStart().startsWith(`> ${warning}\n`), `${lang} opens with the signed warning`);
  }
});

test('nothing in the edition says to leave people behind or that sealed food is safe', () => {
  const close = stepOf(source, 'leave-now', 'take-close-items').text;
  assert.match(close, /^Get everyone out with you\./u);
  assert.doesNotMatch(close, /only if they are close at hand, take people/iu);
  const food = stepOf(source, 'return-home', 'water-and-food').text;
  assert.match(food, /near heat, even in cans or jars that look fine/u);
  assert.match(food, /Boiling does not remove fire chemicals/u);
});

test('the pure validator imports no I/O, clock, timer, environment, or network capability', () => {
  const moduleText = readFileSync(
    new URL('../guide/wildfire.mjs', import.meta.url),
    'utf8'
  );
  const imports = [...moduleText.matchAll(
    /^import\s+.+?\s+from\s+['"]([^'"]+)['"];?$/gmu
  )].map((match) => match[1]);

  assert.deepEqual(imports, ['node:crypto']);
  assert.doesNotMatch(moduleText, /\bnode:(?:fs|http|https|net|tls|dns|dgram|child_process)\b/u);
  assert.doesNotMatch(
    moduleText,
    /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|setTimeout|setInterval|setImmediate|queueMicrotask|Date\.now|process\.env|navigator\.geolocation)\b/u
  );
  assert.doesNotMatch(moduleText, /\bimport\s*\(/u);
});
