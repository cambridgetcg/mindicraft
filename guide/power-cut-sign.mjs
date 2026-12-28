// A person signs the power-cut edition here, after reading it.
//
//   npm --prefix guide run power-cut:sign
//
// It shows every line that changed since the last signed edition, in all four
// languages, asks whether the people who have to confirm those lines have done
// so, asks about the source pages, and writes the dates, the exact-byte receipt
// and the reader's name. It writes nothing unless a person at a terminal types
// the last sentence, and it takes no options. What that keeps out, and what it
// cannot, stands at the top of review-sign.mjs.

import { POWER_CUT_CONFIRMERS, POWER_CUT_FILES, POWER_CUT_LANGUAGES, POWER_CUT_REVIEW, POWER_CUT_SOURCE_AGE_DAYS, checkPowerCut, openPowerCut } from './power-cut.mjs';
import { CONFIRMATION, addDays, digest, runCommand, signingSteps } from './review-sign.mjs';

export { CONFIRMATION };
export const POWER_CUT_REVIEW_DAYS = 31;
const { stop, withDates, readThrough, mustBeYes, askName, askSentence, atTerminal } = signingSteps('power-cut-sign');

const TONGUES = { en: 'English', zh: '中文', yue: '廣東話', es: 'Español' };
const PEOPLE = { clinician: 'a clinician', electrician: 'an electrician', 'gas-engineer': 'a gas engineer' };

const TOP = 'The boxes at the top';

const namesOf = ({ publisher, publisher_local: local }) => [publisher, ...(local ? [...new Set(Object.values(local))] : [])].join(' / ');

/** The edition as one list: every line, the pages it rests on, and who has to confirm it. */
export function powerCutLines(edition) {
  const lines = [];
  const pages = (ids) => ids.map((id) => edition.sources.find((source) => source.id === id)?.url ?? id);
  const add = (part, id, words, { source_ids: ids = [], confirm_by: confirm = [] } = {}) => lines.push({ part, id, words, pages: pages(ids), confirm });
  for (const box of edition.boxes) {
    add(TOP, `${box.id}, title`, box.title);
    add(TOP, `${box.id}, now`, box.now, box);
    for (const { id, text } of box.more) add(TOP, `${box.id}, ${id}`, text, box);
  }
  add('Never indoors, and what the page does not know', 'never indoors', edition.never_indoors.text, edition.never_indoors);
  add('Never indoors, and what the page does not know', 'does not know', edition.boundary);
  for (const section of edition.sections) {
    add(section.title.en, 'heading', section.title);
    for (const step of section.steps) add(section.title.en, step.id, step.text, step);
  }
  for (const entry of edition.say) add('Words to say on the phone', entry.id, entry.text);
  for (const place of edition.places) {
    add('Numbers by place', `${place.id}, name`, place.name);
    add('Numbers by place', `${place.id}, short name`, place.short);
    place.numbers.forEach((number) => {
      const shown = `${number.display ?? 'no number'}, the link calls ${number.call ?? 'nothing'}`;
      const label = number.label ?? Object.fromEntries(POWER_CUT_LANGUAGES.map((code) => [code, '']));
      add(
        'Numbers by place',
        `${place.id}, ${number.use}${number.display ? ` ${number.display}` : ''}`,
        Object.fromEntries(POWER_CUT_LANGUAGES.map((code) => [code, [shown, label[code]].filter(Boolean).join(' — ')])),
        number
      );
    });
    // The first number for danger to life is the one at the top of the page.
    add('Numbers by place', `${place.id}, in this order`, place.numbers.map(({ use, display }) => `${use} ${display ?? 'without a number'}`).join(', '));
  }
  for (const code of POWER_CUT_LANGUAGES) add('Numbers by place', `shown first in ${TONGUES[code]}`, edition.places_first[code].join(', '));
  for (const field of ['title', 'description']) add('Small words around the page', field, edition[field]);
  for (const [field, words] of Object.entries(edition.words)) add('Small words around the page', field, words);
  for (const field of ['rights', 'correction']) add('Small words around the page', field, edition[field]);
  for (const source of edition.sources) add('Source pages', source.id, `${source.title}, ${namesOf(source)} — ${source.url} — page date: ${source.page_date ?? 'none'} — last opened ${source.observed_at}, by: ${source.read}`);
  return lines;
}

const wordsIn = (line, code) => (typeof line.words === 'string' ? line.words : line.words[code]);
const shown = (line) =>
  typeof line.words === 'string' ? ` ${line.words}` : `\n${POWER_CUT_LANGUAGES.map((code) => `    ${TONGUES[code]}: ${line.words[code]}`).join('\n')}`;

/** Every line that differs between two editions, in the order of the page. */
export function powerCutChanges(before, after) {
  const key = ({ part, id }) => `${part}/${id}`;
  const old = new Map(before ? powerCutLines(before).map((line) => [key(line), line]) : []);
  const changed = [];
  for (const line of powerCutLines(after)) {
    const was = old.get(key(line));
    old.delete(key(line));
    if (was && JSON.stringify([was.words, was.pages, was.confirm]) === JSON.stringify([line.words, line.pages, line.confirm])) continue;
    changed.push({ ...line, was, lost: was?.confirm.filter((who) => !line.confirm.includes(who)) ?? [] });
  }
  for (const was of old.values()) changed.push({ part: was.part, id: was.id, words: null, pages: [], confirm: was.confirm, was, lost: [] });
  return changed;
}

const partsOf = (changes) => {
  const parts = new Map();
  for (const line of changes) {
    if (!parts.has(line.part)) parts.set(line.part, []);
    parts.get(line.part).push(
      [
        line.id,
        `  before:${line.was ? shown(line.was) : ' (nothing: this is new)'}`,
        `  now:${line.words === null ? ' (taken out)' : shown(line)}`,
        ...line.pages.map((page) => `  source: ${page}`),
        ...(line.confirm.length ? [`  to be confirmed by: ${line.confirm.map((who) => PEOPLE[who]).join(', ')}`] : []),
        ...(line.lost.length ? [`  no longer names: ${line.lost.map((who) => PEOPLE[who]).join(', ')}`] : []),
      ].join('\n')
    );
  }
  return [...parts].map(([title, lines]) => ({ title, lines }));
};

/** Only this command writes that a person opened a page. Where the file says so
    and the last signed edition does not, somebody typed it in. */
const personOpened = (before) => {
  const opened = new Map(before?.sources.map((source) => [source.id, source]));
  return ({ id, url, read, observed_at: seen }) => {
    const was = opened.get(id);
    return read === 'person' && was?.read === 'person' && was.url === url && was.observed_at === seen;
  };
};

/** Pages opened too long ago, and pages that no person has opened yet although a
    life may hang on them: those behind the boxes, and any that only a tool has read. */
export const pagesToOpen = (edition, today, before) => {
  const byPerson = personOpened(before);
  const top = new Set([...edition.boxes, edition.never_indoors].flatMap(({ source_ids: ids }) => ids));
  return edition.sources.filter(
    (source) => addDays(source.observed_at, POWER_CUT_SOURCE_AGE_DAYS) < today || source.read === 'reading-tool' || (!byPerson(source) && (source.read === 'person' || top.has(source.id)))
  );
};

/** The same file with only its dates and opened pages changed, and the receipt for it. */
export function signedPowerCut(text, { today, by, opened = [] }) {
  const due = addDays(today, POWER_CUT_REVIEW_DAYS);
  const signed = withDates(text, { file: POWER_CUT_FILES.source, today, due, opened, seen: { read: 'person', observed_at: today } });
  const receipt = `${JSON.stringify(
    {
      schema_version: POWER_CUT_REVIEW.schema_version,
      reviewed_at: today,
      next_review_due: due,
      reviewed_by: by,
      scope: POWER_CUT_REVIEW.scope,
      sources: { [POWER_CUT_FILES.source]: digest(signed) },
    },
    null,
    2
  )}\n`;
  // The same check that decides, at every build, whether the page may be there.
  const files = { [POWER_CUT_FILES.source]: signed, [POWER_CUT_FILES.receipt]: receipt };
  const shelf = openPowerCut({ read: (name) => Buffer.from(files[name]), today });
  if (!shelf.open) stop(`this edition cannot be signed: ${shelf.reason}`);
  return { text: signed, receipt };
}

/** The whole conversation. Files, terminal, and day are handed in by the caller. */
export async function signPowerCut({ text, before, receiptFrom, today, ask, say, save }) {
  const after = JSON.parse(text);
  // An edition with a fault in it is not worth an hour of anyone's reading.
  try {
    checkPowerCut(after);
  } catch (error) {
    stop(`this edition cannot be signed: ${error.message}`);
  }
  const changes = powerCutChanges(before, after);
  say(
    before
      ? `The last signed edition is from ${before.reviewed_at}. ${changes.length ? 'This is what changed since then.' : 'No words changed since then.'}`
      : 'No signed edition was found in the history, so everything is shown as new.'
  );
  if (before && receiptFrom) {
    say(`Only the receipt says that it was signed: ${receiptFrom}\nIf that was not a person who had read it, stop: what changed before it is not shown here.`);
  }
  say('Someone may read this in the dark, with a person beside them who needs a machine. Stop at any point with Ctrl-C: nothing is written before the end.');
  await readThrough(partsOf(changes), { ask, say });

  // Whoever signs vouches for the people who know. Only changed lines are asked about.
  for (const who of POWER_CUT_CONFIRMERS) {
    // A line that no longer names them is still theirs: taking the name out is a change too.
    const theirs = changes.filter(({ confirm, lost }) => confirm.includes(who) || lost.includes(who));
    if (!theirs.length) continue;
    say(`\n${theirs.length} lines need ${PEOPLE[who]}:\n${theirs.map((line) => `  ${line.part}, ${line.id}: ${line.words ? wordsIn(line, 'en') : '(taken out)'}`).join('\n')}`);
    await mustBeYes(`Has ${PEOPLE[who]} read these lines and confirmed each one? (yes/no) `, who, { ask });
  }
  for (const code of POWER_CUT_LANGUAGES.filter((code) => code !== 'en')) {
    const theirs = changes.filter((line) => line.words && typeof line.words === 'object' && line.was?.words?.[code] !== line.words[code]);
    if (!theirs.length) continue;
    await mustBeYes(`\nHas someone who speaks ${TONGUES[code]} read its ${theirs.length} changed lines against the English? (yes/no) `, TONGUES[code], { ask });
  }

  const waiting = pagesToOpen(after, today, before);
  const byPerson = personOpened(before);
  if (waiting.length) {
    say(
      `\n${waiting.length} source pages wait for a person: they were last opened more than ${POWER_CUT_SOURCE_AGE_DAYS} days ago, or no person has opened them yet and the boxes at the top rest on them. Open each one in a browser and compare it with the lines under it.`
    );
  }
  const lines = powerCutLines(after);
  for (const source of waiting) {
    const resting = lines.filter(({ part, pages }) => part !== 'Source pages' && pages.includes(source.url));
    say(
      `\n${source.title}, ${source.publisher}\n${source.url}\nlast opened ${source.observed_at}${byPerson(source) ? '' : `, but ${source.read === 'person' ? 'no signed edition says by whom' : 'not by a person'}`}\n${resting
        .map((line) => `  ${line.id}: ${wordsIn(line, 'en')}`)
        .join('\n')}`
    );
    await mustBeYes('Did you open it today, and does it still bear out these lines? (yes/no) ', source.id, { ask });
  }

  const by = await askName(`\nYour name. It is written into guide/${POWER_CUT_FILES.receipt}, which anyone can read: `, { ask });
  const signed = signedPowerCut(text, { today, by, opened: waiting.map(({ id }) => id) });
  await askSentence({ ask, say });
  save(signed);
  say(
    `\nSigned. Review again by ${addDays(today, POWER_CUT_REVIEW_DAYS)}: from the day after, the page itself says that its review ran out, and the next build leaves it out. Commit guide/${POWER_CUT_FILES.source} and guide/${POWER_CUT_FILES.receipt} together, with a message such as:\n\npower-cut: reviewed edition of ${today}\n\nReviewed by ${by}`
  );
  return by;
}

runCommand(import.meta.url, () => atTerminal({ ...POWER_CUT_FILES, sign: signPowerCut }));
