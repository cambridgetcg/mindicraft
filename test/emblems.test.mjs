import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { EMBLEMS, emblem } from '../guide/emblems.mjs';

const tree = JSON.parse(readFileSync(new URL('../guide/tree.json', import.meta.url), 'utf8'));
const shelves = tree.domains.map(({ key }) => key);
const ROOMS = ['remedies', 'healing', 'frontier', 'agents'];
const SIGNS = ['time', 'margin'];

// Where the pen stands after each move. The whole curve is not worked out here;
// every end point has to be on the grid.
function points(d) {
  const spent = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, a: 7 };
  const out = [];
  let [x, y, sx, sy] = [0, 0, 0, 0];
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/gu)) {
    const kind = command.toLowerCase();
    if (kind === 'z') {
      [x, y] = [sx, sy];
      continue;
    }
    assert.ok(Object.hasOwn(spent, kind), `${command} in ${d}`);
    // An arc's two flags may be written without a space after them.
    const numbers = [...rest.matchAll(/-?(?:\d+\.\d+|\.\d+|\d+)/gu)].map(([n]) => Number(n));
    assert.ok(numbers.length && numbers.length % spent[kind] === 0, `${command}${rest} in ${d}`);
    for (let i = 0; i < numbers.length; i += spent[kind]) {
      const set = numbers.slice(i, i + spent[kind]);
      const from = command === kind ? [x, y] : [0, 0];
      if (kind === 'h') x = from[0] + set[0];
      else if (kind === 'v') y = from[1] + set[0];
      else [x, y] = [from[0] + set.at(-2), from[1] + set.at(-1)];
      if (kind === 'm' && i === 0) [sx, sy] = [x, y];
      out.push([x, y]);
    }
  }
  return out;
}

test('every shelf has a drawing, and nothing is drawn that no page uses', () => {
  assert.deepEqual(Object.keys(EMBLEMS), [...shelves, ...ROOMS, ...SIGNS]);
  assert.throws(() => emblem('a-new-shelf'), /has no drawing for a-new-shelf/u);
  assert.throws(() => emblem('toString'), /has no drawing/u);
});

test('the drawings share one grid', () => {
  for (const [key, { ink, accent }] of Object.entries(EMBLEMS)) {
    const all = [...points(ink), ...points(accent)];
    for (const [x, y] of all)
      assert.ok(x >= 2 && x <= 22 && y >= 2 && y <= 22, `${key}: ${x.toFixed(1)},${y.toFixed(1)} is off the grid`);
    // None much smaller than its neighbours.
    const reach = (axis) => Math.max(...all.map((p) => p[axis])) - Math.min(...all.map((p) => p[axis]));
    assert.ok(Math.max(reach(0), reach(1)) >= 15, `${key} is drawn too small`);
  }
});

test('the drawings share one line, and hold nothing but lines', () => {
  const frame =
    /^<svg class="emblem( emblem-plate)?" viewBox="0 0 24 24" width="(\d+)" height="(\d+)" fill="none" stroke="currentColor" stroke-width="1\.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="[^"<>]+"\/><path class="emblem-accent" d="[^"<>]+"\/><\/svg>$/u;
  for (const key of Object.keys(EMBLEMS))
    for (const plate of [false, true]) {
      const [, large, width, height] = emblem(key, { plate }).match(frame) || assert.fail(`${key}: not the common frame`);
      assert.equal(Boolean(large), plate);
      assert.equal(width, height);
      // Without the stylesheet these numbers are the size.
      assert.ok(Number(width) <= 48, `${key}: small without the stylesheet`);
    }
});

test('no two drawings are the same', () => {
  const inks = Object.values(EMBLEMS).map(({ ink }) => ink);
  const accents = Object.values(EMBLEMS).map(({ accent }) => accent);
  assert.equal(new Set(inks).size, inks.length);
  assert.equal(new Set(accents).size, accents.length);
});
