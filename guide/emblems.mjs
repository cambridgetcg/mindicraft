// The emblems: one small drawing for each shelf, for each room that had an
// emoji, and for two signs on the guide pages.
//
// The rules of the set. test/emblems.test.mjs checks the first two; the last
// needs an eye, at 18 pixels and at 96:
//   - a 24 by 24 grid, and every line 1.6 wide with round ends;
//   - two paths, nothing filled: the ink, in the colour of the words beside
//     it, and one accent;
//   - no letters, no faces, no warning sign, no sacred sign of any people.
//
// They are decoration. The name always stands beside them, so a screen reader
// passes them by. Their size and colours are set here as well as in style.css,
// so they stay small line drawings when the stylesheet is missing.
//
// tree.json keeps its emoji for agents and older clients. A new shelf needs a
// drawing here before the build will run.

const DRAWINGS = {
  // ---------- the shelves, by their key in tree.json ----------
  // a compass
  begin: [
    'M20.8 12a8.8 8.8 0 1 1-17.6 0 8.8 8.8 0 0 1 17.6 0z',
    'M15.3 6.9 13.6 13.3l-4.9 3.8 1.7-6.4z',
  ],
  // a hut under the moon
  'first-night': [
    'M2.6 20.6h15.2M3.8 20.6 10.2 9.8l6.4 10.8M10.2 20.6v-4',
    'M21.4 8.9a4.3 4.3 0 1 1-5.6-5.7 5 5 0 0 0 5.6 5.7z',
  ],
  // a stone axe, tied to its handle
  'first-tools': [
    'M4 21.2l6.9-10M15.4 4.6l.9-1.4M9.2 7l2-3.2 9.6 4.2c.6 3-.9 5.4-4.5 7.2z',
    'M11.9 9.6 14.9 5.2',
  ],
  // a flame
  fire: [
    'M12.2 2.8c.4 3.6 6.4 5.4 6.4 11.4a6.6 6.6 0 0 1-13.2 0c0-2.5 1.2-4.3 2.6-5.6.2 1.5.8 2.4 1.7 3-.3-3.6.4-6.6 2.5-8.8z',
    'M12 17.8c-1.4 0-2.2-.8-2.2-2 0-1.4 1.4-2 2.2-3.4.8 1.4 2.2 2 2.2 3.4 0 1.2-.8 2-2.2 2z',
  ],
  // a fish over water
  'water-and-wild-food': [
    'M2.8 9.8c2.8-4.6 9.4-5 13.4-.4l4.8-3.2-1.4 3.6 1.4 3.6-4.8-3.2c-4 4.6-10.6 4.2-13.4-.4zM6.8 9.4h.01M8.2 6.4c.6-1.8 1.8-2.8 3.8-3.2l1.2 3.6',
    'M3 18.8c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.6 4.5 0',
  ],
  // a round pot with a scratched band
  'clay-and-kilns': [
    'M6.4 3.6h11.2M8 3.6v2.6C5.6 7.6 4.2 9.8 4.2 12.6c0 3.6 1.8 6.4 4.4 8h6.8c2.6-1.6 4.4-4.4 4.4-8 0-2.8-1.4-5-3.8-6.4V3.6',
    'M4.5 12.2 7 14.6l2.5-2.4 2.5 2.4 2.5-2.4 2.5 2.4 2.5-2.4',
  ],
  // a jar with its lid on
  'keeping-food': [
    'M6.6 3.4h10.8v3.4H6.6zM7.2 6.8C5.8 7.8 5 8.8 5 10.6v8.2c0 1.1.8 1.8 1.8 1.8h10.4c1 0 1.8-.7 1.8-1.8v-8.2c0-1.8-.8-2.8-2.2-3.8',
    'M11.8 16a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 0 1 4.2 0zM16.4 12.4a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 0 1 4.2 0z',
  ],
  // a house with a chimney
  'a-home-that-lasts': [
    'M2.8 11.8 12 3.4l9.2 8.4M5 10v10.6h14V10M18 8.6V3.8h-2.6v2.6',
    'M9.6 20.6v-6.4h4.8v6.4',
  ],
  // a plaster
  'staying-well': [
    'M2.9 15.5 15.5 2.9a1.9 1.9 0 0 1 2.7 0l2.9 2.9a1.9 1.9 0 0 1 0 2.7L8.5 21.1a1.9 1.9 0 0 1-2.7 0l-2.9-2.9a1.9 1.9 0 0 1 0-2.7zM6.7 11.7l5.6 5.6M11.7 6.7l5.6 5.6',
    'M12 9.9h.01M14.1 12h.01M12 14.1h.01M9.9 12h.01',
  ],
  // a seedling
  'growing-food': [
    'M12 20.4V11.6M12 12c-.2-4.4 2.8-7 8-7 .2 4.8-2.8 7.4-8 7zM12 16c.2-3.6-2.4-5.8-7-5.8C4.8 14 7.4 16.2 12 16z',
    'M4 20.6h16',
  ],
  // a goat
  'keeping-animals': [
    'M4.6 20.8v-7.2c0-1.6 1-2.6 2.6-2.6h5.6l3.4-4.4 4.8 2.6-1 2.4-3.2-.2-1.4 3.4v6M15.4 14.8c-2 1-4.6 1-7 .4v5.6M4.8 12.4 2.8 10',
    'M16.2 6.6c.2-2.4-1.4-3.8-4.4-3.4',
  ],
  // a flask
  'everyday-chemistry': [
    'M9 3.4h6M10 3.4v6L4.8 18a1.8 1.8 0 0 0 1.6 2.6h11.2a1.8 1.8 0 0 0 1.6-2.6L14 9.4v-6',
    'M7.8 13.6h8.4M10.4 17.4h.01M13.8 17.4h.01',
  ],
  // a reel of thread
  'thread-and-cloth': [
    'M5 3.4h11.6M5 20.6h11.6M6.8 3.4v17.2M14.8 3.4v17.2',
    'M6.8 8.8l8-2.2M6.8 13.2l8-2.2M6.8 17.2l8-2c3.2 0 5.6.8 5.6 3 0 1.2-.8 2.2-2 2.6',
  ],
  // an anvil and its sparks
  metal: [
    'M2.8 9.2h17.8v3c-3.6 0-5.8.8-5.8 2.8 0 1.6 1.2 2.4 3 2.8v2.8H7v-2.8c1.8-.4 2.8-1.2 2.8-2.8 0-1-.6-1.8-1.6-2.2-2.8 0-4.8-1.2-5.4-3.6z',
    'M13.4 6V2.8M9.8 6 8 3.6M17 6l1.8-2.4',
  ],
  // a barrow
  'moving-things': [
    'M2.8 6.6h13.4l-1.6 6.2H4.4zM16.2 6.6l5-2.4M13.4 12.8l2.8 7.8M12.6 16.8a3.9 3.9 0 1 1-7.8 0 3.9 3.9 0 0 1 7.8 0z',
    'M8.7 16.8h.01',
  ],
  // a quill and its line
  'counting-and-writing': [
    'M20.6 3.2C12.8 3.4 7.8 7.6 7 15.4c4.8.6 8.8-1 11-4.4l-2.8-.4 4-1.6c.8-1.8 1.3-3.6 1.4-5.8zM3.8 20.6 14.6 8.8',
    'M9.4 20.6h10.8',
  ],
  // three people
  'living-together': [
    'M7.6 7a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0zM20.8 7a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0zM2.6 17.4v-1.6a3.8 3.8 0 0 1 3-3.6M21.4 17.4v-1.6a3.8 3.8 0 0 0-3-3.6',
    'M14.6 9.4a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0zM7 20.6v-.4a5 5 0 0 1 10 0v.4',
  ],

  // ---------- the rooms ----------
  // a leafy twig, for Roots to remedies
  remedies: [
    'M8.8 17.4c-3.4.4-5.6-1.2-6.4-4.8 3.6-.4 5.8 1.2 6.4 4.8zM12.8 12.8C9 12 7.4 9.6 7.8 5.8c3.8 1 5.6 3.4 5 7zM11.4 15.6c2.2 3.2 5.2 3.8 9 1.8-2.2-3.2-5.4-3.8-9-1.8zM15 10c-1-3 .2-5.4 3.8-7.2 1.4 3.6.2 6-3.8 7.2z',
    'M4 21.2c5-2.4 9-6 11-11.2',
  ],
  // a written roll, for Healing arts across cultures
  healing: [
    'M7.4 17.6V5.6a2.2 2.2 0 0 0-4.4 0v1.8h4.4M5.2 3.4h11.4a2.2 2.2 0 0 1 2.2 2.2v8.2M10.8 16.8H21v1.6a2.2 2.2 0 0 1-2.2 2.2H9.6a2.2 2.2 0 0 1-2.2-2.2',
    'M11 7.8h4.6M11 11.8h4.6',
  ],
  // a candle to carry, for Frontier Walk
  frontier: [
    'M9.2 10.6h5.6v7.6H9.2zM4 18.2h14.4l-1.8 2.6H6zM17.6 18.2a2.3 2.3 0 1 0-1.4-3.4',
    'M12 2.8c1.6 1.6 2.2 2.6 2.2 3.8a2.2 2.2 0 0 1-4.4 0c0-1.2.6-2.2 2.2-3.8z',
  ],
  // a screen waiting for a command, for the agents' page
  agents: [
    'M4.4 3.8h15.2c.8 0 1.4.6 1.4 1.4v10.2c0 .8-.6 1.4-1.4 1.4H4.4c-.8 0-1.4-.6-1.4-1.4V5.2c0-.8.6-1.4 1.4-1.4zM12 16.8v3.8M7.8 20.6h8.4',
    'M7.2 7.8l2.8 2.5-2.8 2.5M12.6 12.8h4',
  ],

  // ---------- two signs on the guide pages ----------
  // an hourglass, beside how long the work takes
  time: [
    'M5.8 3.4h12.4M5.8 20.6h12.4M7.4 3.4c0 4.4 1.4 6.2 4.6 8.6 3.2-2.4 4.6-4.2 4.6-8.6M7.4 20.6c0-4.4 1.4-6.2 4.6-8.6 3.2 2.4 4.6 4.2 4.6 8.6',
    'M10.2 17.8h3.6',
  ],
  // a pencil, beside the invitation to write in the margin
  margin: [
    'M4.2 19.8l1-4.8L16.2 4a2.4 2.4 0 0 1 3.8 3.8L9 18.8zM13.8 6.4l3.8 3.8',
    'M13.4 20.6h7.2',
  ],
};

export const EMBLEMS = Object.freeze(
  Object.fromEntries(Object.entries(DRAWINGS).map(([key, [ink, accent]]) => [key, Object.freeze({ ink, accent })]))
);

// `plate` is the large one, on a shelf's own title page.
export function emblem(key, { plate = false } = {}) {
  if (!Object.hasOwn(EMBLEMS, key)) throw new Error(`emblems.mjs has no drawing for ${key}`);
  const { ink, accent } = EMBLEMS[key];
  const size = plate ? 48 : 20;
  return `<svg class="emblem${plate ? ' emblem-plate' : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${ink}"/><path class="emblem-accent" d="${accent}"/></svg>`;
}
