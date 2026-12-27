// The field card as data, for readers who come through the API.
//
// The card is a cut of the guide at its own headings (see field-card.mjs), so
// the data only has to name the cut: which heading holds what you need, which
// the steps, which the warnings, and which is the back. No sentence of a guide
// is copied, shortened or reworded here.

import { createHash } from 'node:crypto';

import { countItems } from './field-card.mjs';

// The edition code names the words themselves: the first eight hex digits of
// SHA-256 over the guide's markdown, outer white space removed. That is the
// text the API gives as body_markdown, so a printed card, a page and the data
// can all be compared.
export const editionOf = (body) =>
  createHash('sha256').update(body.trim()).digest('hex').slice(0, 8);

const SHORTEN =
  'Keep every warning under the watch heading. The first words of the steps point at the steps; they do not replace them.';
// For guides whose step headlines read, alone, as a list of things to eat.
const SHORTEN_NOT =
  'Do not pass on the first words of the steps by themselves. Alone they read as a list of things to eat, without the limits that keep it safe. Give the full steps and every warning.';

// cut: what splitFieldCard returned, or null when a guide has no such cut.
// steps: how many steps the page numbers.
export function cardData({ body, cut, steps, mark, headlinesMislead = false }) {
  const part = ({ kind, title, markdown }) => ({
    kind: kind ?? 'other',
    heading: title,
    ...(kind ? { count: kind === 'steps' ? steps : countItems(markdown) } : {}),
  });
  return {
    schema_version: 'mindicraft.card/1',
    shelf_mark: mark,
    edition: editionOf(body),
    front: cut ? cut.front.map(part) : null,
    back: cut ? cut.back.map(part) : null,
    where: 'Each heading is one "## " line in body_markdown and appears once. Its part runs to the next. What comes before the first is the opening.',
    if_you_shorten: headlinesMislead ? SHORTEN_NOT : SHORTEN,
  };
}

// JSON with one record on each line: a value is written on a single line unless
// it holds a list of records. The same data as an indented file, lighter to
// send, and still easy to search and compare by line.
const holdsRecords = (value) =>
  Array.isArray(value)
    ? value.some((entry) => entry && typeof entry === 'object')
    : Boolean(value) && typeof value === 'object' && Object.values(value).some(holdsRecords);
export function lineJson(value, pad = '') {
  if (!holdsRecords(value)) return JSON.stringify(value);
  const inner = `${pad} `;
  if (Array.isArray(value)) {
    return `[\n${value.map((entry) => inner + lineJson(entry, inner)).join(',\n')}\n${pad}]`;
  }
  return `{\n${Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .map(([key, entry]) => `${inner}${JSON.stringify(key)}: ${lineJson(entry, inner)}`)
    .join(',\n')}\n${pad}}`;
}
