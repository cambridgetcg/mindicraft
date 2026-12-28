// A person signs the wildfire edition here, after reading it.
//
//   npm --prefix guide run wildfire:sign
//
// It shows what changed since the last signed edition, asks about each page that
// has not been opened lately, and writes the dates and the exact-byte receipt.
// It writes nothing unless the last sentence is typed at a terminal, and it takes no
// options. That stops a pipe. It does not stop a program that opens a terminal of its
// own, so it is no proof that a person read anything. Only a person may sign, and
// whoever merges the receipt checks who signed.

import { CONFIRMATION, addDays, digest, runCommand, signingSteps } from './review-sign.mjs';
import {
  WILDFIRE_SOURCE_AGE_DAYS,
  fillWildfireWords,
  prepareWildfireHelp,
} from './wildfire.mjs';
import { WILDFIRE_REVIEW, assertWildfireReview } from './wildfire-review.mjs';

export { CONFIRMATION };
const REVIEW_DAYS = 31;
const { withDates, readThrough, mustBeYes, askName, askSentence, atTerminal } = signingSteps('wildfire-sign');

// The page's own words, group by group, in the order a reader meets them.
const PAGE_WORDS = {
  top_box: 'The box at the top of the page',
  leave_steps: 'Bold signs in the leave-now steps',
  text_files: 'The first lines of leave-now.txt and quick.txt',
  limits: 'Notes on live conditions, and the labels of the call links',
  get_found_page: 'The warning at the top of "Help rescuers find you", in four languages',
  tool_links: 'Links for programs that read the JSON',
  labels: 'Headings, labels, and file notes',
  card_links: 'The one link per region in leave-now.txt',
};

/** One group as name and words, with the numbers and dates a reader sees. */
function pageWords(edition, group, fill = fillWildfireWords) {
  const words = edition?.page_words;
  if (!words) return null;
  const byRegion = (id, sourceId) => {
    const region = edition.regions.find((entry) => entry.id === id);
    const link = region?.links.find((entry) => entry.source_id === sourceId);
    const url = edition.sources.find((entry) => entry.id === sourceId)?.url;
    const note = words.card_notes.includes(id) ? 'with its note' : 'without its note';
    return `${link?.label ?? sourceId}, ${note} — ${url}`;
  };
  return Object.fromEntries(
    Object.entries(words[group]).map(([key, value]) => [
      key.replaceAll(/[-_]/gu, ' '),
      group === 'card_links' ? byRegion(key, value) : fill(edition, value),
    ])
  );
}

/** Every sentence, link, source page, and order that differs between two editions. */
export function wildfireChanges(before, after) {
  const parts = [];
  const section = (title) => {
    const lines = [];
    parts.push({ title, lines });
    return (name, old, now, pages = []) => {
      if (old === now) return;
      lines.push(
        `${name}\n  before: ${old ?? '(nothing: this is new)'}\n  now:    ${
          now ?? '(taken out)'
        }${pages.map((page) => `\n  source: ${page}`).join('')}`
      );
    };
  };
  const byId = (list, id) => list?.find((entry) => entry.id === id);
  const ids = (...lists) => [...new Set(lists.flatMap((list) => list ?? []).map(({ id }) => id))];
  const pagesOf = (edition, sourceIds) =>
    (sourceIds ?? []).map((id) => byId(edition.sources, id)?.url ?? id);
  // A sentence is compared together with the pages it rests on.
  const compare = (show, name, old, now, field) => {
    const pages = pagesOf(after, now?.source_ids);
    if (old?.[field] !== now?.[field]) show(name, old?.[field], now?.[field], pages);
    else {
      show(
        `${name} (same words, other sources)`,
        pagesOf(before, old?.source_ids).join(' | '),
        pages.join(' | ')
      );
    }
  };

  // The entries that both editions hold, when they stand in another order now.
  const order = (show, name, old, now, key, label) => {
    const inBoth = (list, other) =>
      (list ?? []).filter((entry) => other?.some((twin) => twin[key] === entry[key]));
    const was = inBoth(old, now);
    const is = inBoth(now, old);
    if (was.every((entry, index) => entry[key] === is[index][key])) return;
    const numbered = (list) =>
      list.map((entry, index) => `${index + 1}. ${entry[label]}`).join('  ');
    show(name, numbered(was), numbered(is));
  };

  for (const [group, title] of Object.entries(PAGE_WORDS)) {
    const old = pageWords(before, group);
    const now = pageWords(after, group);
    if (!old) {
      // All new: a plain list reads better than "before: nothing" on every line.
      const lines = [Object.entries(now).map((line) => line.join(': ')).join('\n')];
      parts.push({ title: `${title}, listed for the first time`, lines });
      continue;
    }
    const show = section(title);
    // A date or a step number may be typed out now, where it was filled in before.
    const asWritten = (edition) => pageWords(edition, group, (_, words) => words);
    const [oldWritten, nowWritten] = [asWritten(before), asWritten(after)];
    for (const key of new Set([...Object.keys(now), ...Object.keys(old)])) {
      show(key, old[key], now[key]);
      if (old[key] === now[key]) show(`${key}, as the file writes it`, oldWritten[key], nowWritten[key]);
    }
  }

  for (const id of ids(after.paths, before?.paths)) {
    const old = byId(before?.paths, id);
    const now = byId(after.paths, id);
    const show = section(now?.title ?? old.title);
    for (const field of ['title', 'summary']) show(field, old?.[field], now?.[field]);
    for (const stepId of ids(now?.steps, old?.steps)) {
      const number = now?.steps.findIndex((step) => step.id === stepId) ?? -1;
      compare(
        show,
        number < 0 ? `step ${stepId}` : `step ${number + 1}, ${stepId}`,
        byId(old?.steps, stepId),
        byId(now?.steps, stepId),
        'text'
      );
    }
    order(show, 'order of the steps', old?.steps, now?.steps, 'id', 'id');
    show('words to say', old?.say, now?.say);
  }

  const needs = section('Ask for one practical need');
  for (const id of ids(after.support_needs, before?.support_needs)) {
    const old = byId(before?.support_needs, id);
    const now = byId(after.support_needs, id);
    needs(`${id}, title`, old?.title, now?.title);
    compare(needs, id, old, now, 'ask');
  }
  order(needs, 'order of the requests', before?.support_needs, after.support_needs, 'id', 'title');

  for (const id of ids(after.regions, before?.regions)) {
    const old = byId(before?.regions, id);
    const now = byId(after.regions, id);
    const show = section(`Official help: ${now?.title ?? old.title}`);
    show('name', old?.title, now?.title);
    show('introduction', old?.scope, now?.scope);
    show('emergency number', old?.emergency?.display, now?.emergency?.display);
    show('number the link calls', old?.emergency?.call, now?.emergency?.call);
    const numberPage = (edition, region) => byId(edition?.sources, region?.emergency?.source_id)?.url;
    show('page the number comes from', numberPage(before, old), numberPage(after, now));
    const linkText = (edition, link) =>
      link && `${link.label} — ${link.purpose} — ${byId(edition.sources, link.source_id)?.url}`;
    const links = (region) => region?.links ?? [];
    for (const sourceId of new Set(
      [...links(now), ...links(old)].map(({ source_id: source }) => source)
    )) {
      const find = (region) => links(region).find((link) => link.source_id === sourceId);
      show(`link ${sourceId}`, linkText(before, find(old)), linkText(after, find(now)));
    }
    order(show, 'order of the links', old?.links, now?.links, 'source_id', 'label');
  }

  const rest = section('Everything else');
  for (const list of ['paths', 'regions']) {
    order(rest, `order of the ${list}`, before?.[list], after[list], 'id', 'title');
  }
  for (const field of ['title', 'description', 'correction']) {
    rest(field, before?.[field], after[field]);
  }
  for (const group of ['care', 'boundary', 'rights']) {
    for (const field of Object.keys(after[group])) {
      rest(
        `${group}, ${field}`,
        before && [before[group]?.[field]].flat().join(' | '),
        [after[group][field]].flat().join(' | ')
      );
    }
  }

  const pages = section('Source pages');
  const page = (source) =>
    source &&
    `${source.title}, ${source.publisher} — ${source.url} (${source.kind}, ${source.region})`;
  for (const id of ids(after.sources, before?.sources)) {
    pages(id, page(byId(before?.sources, id)), page(byId(after.sources, id)));
  }
  order(pages, 'order, and so the numbers in brackets', before?.sources, after.sources, 'id', 'id');
  // Nobody is asked about a page whose date is new, so the new dates are listed.
  const dates = after.sources.flatMap(({ id, observed_at: now }) => {
    const old = byId(before?.sources, id)?.observed_at;
    return old === now ? [] : [`${id}: ${old ?? '(new)'} -> ${now}`];
  });
  if (dates.length) {
    parts.push({ title: 'New dates for "last opened", as the file gives them', lines: [dates.join('\n')] });
  }
  return parts.filter(({ lines }) => lines.length > 0);
}

/** Pages that nobody has opened close enough to the day of signing. */
export const pagesToOpen = (edition, today) =>
  edition.sources.filter(
    ({ observed_at: seen }) => addDays(seen, WILDFIRE_SOURCE_AGE_DAYS) < today
  );

/** The same file with only its review dates changed, and the receipt for it. */
export function signedWildfire(text, { today, opened = [] }) {
  const nextReviewDue = addDays(today, REVIEW_DAYS);
  const signed = withDates(text, { file: 'wildfire.json', today, due: nextReviewDue, opened, seen: { observed_at: today } });
  const receipt = {
    schema_version: WILDFIRE_REVIEW.schema_version,
    reviewed_at: today,
    next_review_due: nextReviewDue,
    scope: WILDFIRE_REVIEW.scope,
    sources: { 'wildfire.json': digest(signed) },
  };
  // The same two checks that stop the public build.
  assertWildfireReview(receipt, { 'wildfire.json': signed }, { today });
  prepareWildfireHelp(JSON.parse(signed), { sourceBytes: Buffer.from(signed), today });
  return { text: signed, receipt: `${JSON.stringify(receipt, null, 2)}\n` };
}

/** The whole conversation. Files, terminal, and day are handed in by the caller. */
export async function signWildfire({ text, before, receiptFrom, today, ask, say, save }) {
  const after = JSON.parse(text);
  const waiting = pagesToOpen(after, today);
  // First, so that nobody reads to the end of an edition that cannot be published, and
  // so that no hidden terminal code in it reaches the screen.
  const signed = signedWildfire(text, { today, opened: waiting.map(({ id }) => id) });
  const changes = wildfireChanges(before, after);
  say(
    before
      ? `The last signed edition is from ${before.reviewed_at}. ${
          changes.length ? 'This is what changed since then.' : 'No words changed since then.'
        }`
      : 'The last signed edition was not found in the history, so everything is shown as new.'
  );
  if (before && receiptFrom) {
    say(`Only the receipt says that it was signed: ${receiptFrom}\nIf that was not a person who had read it, stop: what changed before it is not shown here.`);
  }
  if (before && !before.page_words) {
    say(
      'The signed file now also holds the short words of the page itself: headings, buttons, first lines. They are listed here once in full. Many were on the page before, but no signature covered them.'
    );
  }
  say('Someone may read this with a fire nearby. Stop at any point with Ctrl-C: nothing is written before the end.');
  await readThrough(changes, { ask, say });

  say(
    `\n${waiting.length} source pages were last opened more than ${WILDFIRE_SOURCE_AGE_DAYS} days ago.${
      waiting.length ? ' Open each one in a browser and compare it with the guide.' : ''
    } The other ${
      after.sources.length - waiting.length
    } have a later date in the file, and you are not asked about them: open any that you doubt.`
  );
  for (const source of waiting) {
    say(`\n${source.title}, ${source.publisher}\n${source.url}\nlast opened ${source.observed_at}`);
    await mustBeYes('Did you open it today, and does it still say what the guide says? (yes/no) ', source.id, { ask });
  }

  const name = await askName('\nYour name, as it should stand in the commit message: ', { ask });
  await askSentence({ ask, say });
  save(signed);
  say(
    `\nSigned. Review again by ${addDays(today, REVIEW_DAYS)}. Commit guide/wildfire.json and guide/wildfire-review.json together, with a message such as:\n\nwildfire: reviewed edition of ${today}\n\nReviewed by ${name}`
  );
  return name;
}

runCommand(import.meta.url, () =>
  atTerminal({ source: 'wildfire.json', receipt: 'wildfire-review.json', sign: signWildfire })
);
