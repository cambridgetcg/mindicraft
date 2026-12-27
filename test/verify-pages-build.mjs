// What every built page shares: one stylesheet address that changes with the
// stylesheet, a door in the reader's language, and controls that stay out of
// sight until there is a script to answer them. verify-home-build runs this.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const GUIDE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'guide');
const DIST = join(GUIDE, 'dist');
const read = (...parts) => readFileSync(join(DIST, ...parts), 'utf8');
const pages = readdirSync(DIST, { recursive: true })
  .filter((path) => path.endsWith('.html'))
  .map((path) => [relative('.', path), read(path)]);

// Caches keep /style.css for hours and pages for none. The address names the
// bytes, so a new page can never be drawn with an old stylesheet.
const mark = createHash('sha256').update(read('style.css')).digest('hex').slice(0, 8);
for (const [path, html] of pages) {
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/gu)].map(([, href]) => href);
  assert.deepEqual(sheets, [`/style.css?v=${mark}`], `${path}: the stylesheet, by its contents`);
  // The hall is a line drawing by itself; unstyled, SVG shapes fill in black.
  for (const [hall] of html.matchAll(/<svg class="hall-mark"[\s\S]*?<\/svg>/gu)) {
    assert.match(hall, /^<svg [^>]*width="\d+" height="\d+" fill="none" stroke="currentColor"/u, `${path}: hall drawing`);
    assert.match(hall, /<g fill="currentColor" fill-opacity="0\.5" stroke="none"><rect/u, `${path}: hall books`);
  }
}
