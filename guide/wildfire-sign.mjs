// A person signs the wildfire edition here, after reading it.
//
//   npm --prefix guide run wildfire:sign
//
// It shows what changed since the last signed edition, asks about each page that
// has not been opened lately, and writes the dates and the exact-byte receipt.
// It writes nothing unless a person at a terminal types the last sentence.
// It takes no options, so that no script or agent can answer for the reader.

import { CONFIRMATION, addDays, digest, runCommand, signingSteps } from './review-sign.mjs';
import { WILDFIRE_SOURCE_AGE_DAYS, prepareWildfireHelp } from './wildfire.mjs';
import { WILDFIRE_REVIEW, assertWildfireReview } from './wildfire-review.mjs';

export { CONFIRMATION };
const REVIEW_DAYS = 31;
const { withDates, readThrough, mustBeYes, askName, askSentence, atTerminal } = signingSteps('wildfire-sign');

/** Every sentence, link, and source page that differs between two editions. */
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
    show('words to say', old?.say, now?.say);
  }

  const needs = section('Ask for one practical need');
  for (const id of ids(after.support_needs, before?.support_needs)) {
    const old = byId(before?.support_needs, id);
    const now = byId(after.support_needs, id);
    needs(`${id}, title`, old?.title, now?.title);
    compare(needs, id, old, now, 'ask');
  }

  for (const id of ids(after.regions, before?.regions)) {
    const old = byId(before?.regions, id);
    const now = byId(after.regions, id);
    const show = section(`Official help: ${now?.title ?? old.title}`);
    show('introduction', old?.scope, now?.scope);
    show('emergency number', old?.emergency?.display, now?.emergency?.display);
    show('number the link calls', old?.emergency?.call, now?.emergency?.call);
    const linkText = (edition, link) =>
      link && `${link.label} — ${link.purpose} — ${byId(edition.sources, link.source_id)?.url}`;
    const links = (region) => region?.links ?? [];
    for (const sourceId of new Set(
      [...links(now), ...links(old)].map(({ source_id: source }) => source)
    )) {
      const find = (region) => links(region).find((link) => link.source_id === sourceId);
      show(`link ${sourceId}`, linkText(before, find(old)), linkText(after, find(now)));
    }
  }

  const rest = section('Everything else');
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
  const page = (source) => source && `${source.title}, ${source.publisher} — ${source.url}`;
  for (const id of ids(after.sources, before?.sources)) {
    pages(id, page(byId(before?.sources, id)), page(byId(after.sources, id)));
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
export async function signWildfire({ text, before, today, ask, say, save }) {
  const after = JSON.parse(text);
  const changes = wildfireChanges(before, after);
  say(
    before
      ? `The last signed edition is from ${before.reviewed_at}. ${
          changes.length ? 'This is what changed since then.' : 'No words changed since then.'
        }`
      : 'The last signed edition was not found in the history, so everything is shown as new.'
  );
  say('Someone may read this with a fire nearby. Stop at any point with Ctrl-C: nothing is written before the end.');
  await readThrough(changes, { ask, say });

  const waiting = pagesToOpen(after, today);
  if (waiting.length) {
    say(
      `\n${waiting.length} source pages were last opened more than ${WILDFIRE_SOURCE_AGE_DAYS} days ago. Open each one in a browser and compare it with the guide.`
    );
  }
  for (const source of waiting) {
    say(`\n${source.title}, ${source.publisher}\n${source.url}\nlast opened ${source.observed_at}`);
    await mustBeYes('Did you open it today, and does it still say what the guide says? (yes/no) ', source.id, { ask });
  }

  const signed = signedWildfire(text, { today, opened: waiting.map(({ id }) => id) });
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
